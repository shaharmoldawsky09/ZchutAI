// Copies website/ to dist/ and bundles the one npm dependency the browser needs.
import { cp, rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const at = (p) => fileURLToPath(new URL(`../${p}`, import.meta.url));

await rm(at('dist'), { recursive: true, force: true });
await cp(at('website'), at('dist'), {
  recursive: true,
  filter: (source) => !source.endsWith('.DS_Store') && !source.includes('apps-script'),
});
await build({
  entryPoints: { 'realtime-client': '@neon/realtime/client' },
  outdir: at('dist/vendor'),
  absWorkingDir: at('.'),
  bundle: true,
  format: 'esm',
  platform: 'browser',
  target: 'es2022',
  minify: true,
  logLevel: 'info',
});
// Every page script must at least parse.
await build({ entryPoints: [at('dist/js/*.js')], bundle: false, write: false, outdir: at('dist/.check'), logLevel: 'warning' });
console.log('Built dist/');
