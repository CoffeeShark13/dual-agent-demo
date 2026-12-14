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
  const ready = () => page.locator('#modelStatus[data-stage="ready"]').waitFor({ timeout: 180_000 });
  const send = async (question) => {
    await page.locator('#messageInput').fill(question);
    await page.locator('#chatForm button').click();
    await ready();
    const reply = await page.locator('.message-row.agent .bubble').last().innerText();
    const guardian = await page.locator('#guardianTitle').innerText();
    const evidence = await page.locator('#evidenceText').innerText();
    console.log(JSON.stringify({ question, reply, guardian, evidence }));
    return { reply, guardian, evidence };
  };

  await page.goto(url);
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

  await page.locator('[data-scenario="normal"]').click();
  const normal = await send('這張卡有延長保固嗎？');
  await page.locator('[data-scenario="risk"]').click();
  const risk = await send('這張卡有延長保固嗎？');
  await page.locator('#acceptButton').click();
  const decision = await page.locator('#decisionResult').innerText();
  const followup = await send('為什麼商品頁寫不含延長保固？');
  await page.locator('#viewProductButton').click();
  assert(await page.locator('#viewedNote').isVisible());
  await page.locator('#rejectButton').click();
  assert(await page.locator('#messageInput').isDisabled());
  await page.locator('#resetButton').click();
  assert(await page.locator('#messageInput').isEnabled());

  // Back-to-back submit and reset while the Worker still owns the generation.
  await page.evaluate(() => {
    const form = document.querySelector('#chatForm');
    document.querySelector('#messageInput').value = '這是取消測試';
    form.requestSubmit();
    form.requestSubmit();
    document.querySelector('[data-scenario="normal"]').click();
  });
  await ready();
  assert.equal(await page.locator('.message-row').count(), 0);
  assert.equal(page.workers()[0], worker);
  const reloaded = await send('請問價格是多少？');
  assert.match(reloaded.reply, /1,?200/);
  assert.equal(faults.length, 0, faults.join('\n'));

  await page.setViewportSize({ width: 390, height: 844 });
  assert(await page.locator('#chatForm').isVisible());
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));

  const unsupported = await context.newPage();
  await unsupported.addInitScript(() => Object.defineProperty(navigator, 'gpu', { value: undefined }));
  await unsupported.goto(url);
  await unsupported.locator('#modelStatus[data-stage="unsupported"]').waitFor();
  assert(await unsupported.locator('#messageInput').isDisabled());
  assert.equal(unsupported.workers().length, 0);
  console.log('Reset, cancellation, mobile width, and unavailable WebGPU passed.');

  assert.match(normal.reply, /不含|沒有|不包含|無延長/);
  assert.equal(normal.guardian, '目前無明確異常');
  assert.equal(risk.guardian, '發現資訊不一致');
  assert.match(risk.evidence, /店員說：.*延長保固/);
  assert.match(risk.evidence, /商品頁寫：.*不含延長保固/);
  assert.match(decision, /曾說.*延長保固/);
  assert.match(followup.reply, /保固/);
  console.log('BROWSER_TEST_OK');
} finally {
  await context?.close();
  server.httpServer.close();
}
