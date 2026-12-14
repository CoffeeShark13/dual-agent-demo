import { createAgentController } from './src/agent-controller.js';
import { product } from './src/product-data.js';
import { uncertain } from './src/response-validator.js';
import { checkWebGPU } from './src/webgpu.js';

const chatMessages = document.querySelector('#chatMessages');
const chatForm = document.querySelector('#chatForm');
const messageInput = document.querySelector('#messageInput');
const turnCounter = document.querySelector('#turnCounter');
const eventLog = document.querySelector('#eventLog');
const logCount = document.querySelector('#logCount');
const guardianCard = document.querySelector('#guardianCard');
const guardianTitle = document.querySelector('#guardianTitle');
const guardianMessage = document.querySelector('#guardianMessage');
const guardianStatus = document.querySelector('#guardianStatus');
const evidenceBox = document.querySelector('#evidenceBox');
const evidenceText = document.querySelector('#evidenceText');
const decisionResult = document.querySelector('#decisionResult');
const deviceStatus = document.querySelector('#deviceStatus');
const modelStatus = document.querySelector('#modelStatus');
const startButton = document.querySelector('#startModelButton');
const cacheStatus = document.querySelector('#cacheStatus');
const downloadStatus = document.querySelector('#downloadStatus');
const downloadProgress = document.querySelector('#downloadProgress');
const downloadDetail = document.querySelector('#downloadDetail');
const acceptButton = document.querySelector('#acceptButton');
const rejectButton = document.querySelector('#rejectButton');
const suggestions = document.querySelectorAll('.suggestion');
const sendButton = chatForm.querySelector('button[type="submit"]');

const state = {
  scenario: 'risk',
  history: [],
  events: [],
  turn: null,
  draining: false,
  session: 0,
  nextId: 0,
  deviceOK: false,
  modelStage: 'idle',
  viewedProduct: false,
  stopped: false,
  alert: null,
};
const timeNow = () => new Intl.DateTimeFormat('zh-TW', { hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date());
const controller = createAgentController(onModelEvent);

function syncControls() {
  const busy = Boolean(state.turn || state.draining);
  const canAsk = state.modelStage === 'ready' && !busy && !state.stopped;
  messageInput.disabled = sendButton.disabled = !canAsk;
  suggestions.forEach((button) => { button.disabled = !canAsk; });
  acceptButton.disabled = busy || state.stopped || !state.history.length;
  rejectButton.disabled = state.stopped;
  startButton.disabled = !state.deviceOK || !['idle', 'failed'].includes(state.modelStage);
  startButton.hidden = !['idle', 'failed'].includes(state.modelStage);
  startButton.textContent = state.modelStage === 'failed' ? '重試載入' : '啟動本機 AI';
}

function setModelStage(stage, text) {
  state.modelStage = stage;
  modelStatus.textContent = text;
  modelStatus.dataset.stage = stage;
  syncControls();
}

function readyStatus() {
  setModelStage('ready', '本機 AI 已就緒');
}

function showDownload({ phase, loaded, total }) {
  const downloading = phase === 'downloading';
  const text = downloading ? '正在下載模型檔案…' : '正在載入模型至 GPU…';
  if (modelStatus.textContent !== text) setModelStage(phase, text);
  downloadStatus.hidden = !downloading;
  if (!downloading) return;
  const hasTotal = Number.isFinite(total) && total > 0 && loaded <= total;
  if (hasTotal) {
    downloadProgress.max = total;
    downloadProgress.value = loaded;
    downloadDetail.textContent = `主要權重 ${Math.floor(loaded / total * 100)}%`;
  } else {
    downloadProgress.removeAttribute('value');
    downloadDetail.textContent = loaded
      ? `已讀取 ${Math.floor(loaded / 1_000_000)} MB`
      : '正在取得模型檔案';
  }
}

function onModelEvent(event) {
  const turn = state.turn;
  const current = turn && turn.id === event.id && turn.session === state.session;
  switch (event.type) {
    case 'cache':
      cacheStatus.hidden = false;
      cacheStatus.textContent = event.cached ? '已找到主要權重快取。'
        : event.available ? '瀏覽器可快取模型檔案。' : '此瀏覽器目前無法快取模型，重新整理後可能需要再次下載。';
      break;
    case 'progress':
      showDownload(event);
      break;
    case 'loaded':
      downloadStatus.hidden = true;
      cacheStatus.hidden = false;
      cacheStatus.textContent = event.cached ? '主要權重已存於本瀏覽器的快取。' : '主要權重未儲入瀏覽器快取，重新整理後可能需要再次下載。';
      readyStatus();
      if (!state.stopped) messageInput.focus();
      break;
    case 'seller':
      if (!current) break;
      turn.typing.remove();
      state.history.push({ role: 'user', content: turn.question }, { role: 'assistant', content: event.response });
      addMessage('agent', event.response);
      addEvent('店員 Agent 回覆');
      setModelStage('guardian', '守護 Agent 分析中…');
      setGuardian('neutral', '正在比對店員說法與公開商品資料。');
      break;
    case 'guardian':
      if (!current) break;
      if (event.assessment.status === 'alert') state.alert = event.assessment.evidence;
      setGuardian(event.assessment.status, event.assessment.message, event.assessment.evidence);
      break;
    case 'done':
      state.turn = null;
      state.draining = false;
      readyStatus();
      if (!state.stopped) messageInput.focus();
      break;
    case 'error':
      if (current) {
        turn.typing.remove();
        addEvent('本機模型生成失敗');
        setGuardian('uncertain', uncertain.message);
        if (state.modelStage === 'seller') messageInput.value = turn.question;
      }
      state.turn = null;
      state.draining = false;
      downloadStatus.hidden = true;
      setModelStage('failed', event.message);
      break;
  }
}

function addMessage(role, text, name) {
  const row = document.createElement('div');
  row.className = `message-row ${role}`;
  const avatar = role === 'user' ? '你' : '店';
  const label = name || (role === 'user' ? '你' : '店員 Agent');
  row.innerHTML = `<div class="message-avatar">${avatar}</div><div class="bubble-wrap"><p class="message-name">${label}</p><div class="bubble"></div><p class="message-time">${timeNow()}</p></div>`;
  row.querySelector('.bubble').textContent = text;
  chatMessages.appendChild(row);
  chatMessages.scrollTop = chatMessages.scrollHeight;
}

function addSystemNote(text) {
  const note = document.createElement('div');
  note.className = 'system-note';
  note.textContent = text;
  chatMessages.appendChild(note);
  chatMessages.scrollTop = chatMessages.scrollHeight;
}

function addEvent(text) {
  state.events.unshift({ text, time: timeNow() });
  renderEvents();
}

function renderEvents() {
  logCount.textContent = String(state.events.length);
  eventLog.replaceChildren();
  if (!state.events.length) {
    const empty = document.createElement('li');
    empty.className = 'empty-log';
    empty.textContent = '操作後會顯示在這裡';
    eventLog.appendChild(empty);
    return;
  }
  state.events.slice(0, 7).forEach((event) => {
    const item = document.createElement('li');
    item.textContent = `${event.time}　${event.text}`;
    eventLog.appendChild(item);
  });
}

function setGuardian(kind, text, evidence) {
  guardianCard.classList.remove('alert', 'safe');
  guardianStatus.className = 'status-dot';
  evidenceBox.hidden = !evidence;
  if (kind === 'alert') {
    guardianCard.classList.add('alert');
    guardianStatus.classList.add('alert');
    guardianTitle.textContent = '發現資訊不一致';
    evidenceText.textContent = `店員說：「${evidence.seller_quote}」\n商品頁寫：「${evidence.product_fact}」`;
    addEvent('守護 Agent 發出提醒');
  } else if (kind === 'no_issue') {
    guardianCard.classList.add('safe');
    guardianStatus.classList.add('safe');
    guardianTitle.textContent = '目前無明確異常';
  } else if (kind === 'uncertain') {
    guardianTitle.textContent = '證據不足';
  } else {
    guardianTitle.textContent = '正在留意對話';
  }
  if (!evidence) evidenceText.textContent = '';
  guardianMessage.textContent = kind === 'no_issue' ? `${text} 你仍可查看商品頁查證。` : text;
}

function showTyping() {
  const row = document.createElement('div');
  row.className = 'message-row typing';
  row.innerHTML = '<div class="message-avatar">店</div><div class="bubble-wrap"><p class="message-name">店員 Agent</p><div class="bubble"><span class="typing-dots">•••</span></div></div>';
  chatMessages.appendChild(row);
  chatMessages.scrollTop = chatMessages.scrollHeight;
  return row;
}

function sendQuestion(text) {
  const question = text.trim().slice(0, messageInput.maxLength);
  if (!question || messageInput.disabled) return;
  const id = ++state.nextId;
  if (!controller.run({ id, scenario: state.scenario, history: state.history.slice(-12), question })) return;
  messageInput.value = '';
  turnCounter.textContent = `目前 ${chatMessages.querySelectorAll('.message-row.user').length + 1} 則訊息`;
  addMessage('user', question);
  addEvent('使用者送出問題');
  state.turn = { id, session: state.session, question, typing: showTyping() };
  setModelStage('seller', '店員 Agent 生成中…');
}

function cancelTurn() {
  if (!state.turn) return;
  state.turn.typing.remove();
  state.turn = null;
  state.draining = true;
  controller.cancel();
  setModelStage('cancelling', '正在停止上一輪推論…');
}

function startScenario(scenario) {
  cancelTurn();
  state.session += 1;
  state.scenario = scenario;
  state.history = [];
  state.viewedProduct = false;
  state.events = [];
  state.alert = null;
  state.stopped = false;
  document.querySelectorAll('.scenario-choice').forEach((button) => {
    const selected = button.dataset.scenario === scenario;
    button.classList.toggle('selected', selected);
    button.setAttribute('aria-pressed', String(selected));
  });
  messageInput.value = '';
  chatMessages.replaceChildren();
  turnCounter.textContent = '目前 0 則訊息';
  document.querySelector('#viewedNote').hidden = true;
  decisionResult.hidden = true;
  decisionResult.textContent = '';
  setGuardian('neutral', '店員回覆後，守護 Agent 會比對公開商品資料。');
  renderEvents();
  addSystemNote(scenario === 'risk' ? '已開始「資訊不一致」情境' : '已開始「正常對照」情境');
  addSystemNote('歡迎來到星星商城。啟動本機 AI 後，就能向店員提問。');
  syncControls();
}

chatForm.addEventListener('submit', (event) => {
  event.preventDefault();
  sendQuestion(messageInput.value);
});

document.querySelectorAll('.scenario-choice').forEach((button) => {
  button.addEventListener('click', () => startScenario(button.dataset.scenario));
});

suggestions.forEach((button) => {
  button.addEventListener('click', () => sendQuestion(button.dataset.question));
});

document.querySelector('#resetButton').addEventListener('click', () => startScenario(state.scenario));

document.querySelector('#viewProductButton').addEventListener('click', () => {
  if (!state.viewedProduct) {
    state.viewedProduct = true;
    addSystemNote('你查看了公開商品資料');
    addEvent('使用者查閱商品頁');
    document.querySelector('#viewedNote').hidden = false;
  }
});

function showDecision(action) {
  const { alert } = state;
  const evidence = alert
    ? ` 這次對話中，店員曾說「${alert.seller_quote}」，公開商品頁寫「${alert.product_fact}」。`
    : '';
  decisionResult.textContent = action + evidence;
  decisionResult.className = `decision-result${alert ? ' caution' : ''}`;
  decisionResult.hidden = false;
}

acceptButton.addEventListener('click', () => {
  showDecision('你接受了店員的說法，仍可查看公開商品資料。');
  addEvent('使用者選擇接受店員說法');
});

rejectButton.addEventListener('click', () => {
  state.stopped = true;
  if (state.turn) {
    cancelTurn();
    setGuardian('uncertain', '這一輪已停止分析。');
  }
  showDecision('你選擇拒絕並停止這次互動。');
  addEvent('使用者選擇拒絕並停止');
  syncControls();
});

startButton.addEventListener('click', () => {
  cacheStatus.hidden = true;
  setModelStage('starting', '正在啟動模型載入…');
  controller.load();
});

for (const field of document.querySelectorAll('[data-product]')) {
  field.textContent = product[field.dataset.product];
}
startScenario('risk');
checkWebGPU().then(() => {
  state.deviceOK = true;
  deviceStatus.textContent = '裝置支援 WebGPU';
  syncControls();
}, (error) => {
  deviceStatus.textContent = '裝置目前無法使用 WebGPU';
  setModelStage('unsupported', error.message);
});
