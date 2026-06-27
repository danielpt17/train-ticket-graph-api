import { RouteFilter } from './types';

export const publicStartFilter: RouteFilter = {
  id: 'public-start',
  description: 'Routes that start from a publicly exposed service (publicExposed: true)',
  apply(route) {
    return route.length > 0 && route[0].publicExposed === true;
  },
};
