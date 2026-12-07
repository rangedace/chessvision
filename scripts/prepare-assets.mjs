import { copyFile, mkdir } from 'node:fs/promises'

const packages = new URL('../node_modules/', import.meta.url)
const output = new URL('../public/', import.meta.url)
const build = 'stockfish-19-lite-single'

await Promise.all(
  ['engine/', 'licenses/'].map(directory => mkdir(new URL(directory, output), { recursive: true })),
)

await Promise.all([
  [`stockfish/bin/${build}.js`, `engine/${build}.js`],
  [`stockfish/bin/${build}.wasm`, `engine/${build}.wasm`],
  ['stockfish/Copying.txt', 'engine/Copying.txt'],
  ['chess.js/LICENSE', 'licenses/chess.js.txt'],
  ['lucide-static/LICENSE', 'licenses/lucide.txt'],
  ['@fontsource-variable/inter/LICENSE', 'licenses/inter.txt'],
  ['@fontsource-variable/manrope/LICENSE', 'licenses/manrope.txt'],
].map(([source, destination]) => copyFile(new URL(source, packages), new URL(destination, output))))
