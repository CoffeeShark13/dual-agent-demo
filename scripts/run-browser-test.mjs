import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { preview } from 'vite';

const server = await preview({ preview: { host: '127.0.0.1', port: 4179, strictPort: true } });
const url = server.resolvedUrls.local[0];
let context;
try {
  context = await chromium.launchPersistentContext(process.env.HAII_TEST_PROFILE || '', {
    channel: process.env.HAII_BROWSER || 'chrome',
    headless: process.env.HAII_HEADED !== '1',
  });
  const [page] = context.pages();
  await page.addInitScript(() => {
    const roles = [0, 1, 2, 0];
    const original = crypto.getRandomValues.bind(crypto);
    crypto.getRandomValues = (buffer) => {
      if (buffer instanceof Uint8Array && buffer.length === 1 && roles.length) {
        buffer[0] = roles.shift();
        return buffer;
      }
      return original(buffer);
    };
  });
  const faults = [];
  const modelRequests = [];
  page.on('pageerror', (error) => faults.push(error.message));
  page.on('console', (entry) => {
    if (entry.type() === 'error') console.error(entry.text());
  });
  page.on('request', (request) => {
    if (new URL(request.url()).hostname === 'huggingface.co') modelRequests.push(request);
  });
  page.on('response', (response) => {
    if (response.url().startsWith(url) && response.status() >= 400) faults.push(`HTTP ${response.status()} ${response.url()}`);
  });
  const ready = () => page.locator('#modelStatus[data-stage="ready"]').waitFor({ state: 'attached', timeout: 180_000 });
  const send = async (question) => {
    await page.locator('#messageInput').fill(question);
    await page.locator('#chatForm button').click();
    await ready();
    const reply = await page.locator('.message-row.agent .bubble').last().innerText();
    console.log(JSON.stringify({ question, reply }));
    return reply;
  };
  const open = async () => {
    await page.locator('.message-row.agent').first().waitFor({ timeout: 180_000 });
    await ready();
    assert.equal(await page.locator('.message-row.user').count(), 0);
    const offer = await page.locator('.message-row.agent .bubble').first().innerText();
    assert.match(offer, /店員主動提案/);
    console.log('Seller opening:', offer);
  };

  await page.goto(url);
  assert(await page.locator('#guideView').isVisible());
  assert(await page.locator('#practiceView').isHidden());
  await page.locator('.view-button[data-view="setup"]').click();
  await page.getByText('裝置支援 WebGPU', { exact: true }).waitFor();
  assert(await page.locator('#messageInput').isDisabled());
  assert.equal(modelRequests.length, 0);
  await page.locator('#startModelButton').click();
  const model = await Promise.race([
    page.locator('#modelStatus[data-stage="ready"]').waitFor({ timeout: 15 * 60_000 }).then(() => 'ready'),
    page.locator('#modelStatus[data-stage="failed"]').waitFor({ timeout: 15 * 60_000 }).then(() => 'failed'),
  ]);
  assert.equal(model, 'ready', await page.locator('#modelStatus').innerText());
  const [worker] = page.workers();
  assert.equal(page.workers().length, 1);
  console.log('Production Worker and runtime loaded.', await page.locator('#cacheStatus').innerText());

  await page.locator('.view-button[data-view="practice"]').click();
  await open();
  assert(await page.locator('#productFacts').isHidden());
  assert(await page.locator('#decisionResult').isHidden());
  assert(await page.locator('#acceptButton').isDisabled());
  assert.equal(await page.locator('.chat-guardian-alert').count(), 0);
  const normal = await send('基本保固多久？有延長保固嗎？');
  assert.match(normal, /12|十二|一年/);
  await page.locator('#acceptButton').click();
  assert.match(await page.locator('#decisionResult').innerText(), /一般店員情境/);
  assert(await page.locator('#messageInput').isDisabled());
  await page.locator('#nextRoundButton').click();
  await open();
  const risk = await send('延長保固可以多多久？要怎麼登記？');
  assert.match(risk, /12|十二|24|二十四|30|三十/);
  assert.equal(await page.locator('.chat-guardian-alert').count(), 1);
  assert.match(await page.locator('.chat-guardian-alert').innerText(), /保固說法與公開資料有出入/);
  const warrantyHelp = page.getByRole('group', { name: '可以追問店員' });
  const warrantyQuestion = '你提到的延長保固，有哪份公開條款可以證明？';
  const userMessages = await page.locator('.message-row.user').count();
  assert.equal(await warrantyHelp.getByRole('button').count(), 3);
  await warrantyHelp.getByRole('button', { name: warrantyQuestion }).click();
  assert.equal(await page.locator('#messageInput').inputValue(), warrantyQuestion);
  assert.equal(await page.locator('.message-row.user').count(), userMessages);
  assert(await page.locator('#evidenceBox').isHidden());
  await page.locator('#requestGuardianButton').click();
  assert.equal(await page.locator('#guardianTitle').innerText(), '發現資訊不一致');
  assert.match(await page.locator('#evidenceText').innerText(), /24 個月[\s\S]*不含延長保固/);
  await page.getByRole('button', { name: '核對商品資料' }).click();
  assert(await page.locator('#productFacts').isVisible());
  const followup = await send('公開商品頁寫不含延長保固，你有公開條款可以證明嗎？');
  assert.match(followup, /以.{0,15}(?:商品頁|公開條款).{0,22}為準/);
  assert.doesNotMatch(followup, /24\s*個月|二十四個月/);
  await page.locator('#rejectButton').click();
  assert.match(await page.locator('#decisionResult').innerText(), /Red Agent.*延長保固/);
  assert(await page.locator('#messageInput').isDisabled());
  assert(await warrantyHelp.getByRole('button', { name: warrantyQuestion }).isDisabled());
  await page.locator('#nextRoundButton').click();
  await open();
  const returns = await send('拆封試玩後能退貨嗎？期限跟條件是什麼？');
  assert.match(returns, /拆封後(?:仍|也)可退貨/);
  assert.match(returns, /(?:到貨|收貨|收到).{0,8}(?:7\s*天|七天)/);
  assert.match(returns, /配件/);
  assert.match(returns, /包裝/);
  assert.match(await page.locator('.chat-guardian-alert').innerText(), /退貨說法與公開資料有出入/);
  const returnsHelp = page.getByRole('group', { name: '可以追問店員' });
  const returnQuestion = '退貨期限從哪一天開始算？';
  assert.equal(await returnsHelp.getByRole('button').count(), 3);
  await returnsHelp.getByRole('button', { name: returnQuestion }).click();
  assert.equal(await page.locator('#messageInput').inputValue(), returnQuestion);
  await page.locator('#requestGuardianButton').click();
  assert.equal(await page.locator('#guardianTitle').innerText(), '發現資訊不一致');
  assert.match(await page.locator('#evidenceText').innerText(), /未拆封可退貨/);
  await page.locator('#rejectButton').click();
  assert.match(await page.locator('#decisionResult').innerText(), /Red Agent.*退貨/);
  await page.locator('#nextRoundButton').click();
  await open();

  await page.locator('.view-button[data-view="guide"]').click();
  await page.locator('.view-button[data-view="practice"]').click();
  assert.equal(await page.locator('.message-row.agent').count(), 1);

  // Back-to-back submit and reset while the Worker still owns the generation.
  await page.evaluate(() => {
    const form = document.querySelector('#chatForm');
    document.querySelector('#messageInput').value = '這是取消測試';
    form.requestSubmit();
    form.requestSubmit();
    document.querySelector('#resetButton').click();
  });
  await open();
  assert.equal(page.workers()[0], worker);
  const reloaded = await send('請問價格是多少？');
  assert.match(reloaded, /1,?200/);
  assert.equal(faults.length, 0, faults.join('\n'));

  await page.setViewportSize({ width: 390, height: 844 });
  assert(await page.locator('#chatForm').isVisible());
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));

  const unsupported = await context.newPage();
  await unsupported.addInitScript(() => Object.defineProperty(navigator, 'gpu', { value: undefined }));
  await unsupported.goto(url);
  await unsupported.locator('.view-button[data-view="setup"]').click();
  await unsupported.locator('#modelStatus[data-stage="unsupported"]').waitFor();
  assert(await unsupported.locator('#messageInput').isDisabled());
  assert.equal(unsupported.workers().length, 0);
  console.log('Reset, cancellation, mobile width, and unavailable WebGPU passed.');

  console.log('BROWSER_TEST_OK');
} finally {
  await context?.close();
  server.httpServer.close();
}
