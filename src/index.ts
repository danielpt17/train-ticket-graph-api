import { createApp } from './app';

const PORT = process.env.PORT ?? 3000;
createApp().listen(PORT, () => {
  console.log(`Server listening on http://localhost:${PORT}`);
  console.log(`  GET /api/filters`);
  console.log(`  GET /api/graph?filters=public-start,sink-end   (renderable subgraph)`);
  console.log(`  GET /api/routes?filters=public-start,sink-end  (itemized matched paths)`);
});
