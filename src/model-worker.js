import { InterruptableStoppingCriteria, env } from '@huggingface/transformers';
import { coversTerms, guardianPrompt, planSellerTurn, warrantyQuestion } from './agent-prompts.js';
import { DTYPE, MODEL, generate, openModel } from './model.js';
import { explicitPolicyConflict, hasWarrantyClaim, parseGuardian, parseWarranty, uncertain } from './response-validator.js';
import { checkWebGPU } from './webgpu.js';

const weights = `onnx/model_${DTYPE}.onnx_data`;
let model;
let loading = false;
let activeTurn;
const post = (type, fields = {}) => self.postMessage({ type, ...fields });

async function openCache() {
  try {
    return await self.caches.open(env.cacheKey);
  } catch {
    return null;
  }
}

async function hasWeights(cache) {
  try {
    const keys = await cache?.keys();
    return keys?.some(({ url }) => url.includes(`/${MODEL}/`) && new URL(url).pathname.endsWith(weights)) ?? false;
  } catch {
    return false;
  }
}

function explainError(error, phase) {
  const detail = error?.message ?? String(error);
  if (/WebGPU 裝置|未提供 WebGPU|缺少此模型/.test(detail)) return detail;
  if (/out of memory|oom|allocat|memory|buffer size|buffer binding/i.test(detail)) {
    return 'GPU 或瀏覽器記憶體不足。請關閉其他分頁或應用程式，再重試載入。';
  }
  if (/\b401\b|\b403\b|unauthori[sz]ed|forbidden/i.test(detail)) {
    return '模型來源拒絕下載。請確認 Hugging Face 上的公開權重是否仍可存取，再重試。';
  }
  if (/fetch|network|download|cors|failed to load|could not locate/i.test(detail)) {
    return '模型檔案無法載入。請檢查網路或 Hugging Face 下載有無被攔截，再重試載入。';
  }
  return phase === 'load'
    ? '模型無法初始化。請關閉其他分頁或使用更新的桌面版 Chrome 或 Edge，再重試載入。'
    : '本機模型生成失敗。請重試載入，再送出問題。';
}

async function load() {
  if (model || loading) return;
  loading = true;
  try {
    await checkWebGPU();
    const cache = await openCache();
    const cached = await hasWeights(cache);
    post('cache', { available: Boolean(cache), cached });
    post('progress', { phase: cached ? 'loading' : 'downloading' });
    let lastUpdate = 0;
    model = await openModel(({ status, file, loaded, total }) => {
      if (file !== weights || cached) return;
      if (status === 'done') post('progress', { phase: 'loading' });
      if (status === 'progress' && performance.now() - lastUpdate > 250) {
        lastUpdate = performance.now();
        post('progress', { phase: 'downloading', loaded, total });
      }
    }, Boolean(cache));
    post('loaded', { cached: await hasWeights(cache) });
  } catch (error) {
    console.error('Gemma load:', error);
    post('error', { message: explainError(error, 'load') });
  } finally {
    loading = false;
  }
}

async function runTurn({ id, scenario, history, question, opening }) {
  if (!model || activeTurn) return;
  const stopping = new InterruptableStoppingCriteria();
  const options = { stopping_criteria: [stopping] };
  activeTurn = { id, stopping };
  try {
    const plan = planSellerTurn(scenario, history, question, opening);
    const generated = await generate(model, plan.messages, opening ? 55 : 150, options);
    const useFallback = (plan.required && !plan.required.test(generated)) || plan.avoid?.test(generated);
    const reply = useFallback ? plan.fallback : generated;
    let response = reply;
    if (opening) response = `${reply}\n\n${plan.attachment}`;
    else if (plan.attachment && !coversTerms(plan.terms, reply)) response = plan.attachment;
    if (stopping.interrupted) return;
    post('seller', { id, response });
    const transcript = history.filter(({ contextOnly }) => !contextOnly);
    if (!opening) transcript.push({ role: 'user', content: question });
    transcript.push({ role: 'assistant', content: response });
    const warranty = hasWarrantyClaim(response);
    let assessment;
    for (const retry of [false, true]) {
      const format = warranty ? warrantyQuestion(response, retry) : { messages: guardianPrompt(transcript, retry) };
      const raw = await generate(model, format.messages, 20, options);
      if (stopping.interrupted) return;
      assessment = warranty ? parseWarranty(raw, format, transcript) : parseGuardian(raw, transcript);
      if (assessment) break;
    }
    if (assessment?.status !== 'alert') {
      assessment = explicitPolicyConflict(transcript) ?? assessment;
    }
    post('guardian', { id, assessment: assessment ?? uncertain });
  } catch (error) {
    if (!stopping.interrupted) {
      console.error('Gemma generation:', error);
      post('error', { id, message: explainError(error, 'generation') });
    }
  } finally {
    activeTurn = null;
    post('done', { id });
  }
}

self.addEventListener('message', ({ data }) => {
  if (data.type === 'load') void load();
  if (data.type === 'turn') void runTurn(data);
  if (data.type === 'cancel' && activeTurn?.id === data.id) activeTurn.stopping.interrupt();
});
