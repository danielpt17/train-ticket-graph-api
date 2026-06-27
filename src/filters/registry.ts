import { RouteFilter } from './types';
import { publicStartFilter } from './publicStart';
import { sinkEndFilter } from './sinkEnd';
import { hasVulnerabilityFilter } from './hasVulnerability';

export class FilterRegistry {
  private filters = new Map<string, RouteFilter>();

  register(filter: RouteFilter): this {
    this.filters.set(filter.id, filter);
    return this;
  }

  get(id: string): RouteFilter | undefined {
    return this.filters.get(id);
  }

  getAll(): RouteFilter[] {
    return Array.from(this.filters.values());
  }
}

export const filterRegistry = new FilterRegistry()
  .register(publicStartFilter)
  .register(sinkEndFilter)
  .register(hasVulnerabilityFilter);
