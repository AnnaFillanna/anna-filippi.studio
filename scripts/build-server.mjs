import { build } from 'vite';

await build({
  configFile: false,
  publicDir: false,
  ssr: { noExternal: true },
  build: {
    ssr: 'server/hetzner.mjs',
    outDir: 'dist-server',
    rollupOptions: { output: { entryFileNames: 'server.mjs' } },
  },
});
