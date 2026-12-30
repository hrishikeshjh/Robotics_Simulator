import { createCompiler } from './server/compiler.ts'
import { defineConfig, loadEnv, type ViteDevServer, type PreviewServer } from 'vite'
import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'
import { createAuthRoutes } from './server/auth.ts'
const root = fileURLToPath(new URL('.', import.meta.url))
function compiler(server: ViteDevServer | PreviewServer) {
  const auth = createAuthRoutes(
    loadEnv(server.config.mode, root, [
      'BETTER_AUTH_',
      'GOOGLE_CLIENT_',
      'GITHUB_CLIENT_',
      'SIMTRONIX_ADMIN_EMAILS',
      'SIMTRONIX_DATABASE_',
    ]),
  )
  server.middlewares.use(auth.middleware)
  server.httpServer?.once('close', () => {
    void auth.close().catch(() => {})
  })
  const compile = createCompiler()
  server.middlewares.use((req, res, next) => {
    if (!req.url?.startsWith('/api/')) return next()
    void compile(req, res).catch(next)
  })
}
export default defineConfig({
  optimizeDeps: { include: ['avr8js'] },
  resolve: { alias: [{ find: /^three$/, replacement: 'three/webgpu' }] },
  plugins: [react(), { name: 'local-compiler', configureServer: compiler, configurePreviewServer: compiler }],
  server: { watch: { ignored: ['**/.flux/**'] } },
  build: { chunkSizeWarningLimit: 1600 },
})
