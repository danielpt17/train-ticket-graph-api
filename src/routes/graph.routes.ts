import { Router, Request, Response } from 'express';
import { Graph } from '../graph';
import { filterRegistry } from '../filters/registry';
import { RouteFilter } from '../filters/types';
import { GraphNode, Route } from '../types';

export function createGraphRouter(graph: Graph): Router {
  const router = Router();

  // Parse + validate the ?filters= query param.
  // Returns the active filters, or null after writing a 400 for unknown ids.
  function parseFilters(
    req: Request,
    res: Response
  ): { filterIds: string[]; activeFilters: RouteFilter[] } | null {
    const raw = req.query.filters ? String(req.query.filters) : '';
    const filterIds = raw
      .split(',')
      .map(s => s.trim())
      .filter(Boolean);

    const unknown = filterIds.filter(id => !filterRegistry.get(id));
    if (unknown.length > 0) {
      res.status(400).json({
        error: `Unknown filter(s): ${unknown.join(', ')}`,
        availableFilters: filterRegistry.getAll().map(f => f.id),
      });
      return null;
    }

    return {
      filterIds,
      activeFilters: filterIds.map(id => filterRegistry.get(id)!),
    };
  }

  // The shared engine: enumerate every route, keep those matching ALL filters (AND).
  function matchingRoutes(activeFilters: RouteFilter[]): string[][] {
    const allPaths = graph.findAllPaths();
    return allPaths.filter(path => {
      const nodes = path
        .map(name => graph.getNode(name))
        .filter((n): n is GraphNode => n !== undefined);
      return activeFilters.every(f => f.apply(nodes));
    });
  }

  // GET /api/filters — list registered filter ids + descriptions.
  router.get('/filters', (_req: Request, res: Response) => {
    res.json(filterRegistry.getAll().map(f => ({ id: f.id, description: f.description })));
  });

  // GET /api/graph?filters=public-start,sink-end
  // The VISUALIZATION endpoint: returns a renderable subgraph { nodes, edges }.
  // No filters -> the full topology. With filters -> the subgraph induced by matching routes.
  router.get('/graph', (req: Request, res: Response) => {
    const parsed = parseFilters(req, res);
    if (!parsed) return;
    const { filterIds, activeFilters } = parsed;

    if (activeFilters.length === 0) {
      return res.json({
        appliedFilters: [],
        nodes: graph.getAllNodes(),
        edges: graph.getAllEdges(),
      });
    }

    const subgraph = graph.routesToSubgraph(matchingRoutes(activeFilters));
    res.json({ appliedFilters: filterIds, ...subgraph });
  });

  // GET /api/routes?filters=public-start,sink-end
  // The ANALYSIS endpoint: returns the itemized matched paths { routes } — no nodes/edges.
  // Each route keeps its start->end ordering, which a bag of edges cannot unambiguously express.
  router.get('/routes', (req: Request, res: Response) => {
    const parsed = parseFilters(req, res);
    if (!parsed) return;
    const { filterIds, activeFilters } = parsed;

    const routes: Route[] = matchingRoutes(activeFilters).map((nodes, i) => ({
      id: `r${i + 1}`,
      nodes,
    }));

    res.json({ appliedFilters: filterIds, routes });
  });

  return router;
}
