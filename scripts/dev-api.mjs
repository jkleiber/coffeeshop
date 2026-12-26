// Local stand-in for Vercel's /api functions: `npm run dev:api`.
// Serves api/<path>.js on http://127.0.0.1:3001/api/<path>; Vite proxies /api here.
//
// With --emulators it points the Admin SDK at the local Firebase emulators and
// turns on SMS dev mode (every code is 123456, texts are printed here).
import http from 'node:http'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { existsSync } from 'node:fs'

// Like Vercel, give the functions the project's variables (e.g. VITE_BRAND_NAME).
// Variables already set in the shell win, and .env.local wins over .env.
const rootDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
for (const file of ['.env.local', '.env']) {
  const envPath = path.join(rootDir, file)
  if (existsSync(envPath)) process.loadEnvFile(envPath)
}

if (process.argv.includes('--emulators')) {
  process.env.FIRESTORE_EMULATOR_HOST ??= '127.0.0.1:8080'
  process.env.FIREBASE_AUTH_EMULATOR_HOST ??= '127.0.0.1:9099'
  process.env.GCLOUD_PROJECT ??= 'demo-coffeeshop'
  process.env.SMS_DEV_MODE ??= 'true'
}

const apiDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'api')
const PORT = Number(process.env.API_PORT ?? 3001)

const server = http.createServer(async (req, res) => {
  res.status = (code) => { res.statusCode = code; return res }
  res.json = (data) => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(data)) }

  const route = new URL(req.url, 'http://localhost').pathname.replace(/^\/api\//, '')
  const file = path.join(apiDir, route + '.js')
  // Only real function files: no ../ tricks, no _lib helpers
  if (!file.startsWith(apiDir + path.sep) || route.split('/').some(p => p.startsWith('_')) || !existsSync(file)) {
    return res.status(404).json({ error: 'Not found' })
  }

  let raw = ''
  for await (const chunk of req) raw += chunk
  try {
    req.body = raw ? JSON.parse(raw) : {}
  } catch {
    return res.status(400).json({ error: 'Invalid JSON' })
  }

  try {
    const { default: handler } = await import(pathToFileURL(file).href)
    await handler(req, res)
  } catch (err) {
    console.error(err)
    if (!res.headersSent) res.status(500).json({ error: 'Something went wrong on the server.' })
  }
  console.log(`${req.method} /api/${route} -> ${res.statusCode}`)
})

server.listen(PORT, '127.0.0.1', () => console.log(`API functions on http://127.0.0.1:${PORT}/api`))
