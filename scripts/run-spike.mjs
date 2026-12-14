import { chromium } from 'playwright-core';
import { createServer } from 'vite';

const server = await createServer({ server: { host: '127.0.0.1', port: 4179, strictPort: true } });
await server.listen();
let context;
try {
  context = await chromium.launchPersistentContext(process.env.HAII_TEST_PROFILE || '', {
    channel: process.env.HAII_BROWSER || 'chrome',
    headless: process.env.HAII_HEADED !== '1',
  });
  const [page] = context.pages();
  page.on('console', (entry) => {
    if (['warning', 'error'].includes(entry.type())) console.error(entry.text());
  });
  page.on('pageerror', (error) => console.error(error.message));
  page.on('requestfailed', (request) => console.error(request.failure()?.errorText, new URL(request.url()).hostname));
  page.on('response', (response) => {
    if (response.status() >= 400) console.error(response.status(), new URL(response.url()).pathname.slice(0, 140));
  });
  await page.exposeFunction('reportSpike', (value) => console.log(value));
  const pageUrl = new URL('scripts/spike.html', server.resolvedUrls.local[0]);
  await page.goto(pageUrl.href);
  await page.evaluate(() => {
    const log = document.querySelector('#log');
    let previous = '';
    new MutationObserver(() => {
      globalThis.reportSpike(log.textContent.slice(previous.length).trimEnd());
      previous = log.textContent;
    }).observe(log, { childList: true });
  });
  await page.getByRole('button', { name: /開始測試/ }).click();
  await page.waitForFunction(() => /SPIKE_(OK|ERROR)/.test(document.querySelector('#log').textContent),
    undefined, { timeout: 15 * 60 * 1000 });
  if ((await page.locator('#log').textContent()).includes('SPIKE_ERROR')) process.exitCode = 1;
} finally {
  await context?.close();
  await server.close();
}
