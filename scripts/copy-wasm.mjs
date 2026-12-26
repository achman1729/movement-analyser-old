// Copies MediaPipe's WebAssembly runtime for vision tasks into public/wasm, so the
// app serves it itself instead of loading it from a CDN. Runs after pnpm install.
import { copyFileSync, existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const source = join(root, 'node_modules', '@mediapipe', 'tasks-vision', 'wasm')
const target = join(root, 'public', 'wasm')

if (!existsSync(source)) {
  console.warn('[copy-wasm] @mediapipe/tasks-vision is not installed yet, skipping.')
  process.exit(0)
}

// FilesetResolver.forVisionTasks() loads vision_wasm_internal.js and .wasm.
// The package also ships other runtimes (about 50 MB) that this app doesn't use.
const files = readdirSync(source).filter((name) => name.startsWith('vision_wasm_internal.'))
if (files.length === 0) {
  console.error('[copy-wasm] No vision_wasm_internal files found in @mediapipe/tasks-vision.')
  process.exit(1)
}

rmSync(target, { recursive: true, force: true })
mkdirSync(target, { recursive: true })
for (const name of files) copyFileSync(join(source, name), join(target, name))
console.log(`[copy-wasm] Copied ${files.join(', ')} to public/wasm`)
