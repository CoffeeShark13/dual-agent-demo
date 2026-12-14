const MODEL_TIMEOUT = 20 * 60_000;
const GENERATION_TIMEOUT = 2 * 60_000;

export function createAgentController(handle) {
  let worker;
  let timer;
  let activeId;
  let ready = false;

  function fail(message, id = activeId) {
    clearTimeout(timer);
    worker?.terminate();
    worker = undefined;
    ready = false;
    activeId = undefined;
    handle({ type: 'error', id, message });
  }

  function watchdog(duration, message) {
    clearTimeout(timer);
    timer = setTimeout(() => fail(message), duration);
  }

  function receive({ data, currentTarget }) {
    if (currentTarget !== worker || (data.id !== undefined && data.id !== activeId)) return;
    if (data.type === 'error') {
      fail(data.message, data.id);
      return;
    }
    if (data.type === 'loaded') {
      clearTimeout(timer);
      ready = true;
    }
    if (data.type === 'seller') watchdog(GENERATION_TIMEOUT, '守護 Agent 分析逾時。請重試載入。');
    if (data.type === 'done') {
      clearTimeout(timer);
      activeId = undefined;
    }
    handle(data);
  }

  return {
    load() {
      if (worker) return;
      try {
        worker = new Worker(new URL('./model-worker.js', import.meta.url), { type: 'module' });
        worker.addEventListener('message', receive);
        worker.addEventListener('error', (event) => {
          if (event.currentTarget === worker) fail('無法啟動本機 AI。請重試載入或更新瀏覽器。');
        });
        watchdog(MODEL_TIMEOUT, '模型載入逾時。請檢查網路後重試載入。');
        worker.postMessage({ type: 'load' });
      } catch {
        fail('無法啟動本機 AI。請重試載入或更新瀏覽器。');
      }
    },
    run(turn) {
      if (!ready || activeId !== undefined) return false;
      activeId = turn.id;
      watchdog(GENERATION_TIMEOUT, '店員 Agent 生成逾時。請重試載入。');
      worker.postMessage({ type: 'turn', ...turn });
      return true;
    },
    cancel() {
      if (activeId !== undefined) worker.postMessage({ type: 'cancel', id: activeId });
    },
  };
}
