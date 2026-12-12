// Import the ESM configuration directly so esbuild need not enumerate parent directories.
import { build, createServer, preview } from 'vite'
import config from './vite.config.js'
const command = process.argv[2]
const mode = command === 'dev' ? 'development' : 'production'
const options = { ...config({ mode }), configFile: false, mode }
const target = command === 'preview' ? options.preview : options.server
const args = process.argv.slice(3)
if (args.includes('--host'))
  target.host = args[args.indexOf('--host') + 1]?.startsWith('--')
    ? true
    : args[args.indexOf('--host') + 1] || true
if (args.includes('--port')) target.port = Number(args[args.indexOf('--port') + 1])
if (args.includes('--no-open')) target.open = false
if (command === 'build') await build(options)
else {
  const server = command === 'preview' ? await preview(options) : await createServer(options)
  if (command === 'dev') await server.listen()
  server.printUrls()
}
