import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  define: {
    'process.env.NODE_ENV': JSON.stringify('production')
  },
  build: {
    outDir: 'build',
    emptyOutDir: true,
    sourcemap: false,
    target: 'es2020',
    cssCodeSplit: false,
    lib: {
      entry: 'src/main.js',
      name: 'BroVsBro',
      formats: ['iife'],
      fileName: () => 'brovsbro.iife.js'
    },
    rollupOptions: {
      output: {
        assetFileNames: (assetInfo) => {
          if (assetInfo.name && assetInfo.name.endsWith('.css')) return 'brovsbro.css';
          return 'assets/[name][extname]';
        }
      }
    }
  }
});
