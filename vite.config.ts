import { createRequire } from 'node:module'
import os from 'node:os'
import path from 'node:path'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

const require = createRequire(import.meta.url)
const { handleShare } = require('./electron/shares.cjs') as {
  handleShare: (dir: string, req: unknown, res: unknown) => Promise<void>
}
const shareDir = path.join(os.tmpdir(), 'zhijian-shares')

const notionProxy = {
  target: 'https://api.notion.com',
  changeOrigin: true,
  rewrite: (url: string) => url.replace(/^\/api\/notion/, ''),
}

function sharePlugin() {
  const attach = (server: { middlewares: { use: (fn: (req: { url?: string }, res: unknown, next: () => void) => void) => void } }) => {
    server.middlewares.use((req, res, next) => {
      if (!req.url?.startsWith('/api/share')) {
        next()
        return
      }
      void handleShare(shareDir, req, res)
    })
  }
  return {
    name: 'zhijian-share',
    configureServer: attach,
    configurePreviewServer: attach,
  }
}

export default defineConfig({
  plugins: [react(), sharePlugin()],
  server: {
    port: 5173,
    proxy: { '/api/notion': notionProxy },
  },
  preview: {
    proxy: { '/api/notion': notionProxy },
  },
})
