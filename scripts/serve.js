// Builds the site and serves dist/ for local development: `npm start`, or PORT=3000 npm start.
// With --watch, source changes rebuild dist/ automatically; reload the page to see them.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { build } from './build.js';
import { startStaticServer } from './static-server.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const port = Number(process.env.PORT ?? 8080);
const { values } = parseArgs({ options: { watch: { type: 'boolean', default: false } } });

try {
  if (values.watch) await build({ watch: true, onRebuild: () => console.log('Rebuilt dist/') });
  else await build();
  const { url } = await startStaticServer(path.join(root, 'dist'), port);
  console.log(`shushot is running at ${url}/`);
} catch (error) {
  console.error(`Could not start: ${error.message}`);
  process.exit(1);
}
