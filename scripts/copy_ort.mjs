// Put ONNX Runtime's WebAssembly next to the page, so that nothing is loaded from another site.
import { copyFileSync, mkdirSync } from 'node:fs'
const from = 'node_modules/onnxruntime-web/dist/', to = 'public/ort/'
mkdirSync(to, { recursive: true })
for (const f of ['ort-wasm-simd-threaded.mjs', 'ort-wasm-simd-threaded.wasm']) copyFileSync(from + f, to + f)
