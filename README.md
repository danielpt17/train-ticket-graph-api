# Train Ticket Graph API

A RESTful query engine over the Train Ticket microservices graph. It loads the attached JSON
(services as **nodes**, calls between them as **edges**) and exposes endpoints to render the
graph and to query the **routes** (paths) through it with composable, generic filters.

## What problem this models

The dataset is a real microservices system. The interesting questions are about **connectivity /
attack paths**: *can something reach a database starting from a public service? does a path pass
through a vulnerable node?* So the core abstraction is a **route** — an ordered path of connected
services — and filtering operates over routes, not isolated nodes.

## API

Two endpoints, **separated by concern**, both driven by the same generic filter engine.

### `GET /api/graph?filters=<ids>` — *for visualization*

Returns a **renderable subgraph**: `{ nodes, edges }`. Feed it straight into any graph library
(Cytoscape.js, React Flow, D3-force).

- **No filters** → the full topology (all nodes + edges).
- **With filters** → only the nodes/edges that lie on at least one matching route.

```json
{
  "appliedFilters": ["has-vulnerability"],
  "nodes": [ { "name": "order-service", "kind": "service", "vulnerabilities": [ ... ] }, ... ],
  "edges": [ { "from": "auth-service", "to": "prod-postgresdb" }, ... ]
}
```

### `GET /api/routes?filters=<ids>` — *for analysis (metrics, ranking, highlighting)*

Returns the **itemized matched paths**: `{ routes }`. Each route is an ordered list of node
**names**, with a stable `id`.

```json
{
  "appliedFilters": ["public-start", "sink-end"],
  "routes": [
    { "id": "r1", "nodes": ["frontend", "admin-basic-info-service", "order-service", "prod-postgresdb"] },
    ...
  ]
}
```

### `GET /api/filters`

Lists the registered filter ids and descriptions (so a client can build the filter UI dynamically).

### Filters (combined with **AND**)

| id | meaning |
|---|---|
| `public-start` | Route starts at a publicly exposed service (`publicExposed: true`) |
| `sink-end` | Route ends at a data sink (`rds` / `sqs` / `sql`) |
| `has-vulnerability` | Route passes through at least one node with a known vulnerability |

```bash
GET /api/routes?filters=public-start,sink-end,has-vulnerability   # the most dangerous chains
GET /api/graph?filters=has-vulnerability                          # subgraph of vulnerable paths
```

## Key decisions

### Why two endpoints instead of one

The original instinct was "one graph endpoint returning `{ nodes, edges }` is enough — the client
can rebuild routes from the edges." That's true **for drawing**, but not for **listing the actual
matched paths**. A bag of edges is ambiguous about where each route starts and ends. Example,
filter `sink-end` with one match `A → B → DB`:

```
returned edges:  { A→B, B→DB }
paths over them: A → B        (ends at B — never matched)
                 A → B → DB   (the real match)
```

To recover *which complete paths matched*, a client would have to re-run the path-finding **and**
re-apply the filter — i.e. duplicate the server's logic. So:

- **`/api/graph`** answers *"what should I draw?"* → nodes + edges are sufficient and ideal.
- **`/api/routes`** answers *"what are the actual paths, how many, which to highlight/rank?"* →
  needs the ordered routes, which the edge set cannot unambiguously express.

Keeping route-finding + filter semantics on the **server** makes it the single source of truth:
every client (web, mobile, CLI) stays thin and can't drift out of sync as filters evolve.

### No redundant / derivable data on the wire

- **Routes carry node *names*, not full node objects.** A node appears in many routes; embedding
  its full object each time would duplicate data and bloat the payload. The client joins names to
  the node attributes it already loaded from `/api/graph` (normalization).
- The two endpoints don't overlap: `/api/graph` never returns routes, `/api/routes` never returns
  nodes/edges. (Invariant: for the same filters, the graph's nodes/edges = the union of the routes.)

### Generic, extensible filter model

A filter is just a predicate over a route:

```typescript
interface RouteFilter {
  id: string;
  description: string;
  apply(route: GraphNode[]): boolean;
}
```

This is the most extensible shape for "add filters easily": `public-start` looks at the first
node, `sink-end` the last, `has-vulnerability` any node — and future filters like *"routes longer
than 3 hops"* or *"routes avoiding service X"* drop in with no engine changes. New filters are one
file + one `registry.register()` call. Both endpoints inherit them automatically.

### Path-finding

DFS enumerates **simple** paths (a visited-set prevents infinite loops in the cyclic graph), with a
configurable `maxDepth` safety ceiling (default 30). Filters are applied to the enumerated paths.

Routes start **only at entry points** — nodes with **in-degree 0** (nothing calls into them, e.g.
`frontend`, `gateway-service`, the `admin-*`/`preserve-*` services). A node with incoming edges is
always reached *through* a predecessor, so starting a route there would produce a mid-chain fragment
(e.g. `food-service → … → prod-postgresdb`, when `food-service` is really reached via
`preserve-service`) rather than a real end-to-end path. This also trims the route count.

> **Caveat:** a node that lives *only* inside a cycle has no in-degree-0 source and would not appear
> as a route start. Not an issue for this dataset, but worth noting.

### Performance (implemented)

- **`findAllPaths()` is memoized** (the graph is static), so the expensive enumeration runs once and
  is reused across requests rather than recomputed per call. The cache must be invalidated if the
  graph ever becomes mutable.
- **`reverseAdjacency` + derived in-degree** are built once in the constructor (same pass as the
  adjacency list), enabling entry-point detection and backward traversal without rescanning edges.
- **Source-only enumeration** starts DFS only from in-degree-0 nodes, which both fixes the mid-chain
  fragment problem and trims the number of paths enumerated.

### Potential future optimizations (not implemented)

Listing all distinct routes is inherently exponential, so at large scale the route endpoint must be
bounded while the visualization endpoint can stay linear:

- **Compute `/api/graph` via reachability** — *(forward-reachable from sources)* ∩ *(backward-reachable from sinks)*, two BFS passes (O(V+E)) instead of enumeration.
- **Pagination / top-N on `/api/routes`** — bound payload size for large result sets.
- **Predicate pushdown** — apply filter constraints *during* traversal instead of enumerate-then-filter.
- **Graph database (e.g. Neo4j)** — indexed path queries and native pagination at 10k+ nodes.

## Assumptions

- **`"to"`** may be a string or an array; both are normalized to edges on load.
- **Sink kinds:** `rds`, `sqs`, `sql`.
- **Missing nodes:** the JSON references `assurance-service` only in edges, not in the nodes array;
  the loader creates a stub node rather than crashing.
- **A "route" is a multi-hop path** (length ≥ 2). Single isolated nodes (e.g. `gateway-service`,
  which is `publicExposed` but has no outgoing edges) appear in `/api/graph` but in no route.

## Architecture

```
src/
  types.ts                — shared interfaces (GraphNode, Route, response shapes)
  graph.ts                — Graph: parses JSON, adjacency list, DFS path-finding, subgraph induction
  filters/
    types.ts              — RouteFilter interface
    registry.ts           — FilterRegistry + registered built-ins
    publicStart.ts / sinkEnd.ts / hasVulnerability.ts
  routes/graph.routes.ts  — Express router: /api/graph, /api/routes, /api/filters
  app.ts / index.ts       — app factory + entry point
```

## Running

```bash
npm install
npm run dev      # http://localhost:3000
```

## Adding a new filter

1. Create `src/filters/myFilter.ts`:

```typescript
import { RouteFilter } from './types';

export const myFilter: RouteFilter = {
  id: 'my-filter',
  description: 'What it matches',
  apply: route => route.some(node => /* condition */ true),
};
```

2. Register it in `src/filters/registry.ts`:

```typescript
export const filterRegistry = new FilterRegistry()
  .register(publicStartFilter)
  .register(sinkEndFilter)
  .register(hasVulnerabilityFilter)
  .register(myFilter);   // ← add this line
```

It's immediately available on both `/api/graph?filters=my-filter` and `/api/routes?filters=my-filter`.
