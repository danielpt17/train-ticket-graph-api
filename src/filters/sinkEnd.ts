import { RouteFilter } from './types';

const SINK_KINDS = new Set(['rds', 'sqs', 'sql']);

export const sinkEndFilter: RouteFilter = {
  id: 'sink-end',
  description: 'Routes that end at a data sink (rds / sqs / sql)',
  apply(route) {
    if (route.length === 0) return false;
    return SINK_KINDS.has(route[route.length - 1].kind);
  },
};
