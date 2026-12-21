// Bundle the REAL frontend (src/frontend/index.jsx) for the local
// Playwright harness. Only the Forge platform surface is aliased to
// harness stand-ins; every FreshMandate module (frontend, core engine,
// check pipeline, demo scenarios, gate, permit, trust) is the shipped
// code. node:crypto is aliased to a synchronous SHA-256 shim because
// WebCrypto is async-only (see e2e/mocks/node-crypto.js; the shim is
// unit-tested against node:crypto in test/e2e-sha256-shim.test.js).
import { build } from 'esbuild';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');

await build({
  entryPoints: [join(root, 'src/frontend/index.jsx')],
  bundle: true,
  format: 'iife',
  platform: 'browser',
  target: ['es2022'],
  jsx: 'automatic',
  define: { 'process.env.NODE_ENV': '"production"' },
  alias: {
    '@forge/react': join(here, 'mocks/forge-react.jsx'),
    '@forge/bridge': join(here, 'mocks/forge-bridge.js'),
    'node:crypto': join(here, 'mocks/node-crypto.js'),
  },
  outfile: join(here, '.build/bundle.js'),
  logLevel: 'info',
});
