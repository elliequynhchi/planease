import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

function localApiPlugin() {
  return {
    name: 'local-api-plugin',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        if (req.url !== '/api/parse-task' && req.url !== '/api/breakdown') {
          return next()
        }

        const chunks = []
        req.on('data', (chunk) => chunks.push(chunk))
        req.on('end', async () => {
          try {
            const raw = Buffer.concat(chunks).toString('utf8')
            req.body = raw ? JSON.parse(raw) : {}
          } catch {
            req.body = {}
          }

          const wrappedRes = {
            statusCode: 200,
            status(code) {
              this.statusCode = code
              return this
            },
            json(payload) {
              res.statusCode = this.statusCode
              res.setHeader('Content-Type', 'application/json')
              res.end(JSON.stringify(payload))
            },
          }

          try {
            const modPath =
              req.url === '/api/parse-task'
                ? './api/parse-task.js'
                : './api/breakdown.js'
            const { default: handler } = await import(`${modPath}?t=${Date.now()}`)
            await handler(req, wrappedRes)
          } catch (err) {
            wrappedRes.status(500).json({ error: String(err?.message || err) })
          }
        })
      })
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), localApiPlugin()],
})
