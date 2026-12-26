import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  server: {
    fs: {
      deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/server/**', '**/*.sqlite*', '**/*profiles.json*']
    },
    watch: { ignored: ['**/*.sqlite*', '**/*profiles.json*'] }
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
    chunkSizeWarningLimit: 750,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/three/examples')) return 'three-loaders';
          if (id.includes('node_modules/three')) return 'three-core';
          return undefined;
        }
      }
    }
  }
});
