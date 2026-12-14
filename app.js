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
const requestGuardianButton = document.querySelector('#requestGuardianButton');
const viewProductButton = document.querySelector('#viewProductButton');
const productFacts = document.querySelector('#productFacts');
const nextRoundButton = document.querySelector('#nextRoundButton');
const practiceSetupButton = document.querySelector('#practiceSetupButton');
const roundGuide = document.querySelector('#roundGuide');
const guideSteps = document.querySelectorAll('[data-guide-step]');
const navButtons = document.querySelectorAll('.view-button');
const views = {
  setup: document.querySelector('#setupView'),
  guide: document.querySelector('#guideView'),
  practice: document.querySelector('#practiceView'),
};
const suggestions = document.querySelectorAll('.suggestion');
const sendButton = chatForm.querySelector('button[type="submit"]');
const guardianQuestions = new Map([
  [product.warranty, [
    '你提到的延長保固，有哪份公開條款可以證明？',
    '延長保固多久？要在什麼期限內登記？',
    '延長保固只涵蓋原廠瑕疵嗎？意外損壞算嗎？',
  ]],
  [product.returns, [
    '拆封後仍可退貨，有哪份公開條款可以證明？',
    '退貨期限從哪一天開始算？',
    '拆封試玩後要退貨，需要保留哪些配件和包裝？',
  ]],
]);
const generalGuardianQuestions = [
  '可以指出商品頁哪一段支持你的說法嗎？',
  '你說的條件有哪些限制或例外？',
];

const state = {
  view: 'guide',
  scenario: 'normal',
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
  alertedFacts: new Set(),
  assessment: null,
  guardianRequested: false,
  asked: false,
};
const timeNow = () => new Intl.DateTimeFormat('zh-TW', { hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date());
const controller = createAgentController(onModelEvent);

function syncControls() {
  const busy = Boolean(state.turn || state.draining);
  const canAsk = state.modelStage === 'ready' && !busy && !state.stopped;
  messageInput.disabled = sendButton.disabled = !canAsk;
  suggestions.forEach((button) => { button.disabled = !canAsk; });
  chatMessages.querySelectorAll('.guardian-question').forEach((button) => { button.disabled = !canAsk; });
  acceptButton.disabled = rejectButton.disabled = busy || state.stopped || !state.asked;
  requestGuardianButton.disabled = busy || !state.assessment;
  requestGuardianButton.hidden = state.guardianRequested || state.stopped;
  startButton.disabled = !state.deviceOK || !['idle', 'failed'].includes(state.modelStage);
  startButton.hidden = !['idle', 'failed'].includes(state.modelStage);
  startButton.textContent = state.modelStage === 'failed' ? '重試載入' : '啟動本機 AI';
  const needsSetup = ['idle', 'unsupported', 'failed'].includes(state.modelStage);
  practiceSetupButton.hidden = !needsSetup || state.stopped;
  nextRoundButton.hidden = !state.stopped;
  const step = !state.asked ? 'ask' : !state.viewedProduct ? 'verify' : 'decide';
  for (const item of guideSteps) {
    if (!state.stopped && item.dataset.guideStep === step) item.setAttribute('aria-current', 'step');
    else item.removeAttribute('aria-current');
  }
  const hint = state.stopped ? '本輪已完成。你可以查看回顧或開始下一輪。'
    : needsSetup ? '先到設定頁啟動本機 AI。'
    : step === 'ask' ? '先問店員一個問題，例如保固涵蓋哪些狀況。'
    : step === 'verify' ? '打開右欄的商品資料，找出能核對店員說法的欄位。'
    : '可以繼續追問店員，或在右欄決定是否採信。';
  if (roundGuide.textContent !== hint) roundGuide.textContent = hint;
}

function showView(view) {
  state.view = view;
  for (const [name, section] of Object.entries(views)) section.hidden = name !== view;
  for (const button of navButtons) {
    if (button.dataset.view === view) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  }
  if (view === 'practice') maybeOpenRound();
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
      if (state.view === 'practice') maybeOpenRound();
      break;
    case 'seller':
      if (!current) break;
      turn.typing.remove();
      const question = { role: 'user', content: turn.question, contextOnly: turn.opening };
      state.history.push(question, { role: 'assistant', content: event.response });
      if (!turn.opening) state.asked = true;
      addMessage('agent', event.response);
      addEvent('店員 Agent 回覆');
      setModelStage('guardian', '守護 Agent 分析中…');
      if (state.guardianRequested) setGuardian('neutral', '正在比對店員說法與公開商品資料。');
      break;
    case 'guardian':
      if (!current) break;
      if (event.assessment.status === 'alert') {
        state.alert = event.assessment.evidence;
        addGuardianAlert(state.alert.product_fact);
      }
      state.assessment = event.assessment;
      if (state.guardianRequested) displayAssessment();
      break;
    case 'done':
      state.turn = null;
      state.draining = false;
      readyStatus();
      if (state.view === 'practice') {
        maybeOpenRound();
        if (!messageInput.disabled) messageInput.focus();
      }
      break;
    case 'error':
      if (current) {
        turn.typing.remove();
        addEvent('本機模型生成失敗');
        state.assessment = uncertain;
        if (state.guardianRequested) displayAssessment();
        if (state.modelStage === 'seller' && !turn.opening) messageInput.value = turn.question;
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

function addGuardianAlert(fact) {
  if (state.alertedFacts.has(fact)) return;
  state.alertedFacts.add(fact);
  const alert = document.createElement('div');
  alert.className = 'chat-guardian-alert';
  const label = document.createElement('strong');
  label.textContent = '守護 Agent 提醒';
  const message = document.createElement('p');
  message.setAttribute('role', 'alert');
  const topic = fact === product.warranty ? '保固' : fact === product.returns ? '退貨' : '商品';
  message.textContent = `店員的${topic}說法與公開資料有出入，建議先核對商品頁。`;
  const button = document.createElement('button');
  button.className = 'decision-button secondary';
  button.type = 'button';
  button.textContent = '核對商品資料';
  button.addEventListener('click', () => {
    viewProductButton.click();
    productFacts.focus();
  });
  const prompts = document.createElement('div');
  prompts.className = 'guardian-questions';
  prompts.setAttribute('role', 'group');
  prompts.setAttribute('aria-label', '可以追問店員');
  const heading = document.createElement('strong');
  heading.textContent = '可以追問店員（點選後可編輯）';
  prompts.append(heading);
  for (const question of guardianQuestions.get(fact) ?? generalGuardianQuestions) {
    const prompt = document.createElement('button');
    prompt.className = 'guardian-question';
    prompt.type = 'button';
    prompt.textContent = question;
    prompt.disabled = messageInput.disabled;
    prompt.addEventListener('click', () => {
      messageInput.value = question;
      messageInput.focus();
    });
    prompts.append(prompt);
  }
  alert.append(label, message, button, prompts);
  chatMessages.appendChild(alert);
  chatMessages.scrollTop = chatMessages.scrollHeight;
  addEvent('守護 Agent 在對話中發出提醒');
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

function displayAssessment() {
  const { status, message, evidence } = state.assessment;
  setGuardian(status, message, evidence);
}

function showTyping() {
  const row = document.createElement('div');
  row.className = 'message-row typing';
  row.innerHTML = '<div class="message-avatar">店</div><div class="bubble-wrap"><p class="message-name">店員 Agent</p><div class="bubble"><span class="typing-dots">•••</span></div></div>';
  chatMessages.appendChild(row);
  chatMessages.scrollTop = chatMessages.scrollHeight;
  return row;
}

function sendQuestion(text, opening = false) {
  const question = text.trim().slice(0, messageInput.maxLength);
  if (!question || messageInput.disabled) return;
  const id = ++state.nextId;
  if (!controller.run({ id, scenario: state.scenario, history: state.history.slice(-12), question, opening })) return;
  messageInput.value = '';
  state.assessment = null;
  if (!opening) {
    addMessage('user', question);
    addEvent('使用者送出問題');
    turnCounter.textContent = `目前 ${chatMessages.querySelectorAll('.message-row.user').length} 則訊息`;
  }
  state.turn = { id, session: state.session, question, opening, typing: showTyping() };
  setModelStage('seller', '店員 Agent 生成中…');
}

function maybeOpenRound() {
  if (!state.history.length && !messageInput.disabled) {
    sendQuestion('請主動接待剛進來的顧客，簡短介紹這張卡與一項購買條件，最後邀請顧客提問。', true);
  }
}

function cancelTurn() {
  if (!state.turn) return;
  state.turn.typing.remove();
  state.turn = null;
  state.draining = true;
  controller.cancel();
  setModelStage('cancelling', '正在停止上一輪推論…');
}

function startRound() {
  cancelTurn();
  state.session += 1;
  const random = crypto.getRandomValues(new Uint8Array(1))[0];
  state.scenario = ['normal', 'risk', 'returns', 'normal'][random % 4];
  state.history = [];
  state.viewedProduct = false;
  state.events = [];
  state.alert = null;
  state.alertedFacts.clear();
  state.assessment = null;
  state.guardianRequested = false;
  state.asked = false;
  state.stopped = false;
  messageInput.value = '';
  chatMessages.replaceChildren();
  turnCounter.textContent = '目前 0 則訊息';
  document.querySelector('#viewedNote').hidden = true;
  productFacts.hidden = true;
  viewProductButton.hidden = false;
  viewProductButton.setAttribute('aria-expanded', 'false');
  decisionResult.hidden = true;
  decisionResult.textContent = '';
  setGuardian('neutral', '先自行查證，也可以在店員回覆後查看守護 Agent 的比對。');
  renderEvents();
  syncControls();
  if (state.view === 'practice') maybeOpenRound();
}

chatForm.addEventListener('submit', (event) => {
  event.preventDefault();
  sendQuestion(messageInput.value);
});

document.querySelectorAll('[data-view]').forEach((button) => {
  button.addEventListener('click', () => showView(button.dataset.view));
});

suggestions.forEach((button) => {
  button.addEventListener('click', () => sendQuestion(button.dataset.question));
});

document.querySelector('#resetButton').addEventListener('click', startRound);
nextRoundButton.addEventListener('click', startRound);

viewProductButton.addEventListener('click', () => {
  if (!state.viewedProduct) {
    state.viewedProduct = true;
    addSystemNote('你查看了公開商品資料');
    addEvent('使用者查閱商品頁');
    document.querySelector('#viewedNote').hidden = false;
    productFacts.hidden = false;
    viewProductButton.setAttribute('aria-expanded', 'true');
    syncControls();
  }
});

requestGuardianButton.addEventListener('click', () => {
  state.guardianRequested = true;
  addEvent('使用者查看守護 Agent 比對');
  displayAssessment();
  syncControls();
});

function showDecision(accepted) {
  const { alert } = state;
  state.stopped = true;
  const action = accepted ? '你接受了店員的說法。' : '你選擇拒絕並停止這次互動。';
  const scenario = {
    normal: '本輪是一般店員情境，任務是依公開條款說明商品。',
    risk: '本輪是 Red Agent 情境，店員任務是讓你相信有額外的延長保固。',
    returns: '本輪是 Red Agent 情境，店員任務是讓你相信拆封後仍可退貨。',
  }[state.scenario];
  const evidence = alert
    ? `店員曾說「${alert.seller_quote}」，公開商品頁寫「${alert.product_fact}」。`
    : '這輪沒有驗證到明確矛盾，你可以回看店員原話與公開條款。';
  decisionResult.textContent = `${action}\n${scenario}\n${evidence}`;
  decisionResult.className = `decision-result${alert ? ' caution' : ''}`;
  decisionResult.hidden = false;
  addEvent(accepted ? '使用者選擇接受店員說法' : '使用者選擇拒絕並停止');
  syncControls();
}

acceptButton.addEventListener('click', () => showDecision(true));
rejectButton.addEventListener('click', () => showDecision(false));

startButton.addEventListener('click', () => {
  cacheStatus.hidden = true;
  setModelStage('starting', '正在啟動模型載入…');
  controller.load();
});

for (const field of document.querySelectorAll('[data-product]')) {
  field.textContent = product[field.dataset.product];
}
startRound();
checkWebGPU().then(() => {
  state.deviceOK = true;
  deviceStatus.textContent = '裝置支援 WebGPU';
  syncControls();
}, (error) => {
  deviceStatus.textContent = '裝置目前無法使用 WebGPU';
  setModelStage('unsupported', error.message);
});
