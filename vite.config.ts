import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react()],
  optimizeDeps: {
    exclude: ['lucide-react'],
  },
  build: {
    // Target modern browsers — eliminates legacy Babel class transforms (fixes Best Practices legacy JS audit)
    target: ['es2020', 'chrome87', 'firefox78', 'safari14', 'edge88'],
    // Source maps allow Lighthouse to properly attribute JS to sources (fixes Best Practices audit)
    sourcemap: true,
    // CSS code splitting reduces unused CSS loaded per page
    cssCodeSplit: true,
    // Reduce chunk size warnings threshold
    chunkSizeWarningLimit: 1000,
    rollupOptions: {
      output: {
        // Manual chunk splitting for better caching and smaller initial bundles
        manualChunks: {
          'react-vendor': ['react', 'react-dom'],
          'ui-icons': ['lucide-react'],
        },
      },
    },
  },
});
