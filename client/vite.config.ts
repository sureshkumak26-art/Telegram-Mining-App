import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    host: '0.0.0.0',
    port: 5173,
    strictPort: true,
    proxy: {
      '/api': { target: 'http://127.0.0.1:3001', changeOrigin: true },
      '/health': { target: 'http://127.0.0.1:3001', changeOrigin: true },
    },
    allowedHosts: true,
  },
  build: {
    sourcemap: false,
    // Split optional/heavy dependencies into separately cacheable bundles.
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return;
          if (id.includes('@walletconnect') || id.includes('@reown') || id.includes('viem')) return 'wallet-connect';
          if (id.includes('/react/') || id.includes('/react-dom/') || id.includes('/scheduler/')) return 'react-vendor';
          if (id.includes('/qrcode/')) return 'qr-code';
          return 'vendor';
        },
      },
    },
    chunkSizeWarningLimit: 600,
  },
});
