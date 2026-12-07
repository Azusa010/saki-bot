import { spawn } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const require = createRequire(import.meta.url)
const pkgPath = require.resolve('electron-vite/package.json')
const electronViteBin = join(dirname(pkgPath), 'bin', 'electron-vite.js')

const env = { ...process.env }

if (process.platform === 'win32') {
  const desktopRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
  const tmpDir = join(desktopRoot, 'node_modules', '.esbuild-tmp')
  mkdirSync(tmpDir, { recursive: true })
  env.TEMP = tmpDir
  env.TMP = tmpDir
}

const child = spawn(process.execPath, [electronViteBin, ...process.argv.slice(2)], {
  stdio: 'inherit',
  env
})

for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => {
    child.kill(sig)
  })
}

child.on('exit', (code, signal) => {
  if (signal) {
    process.kill(process.pid, signal)
    return
  }
  process.exit(code ?? 0)
})
