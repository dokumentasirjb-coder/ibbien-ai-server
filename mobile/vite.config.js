import path from 'path';
import { fileURLToPath } from 'url';
import { defineConfig } from 'vite';
import framework7 from 'rollup-plugin-framework7';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export default defineConfig({
  plugins: [
    framework7({
      emitCss: false,
    }),
  ],
  base: '',
  build: {
    outDir: path.resolve(__dirname, './cordova/www'),
    assetsInlineLimit: 0,
    emptyOutDir: true,
    rollupOptions: {
      treeshake: false,
    },
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  server: {
    host: true,
    port: 5174,
  },
  esbuild: {
    jsxFactory: '$jsx',
    jsxFragment: '"Fragment"',
  },
});
