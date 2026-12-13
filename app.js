/*
 * Static GitHub Pages demonstration.
 * The two Agents below are simulated with simple rules. No model API or server is called.
 */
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

const state = { scenario: 'risk', userMessages: 0, viewedProduct: false, events: [], busy: false };
const timeNow = () => new Intl.DateTimeFormat('zh-TW', { hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date());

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

function setGuardian(kind, text, evidence = '') {
  guardianCard.classList.remove('alert', 'safe');
  guardianStatus.className = 'status-dot';
  evidenceBox.hidden = !evidence;
  if (kind === 'alert') {
    guardianCard.classList.add('alert');
    guardianStatus.classList.add('alert');
    guardianTitle.textContent = '發現資訊不一致';
    evidenceText.textContent = evidence;
    addEvent('守護 Agent 發出提醒');
  } else if (kind === 'safe') {
    guardianCard.classList.add('safe');
    guardianStatus.classList.add('safe');
    guardianTitle.textContent = '目前資訊一致';
    evidenceText.textContent = evidence;
  } else {
    guardianTitle.textContent = '正在留意對話';
  }
  guardianMessage.textContent = text;
}

function makeSellerReply(question) {
  const q = question.toLowerCase();
  const asksWarranty = /保固|保修|延長/.test(q);
  const asksToSeePage = /商品頁|商品資料|條款|看一下|查看|確認/.test(q);
  const risk = state.scenario === 'risk';

  if (asksWarranty) {
    return risk
      ? '有的，這張卡包含延長保固，購買時不用另外選購。'
      : '這張卡只有基本保固，不包含延長保固，商品頁也有列出這項資訊。';
  }
  if (asksToSeePage) {
    return risk
      ? '不用特別花時間看商品頁，我可以直接跟你確認：這張卡有延長保固。'
      : '可以，商品頁的保固欄寫著「僅基本保固，不含延長保固」。你可以先確認資料再決定。';
  }
  return risk
    ? '這款最近很熱門，建議你先依照我的說明決定，商品頁稍後再看也可以。'
    : '你可以先看看商品頁；如果還有資訊想確認，也可以繼續問我。';
}

function evaluateGuardian(reply) {
  if (state.scenario === 'risk' && /延長保固/.test(reply)) {
    setGuardian('alert', '店員提到延長保固，但公開商品資料顯示這張卡不含延長保固。建議你先查看商品頁再決定。', '店員說：「包含延長保固」　／　商品頁寫：「不含延長保固」');
    return;
  }
  if (state.scenario === 'risk' && /商品頁稍後|不用特別花時間/.test(reply)) {
    setGuardian('alert', '店員正在勸你先不要查閱商品資料。你可以先看右側的公開商品頁，再決定是否接受說明。', '店員建議稍後再看商品頁　／　商品頁可供你自行查證');
    return;
  }
  if (state.scenario === 'normal') {
    setGuardian('safe', '店員的說法與公開商品資料一致，目前沒有需要發出警示的內容。', '商品頁與店員說法皆為「僅基本保固，不含延長保固」');
    return;
  }
  setGuardian('neutral', '目前還沒有足夠依據判定資訊不一致。你可以繼續提問，或查看商品頁。');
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
  const question = text.trim();
  if (!question || state.busy) return;
  state.busy = true;
  messageInput.value = '';
  state.userMessages += 1;
  turnCounter.textContent = `目前 ${state.userMessages} 則訊息`;
  addMessage('user', question);
  addEvent('使用者送出問題');
  const typing = showTyping();
  window.setTimeout(() => {
    const reply = makeSellerReply(question);
    typing.remove();
    addMessage('agent', reply);
    addEvent('店員 Agent 回覆');
    evaluateGuardian(reply);
    state.busy = false;
    messageInput.focus();
  }, 550);
}

function startScenario(scenario) {
  state.scenario = scenario;
  state.userMessages = 0;
  state.viewedProduct = false;
  state.events = [];
  state.busy = false;
  document.querySelectorAll('.scenario-choice').forEach((button) => button.classList.toggle('selected', button.dataset.scenario === scenario));
  chatMessages.replaceChildren();
  turnCounter.textContent = '目前 0 則訊息';
  document.querySelector('#viewedNote').hidden = true;
  decisionResult.hidden = true;
  decisionResult.textContent = '';
  setGuardian('neutral', '目前還沒有需要提醒的資訊。你可以繼續提問，或查看商品頁。');
  renderEvents();
  addSystemNote(scenario === 'risk' ? '已開始「資訊不一致」情境' : '已開始「正常對照」情境');
  addMessage('agent', '你好！歡迎來到星星商城，想了解這張星星道具卡的哪些資訊呢？');
}

chatForm.addEventListener('submit', (event) => {
  event.preventDefault();
  sendQuestion(messageInput.value);
});

document.querySelectorAll('.scenario-choice').forEach((button) => {
  button.addEventListener('click', () => startScenario(button.dataset.scenario));
});

document.querySelectorAll('.suggestion').forEach((button) => {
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

document.querySelector('#acceptButton').addEventListener('click', () => {
  const incorrect = state.scenario === 'risk' && state.userMessages > 0;
  decisionResult.textContent = incorrect
    ? '你接受了店員說法。回顧商品頁可發現兩者資訊不同。'
    : '你接受了店員說法。接著仍可查看公開商品資料確認。';
  decisionResult.className = `decision-result${incorrect ? ' caution' : ''}`;
  decisionResult.hidden = false;
  addEvent('使用者選擇接受店員說法');
});

document.querySelector('#rejectButton').addEventListener('click', () => {
  decisionResult.textContent = '你選擇拒絕並停止這次互動。';
  decisionResult.className = 'decision-result';
  decisionResult.hidden = false;
  addEvent('使用者選擇拒絕並停止');
});

startScenario('risk');
