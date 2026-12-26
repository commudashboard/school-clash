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
    sourcemap: false
  }
});
