import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { createApiHandler } from './server/index.js'

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    {
      name: 'task-board-api',
      configureServer(server) {
        server.middlewares.use(createApiHandler())
      },
    },
  ],
})
