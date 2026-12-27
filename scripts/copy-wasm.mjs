/**
 * Purpose: Puts MediaPipe's runtime into public/wasm, so the app serves it itself instead of
 * loading it from another website.
 * How it works: It copies the files the pose worker needs out of node_modules. pnpm runs it by itself
 * after every install.
 */
import { copyFileSync, existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const source = join(root, 'node_modules', '@mediapipe', 'tasks-vision', 'wasm')
const target = join(root, 'public', 'wasm')

// On the very first install the package may not be there yet. pnpm runs this again later.
if (!existsSync(source)) {
  console.warn('[copy-wasm] @mediapipe/tasks-vision is not installed yet, skipping.')
  process.exit(0)
}

// The pose model runs in a module worker, which needs the "module" build of the runtime.
// The package also ships other runtimes (about 50 MB) that this app doesn't use.
const files = readdirSync(source).filter((name) => name.startsWith('vision_wasm_module_internal.'))
if (files.length === 0) {
  console.error('[copy-wasm] No vision_wasm_module_internal files in @mediapipe/tasks-vision.')
  process.exit(1)
}

// Start with an empty folder, so files from an older version can't stay behind.
rmSync(target, { recursive: true, force: true })
mkdirSync(target, { recursive: true })
for (const name of files) copyFileSync(join(source, name), join(target, name))
console.log(`[copy-wasm] Copied ${files.join(', ')} to public/wasm`)
