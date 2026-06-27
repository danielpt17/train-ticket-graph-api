import { GraphData, GraphNode, NormalizedEdge } from './types';

const DEFAULT_MAX_DEPTH = 30;

export class Graph {
  private nodeMap: Map<string, GraphNode>;
  private adjacency: Map<string, string[]>;
  // Reverse adjacency: node -> nodes that point TO it (predecessors).
  // Lets us walk the graph backward and find entry points.
  // In-degree is derived from this (= predecessor count), not stored separately.
  private reverseAdjacency: Map<string, string[]>;
  // The graph is static, so the (expensive) full path enumeration is memoized
  // per maxDepth and reused across requests instead of recomputed every call.
  // INVARIANT: valid only while the graph is immutable. If mutation is ever
  // added (loading a new graph, adding nodes/edges at runtime), this cache MUST
  // be invalidated (allPathsCache.clear()) or it will serve stale paths.
  private allPathsCache: Map<number, string[][]> = new Map();

  constructor(data: GraphData) {
    this.nodeMap = new Map();
    this.adjacency = new Map();
    this.reverseAdjacency = new Map();

    for (const node of data.nodes) {
      this.nodeMap.set(node.name, node);
      this.adjacency.set(node.name, []);
      this.reverseAdjacency.set(node.name, []);
    }

    for (const edge of data.edges) {
      const targets = Array.isArray(edge.to) ? edge.to : [edge.to];
      this.adjacency.set(edge.from, [
        ...(this.adjacency.get(edge.from) ?? []),
        ...targets,
      ]);

      for (const target of targets) {
        // Handle nodes referenced in edges but missing from the nodes array
        if (!this.nodeMap.has(target)) {
          this.nodeMap.set(target, { name: target, kind: 'service' });
          this.adjacency.set(target, []);
          this.reverseAdjacency.set(target, []);
        }
        // Record the reverse link: target is pointed to by edge.from
        this.reverseAdjacency.set(target, [
          ...(this.reverseAdjacency.get(target) ?? []),
          edge.from,
        ]);
      }
    }
  }

  getNode(name: string): GraphNode | undefined {
    return this.nodeMap.get(name);
  }

  getAllNodes(): GraphNode[] {
    return Array.from(this.nodeMap.values());
  }

  getAllEdges(): NormalizedEdge[] {
    const edges: NormalizedEdge[] = [];
    for (const [from, targets] of this.adjacency) {
      for (const to of targets) {
        edges.push({ from, to });
      }
    }
    return edges;
  }

  getNeighbors(name: string): string[] {
    return this.adjacency.get(name) ?? [];
  }

  // Nodes that point TO `name` (its predecessors).
  getPredecessors(name: string): string[] {
    return this.reverseAdjacency.get(name) ?? [];
  }

  // Incoming-edge count, derived from the predecessor list.
  inDegree(name: string): number {
    return this.getPredecessors(name).length;
  }

  // Entry points: nodes with no incoming edges (in-degree 0).
  getSourceNodes(): string[] {
    return Array.from(this.nodeMap.keys()).filter(name => this.inDegree(name) === 0);
  }

  // DFS from a single starting node; returns all simple paths of length >= 2
  private findPathsFrom(
    start: string,
    visited: Set<string>,
    maxDepth: number
  ): string[][] {
    if (visited.size >= maxDepth) return [[start]];

    const newVisited = new Set(visited);
    newVisited.add(start);

    const neighbors = this.getNeighbors(start).filter(n => !newVisited.has(n));

    if (neighbors.length === 0) return [[start]];

    const paths: string[][] = [];
    for (const neighbor of neighbors) {
      for (const sub of this.findPathsFrom(neighbor, newVisited, maxDepth)) {
        paths.push([start, ...sub]);
      }
    }
    return paths;
  }

  findAllPaths(maxDepth = DEFAULT_MAX_DEPTH): string[][] {
    const cached = this.allPathsCache.get(maxDepth);
    if (cached) return cached;

    // Routes start only at entry points (in-degree 0). A node with incoming
    // edges is always reached *through* a predecessor, so starting a route there
    // would yield a mid-chain fragment, not a real end-to-end path.
    const all: string[][] = [];
    for (const name of this.getSourceNodes()) {
      for (const path of this.findPathsFrom(name, new Set(), maxDepth)) {
        if (path.length >= 2) all.push(path);
      }
    }

    this.allPathsCache.set(maxDepth, all);
    return all;
  }

  // Induce a renderable subgraph (unique nodes + edges) from a set of route paths.
  routesToSubgraph(routes: string[][]): {
    nodes: GraphNode[];
    edges: NormalizedEdge[];
  } {
    const nodeNames = new Set<string>();
    const edgeKeys = new Set<string>();
    const edges: NormalizedEdge[] = [];

    for (const route of routes) {
      for (let i = 0; i < route.length; i++) {
        nodeNames.add(route[i]);
        if (i < route.length - 1) {
          const key = `${route[i]}=>${route[i + 1]}`;
          if (!edgeKeys.has(key)) {
            edgeKeys.add(key);
            edges.push({ from: route[i], to: route[i + 1] });
          }
        }
      }
    }

    return {
      nodes: Array.from(nodeNames)
        .map(n => this.nodeMap.get(n))
        .filter((n): n is GraphNode => n !== undefined),
      edges,
    };
  }
}
