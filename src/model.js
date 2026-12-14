import { env, pipeline } from '@huggingface/transformers';
import ortModule from 'onnxruntime-web/ort-wasm-simd-threaded.asyncify.mjs?url';
import ortWasm from 'onnxruntime-web/ort-wasm-simd-threaded.asyncify.wasm?url';

export const MODEL = 'onnx-community/gemma-3-1b-it-ONNX-GQA';
export const DTYPE = 'q4f16';

export async function openModel(progressCallback, useBrowserCache) {
  env.allowLocalModels = false;
  env.useBrowserCache = useBrowserCache;
  // A single WASM thread needs no cross-origin isolation on GitHub Pages.
  env.backends.onnx.wasm.numThreads = 1;
  env.backends.onnx.wasm.wasmPaths = {
    mjs: new URL(ortModule, self.location.origin).href,
    wasm: new URL(ortWasm, self.location.origin).href,
  };
  return pipeline('text-generation', MODEL, {
    device: 'webgpu',
    dtype: DTYPE,
    progress_callback: progressCallback,
  });
}

export async function generate(model, messages, maxNewTokens, options = {}) {
  const [{ generated_text: conversation }] = await model(messages, {
    max_new_tokens: maxNewTokens,
    do_sample: false,
    ...options,
  });
  const reply = conversation.at(-1);
  const text = conversation.length > messages.length && reply?.role === 'assistant'
    ? reply.content.trim()
    : '';
  if (!text) throw new Error('模型沒有產生回覆。');
  return text;
}
