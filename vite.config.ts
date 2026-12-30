import { defineConfig } from 'vite'
import tsconfigPaths from 'vite-tsconfig-paths'

export default defineConfig({
  base: './',
  plugins: [tsconfigPaths()],
  resolve: {
    alias: {
      '@': '/src',
    },
  },
  server: {
    port: 3000,
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
    minify: 'esbuild',
    rollupOptions: {
      output: {
        assetFileNames: (assetInfo) => {
          let extName = assetInfo.name.split('/')[1]
          if (/css/.test(assetInfo.name ?? '')) {
            extName = 'css'
          }
          return `assets/${extName}[name][hash][extname]`
        },
        chunkFileNames: 'assets/[name][hash].js',
        entryFileNames: 'assets/[name][hash].js',
      },
    },
  },
})