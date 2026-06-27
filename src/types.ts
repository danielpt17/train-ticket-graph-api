export interface Vulnerability {
  file: string;
  severity: string;
  message: string;
  metadata: Record<string, string>;
}

export interface GraphNode {
  name: string;
  kind: string;
  language?: string;
  path?: string;
  publicExposed?: boolean;
  vulnerabilities?: Vulnerability[];
  metadata?: Record<string, unknown>;
}

export interface RawEdge {
  from: string;
  to: string | string[];
}

export interface GraphData {
  nodes: GraphNode[];
  edges: RawEdge[];
}

export interface NormalizedEdge {
  from: string;
  to: string;
}

/** A single matched route: an ordered sequence of node names from start to end. */
export interface Route {
  id: string;
  nodes: string[];
}

/** Response of GET /api/graph — a renderable subgraph (no routes). */
export interface GraphResponse {
  appliedFilters: string[];
  nodes: GraphNode[];
  edges: NormalizedEdge[];
}

/** Response of GET /api/routes — the itemized matched paths (no nodes/edges). */
export interface RoutesResponse {
  appliedFilters: string[];
  routes: Route[];
}
