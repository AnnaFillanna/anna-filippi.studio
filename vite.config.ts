import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const projectRoot = fileURLToPath(new URL('.', import.meta.url));
const input: Record<string, string> = {
  main: resolve(projectRoot, 'index.html'),
};
const adminHtml = resolve(projectRoot, 'admin.html');
if (existsSync(adminHtml)) input.admin = adminHtml;

export default defineConfig({
  plugins: [react()],
  base: '/',
  build: {
    rollupOptions: {
      input,
    },
  },
});
