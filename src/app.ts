import express from 'express';
import { Graph } from './graph';
import { createGraphRouter } from './routes/graph.routes';
import graphData from './data/graph.json';
import { GraphData } from './types';

export function createApp(): express.Application {
  const app = express();
  app.use(express.json());

  const graph = new Graph(graphData as GraphData);
  app.use('/api', createGraphRouter(graph));

  return app;
}
