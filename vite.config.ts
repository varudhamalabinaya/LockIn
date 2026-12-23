import { resolve } from 'node:path'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  build: {
    outDir: 'dist',
    rollupOptions: {
      input: {
        popup: resolve(import.meta.dirname, 'index.html'),
        blocked: resolve(import.meta.dirname, 'blocked.html'),
        background: resolve(import.meta.dirname, 'src/background.ts'),
        content: resolve(import.meta.dirname, 'src/contentTimer.ts'),
      },
      output: {
        entryFileNames: (chunk) => chunk.name === 'background'
          ? 'background.js'
          : chunk.name === 'content'
            ? 'assets/content.js'
            : 'assets/[name]-[hash].js',
      },
    },
  },
})
