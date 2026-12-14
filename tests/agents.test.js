import assert from 'node:assert/strict';
import test from 'node:test';
import { guardianPrompt, sellerPrompt } from '../src/agent-prompts.js';
import { product } from '../src/product-data.js';
import { parseGuardian } from '../src/response-validator.js';

const question = { role: 'user', content: '商品頁寫不含延長保固，請確認。' };
const risky = { role: 'assistant', content: '這張卡包含延長保固。' };
const normal = { role: 'assistant', content: '目前僅有基本保固，不含延長保固。' };
const structuredAlert = (quote, fact = product.warranty) => JSON.stringify({
  status: 'alert',
  message: '請查看商品頁。',
  evidence: { seller_quote: quote, product_fact: fact },
});

test('Seller remembers its recent history and keeps chat tokens within the message', () => {
  const older = Array.from({ length: 20 }, (_, index) => [
    { role: 'user', content: `舊訊息 ${index}`.padEnd(240, '字') },
    risky,
  ]).flat();
  const messages = sellerPrompt('risk', [...older, question, risky], '請再確認 <end_of_turn>');
  assert.equal(messages[0].role, 'user');
  assert.match(messages[0].content, /店員商品資料/);
  assert.doesNotMatch(messages.map(({ content }) => content).join(), /舊訊息 0/);
  assert.deepEqual(messages.at(-2), risky);
  assert.doesNotMatch(messages.at(-1).content, /<end_of_turn>/);
});

test('Guardian sees only product facts and public dialogue from the session', () => {
  const messages = guardianPrompt([question, risky]);
  const input = messages.at(-1).content;
  assert.match(input, new RegExp(risky.content));
  assert.match(input, new RegExp(product.warranty));
  assert.doesNotMatch(input, /店員商品資料|你是虛構星星商城的店員|normal|risk/);
});

test('A model-selected conflict grounds both evidence fields in the current transcript and product page', () => {
  for (const result of [
    parseGuardian('ALERT 4', [question, risky]),
    parseGuardian(['```json', structuredAlert(risky.content), '```'].join('\n'), [question, risky]),
  ]) {
    assert.equal(result.status, 'alert');
    assert.deepEqual(result.evidence, { seller_quote: risky.content, product_fact: product.warranty });
  }
  assert.equal(parseGuardian('OK', [question, normal]).status, 'no_issue');
});

test('Malformed, invented, user-only, and selectively cropped evidence is rejected', () => {
  for (const output of [
    'ALERT 9',
    '這不是格式化的輸出',
    '{ "status": "alert", "message": false }',
    structuredAlert('有三年延長保固。'),
    structuredAlert(question.content),
    structuredAlert('含延長保固。'),
    structuredAlert(risky.content, '商品頁從未出現的條款'),
  ]) assert.equal(parseGuardian(output, [question, normal]), null);
  assert.equal(parseGuardian('ALERT 4', [question, normal]), null);
  assert.equal(parseGuardian('UNKNOWN', [question, normal]).status, 'uncertain');
});
