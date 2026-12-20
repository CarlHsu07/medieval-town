import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

const isSingleFile = process.env.SINGLEFILE === '1';

export default defineConfig({
  base: './',
  plugins: isSingleFile ? [viteSingleFile()] : [],
  build: {
    target: 'es2022',
    outDir: isSingleFile ? 'dist-single' : 'dist',
    assetsInlineLimit: isSingleFile ? 100000000 : 4096,
    cssCodeSplit: !isSingleFile,
    rollupOptions: isSingleFile
      ? undefined
      : {
          output: {
            manualChunks(id) {
              if (id.includes('node_modules/@firebase/firestore') || id.includes('node_modules/firebase/firestore')) {
                return 'vendor-firestore';
              }
              if (id.includes('node_modules/firebase') || id.includes('node_modules/@firebase')) {
                return 'vendor-firebase-core';
              }
              if (id.includes('/src/render/sprites/')) {
                return 'game-sprites';
              }
              return undefined;
            },
          },
        },
  },
});
