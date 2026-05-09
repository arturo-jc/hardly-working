import { resolve } from 'node:path';
import { defineConfig, externalizeDepsPlugin } from 'electron-vite';
import angular from '@analogjs/vite-plugin-angular';
import tailwindcss from '@tailwindcss/postcss';

export default defineConfig({
  main: {
    build: {
      lib: { entry: { index: resolve(__dirname, 'src/app/main.ts') } },
      rollupOptions: {
        external: [/^@libsql\//],
      },
    },
    plugins: [externalizeDepsPlugin()],
  },
  preload: {
    build: {
      lib: { entry: { index: resolve(__dirname, 'src/app/preload.ts') } },
    },
    plugins: [externalizeDepsPlugin()],
  },
  renderer: {
    root: 'src/renderer',
    resolve: {
      alias: {
        '@shared': resolve(__dirname, 'src/shared'),
      },
    },
    plugins: [angular({ tsconfig: resolve(__dirname, 'tsconfig.web.json') })],
    css: {
      postcss: {
        plugins: [tailwindcss()],
      },
    },
  },
});
