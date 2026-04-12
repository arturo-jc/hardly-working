import { resolve } from 'node:path';
import { defineConfig, externalizeDepsPlugin } from 'electron-vite';
import angular from '@analogjs/vite-plugin-angular';
import tailwindcss from '@tailwindcss/postcss';

export default defineConfig({
  main: {
    plugins: [externalizeDepsPlugin()],
  },
  preload: {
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
