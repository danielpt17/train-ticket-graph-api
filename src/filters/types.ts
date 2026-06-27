import { GraphNode } from '../types';

export interface RouteFilter {
  id: string;
  description: string;
  /** Returns true if the route satisfies this filter */
  apply(route: GraphNode[]): boolean;
}
