import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));

// netguard and cfx-lint are imported from their sources and run unchanged; their Node imports
// are pointed at small browser stand-ins (an in-memory file system, POSIX paths).
const alias = [
  { find: /^(node:)?fs$/, replacement: here('./src/shims/fs.ts') },
  { find: /^(node:)?path$/, replacement: here('./src/shims/path.ts') },
  { find: /^(node:)?url$/, replacement: here('./src/shims/url.ts') },
  { find: /^(node:)?os$/, replacement: here('./src/shims/os.ts') },
  { find: /^(node:)?(crypto|child_process)$/, replacement: here('./src/shims/empty.ts') },
  { find: /^(readline-sync|tmp)$/, replacement: here('./src/shims/empty.ts') },
];

// fengari (the Lua VM cfx-lint uses) picks Node or browser code with `typeof process` and reads
// `process.env.FENGARICONF`; fengari-web replaces both at build time, so do the same here.
const fengariBrowser = {
  name: 'fengari-browser',
  transform(code: string, id: string) {
    if (!/[\\/]fengari[\\/]src[\\/][^\\/]+\.js$/.test(id)) return null;
    return { code: code.replace(/process\.env\.FENGARICONF/g, 'undefined').replace(/typeof process\b/g, '"undefined"'), map: null };
  },
};

export default defineConfig({
  plugins: [fengariBrowser],
  // Dev pre-bundles fengari separately; give that step the same plugin.
  optimizeDeps: { rolldownOptions: { plugins: [fengariBrowser] } },
  base: './',
  resolve: { alias },
  worker: { format: 'es', plugins: () => [fengariBrowser] },
  server: { fs: { allow: ['..'] } },
  build: { target: 'es2022', chunkSizeWarningLimit: 1500 },
  test: { environment: 'node' },
});
