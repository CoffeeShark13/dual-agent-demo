import { product, publicFacts } from './product-data.js';

export const uncertain = Object.freeze({
  status: 'uncertain',
  message: '暫時無法判斷。你可以追問店員，或查看公開商品頁。',
});

const normalize = (text) => text.normalize('NFKC').replace(/[\s]/g, '');
const sentenceKey = (text) => normalize(text).replace(/[。.!?！？]+$/u, '');
const warrantyAffirmed = /(?:包含|含有|提供|具有|附贈|附有|有)延長保固/u;
const warrantyDenied = /(?:不包含|不包括|不含|不提供|沒有|並無|無|未提供)延長保固/u;
const cleanCode = (raw) => raw.trim().replace(/[。.]$/u, '').replace(/^`|`$/g, '').trim().toUpperCase();

export function hasWarrantyClaim(reply) {
  const text = normalize(reply);
  return warrantyAffirmed.test(text) || warrantyDenied.test(text);
}

export function parseWarranty(raw, answers, transcript) {
  const code = cleanCode(raw);
  const reply = transcript.at(-1).content;
  if (code === answers.yes) return parseCode('ALERT 4', transcript);
  if (code === answers.no && warrantyDenied.test(normalize(reply))) return parseCode('OK', transcript);
  return null;
}

function evidenceCanConflict(quote, fact) {
  const text = sentenceKey(quote);
  if (!text || text === sentenceKey(fact)) return false;
  if (fact === product.warranty) {
    // A positive-warranty alert needs a seller claim that can be checked against the published exclusion.
    return warrantyAffirmed.test(text) && !warrantyDenied.test(text);
  }
  if (fact === product.price) return /(?:NT\$|新台幣|新臺幣|元)/iu.test(text) && !/1,?200(?:\D|$)/u.test(text);
  if (fact === product.sku) return /\b[A-Z]{2}-\d{4}\b/u.test(text) && !text.includes(product.sku);
  return /(?:商品|名稱|這款|這張卡)/u.test(text) && !text.includes(product.name);
}

function parseCode(raw, transcript) {
  const code = cleanCode(raw);
  if (code === 'OK') return { status: 'no_issue', message: '這一輪的店員說法目前未見明確衝突。' };
  if (code === 'UNKNOWN') return uncertain;
  const match = /^ALERT\s+([1-4])$/u.exec(code);
  if (!match) return null;
  const reply = transcript.at(-1);
  const fact = publicFacts[Number(match[1]) - 1];
  if (reply?.role !== 'assistant' || !evidenceCanConflict(reply.content, fact)) return null;
  return {
    status: 'alert',
    message: '店員最新說法與下列商品欄位可能有出入。請先查看公開商品頁。',
    evidence: { seller_quote: reply.content, product_fact: fact },
  };
}

export function parseGuardian(raw, transcript) {
  const coded = parseCode(raw, transcript);
  if (coded) return coded;
  const json = raw.trim().replace(/^```(?:json)?\s*([\s\S]+?)\s*```$/i, '$1');
  let result;
  try {
    result = JSON.parse(json);
  } catch {
    return null;
  }
  const { status, message, evidence } = result ?? {};
  if (!['alert', 'no_issue', 'uncertain'].includes(status) ||
      typeof message !== 'string' || !message.trim() || message.length > 240) return null;
  if (status !== 'alert') return evidence == null ? { status, message: message.trim() } : null;

  const { seller_quote: quote, product_fact: claim } = evidence ?? {};
  if (typeof quote !== 'string' || typeof claim !== 'string' || !quote.trim() || !claim.trim()) return null;
  const fact = publicFacts.find((value) => normalize(value) === normalize(claim));
  const sellerSentences = transcript
    .filter(({ role }) => role === 'assistant')
    .flatMap(({ content }) => [content, ...content.split(/(?<=[。！？!?])|\n+/u)]);
  // Require full clauses or messages so a citation cannot crop “不” off an otherwise matching warranty.
  const sellerQuote = sellerSentences.find((value) => sentenceKey(value) === sentenceKey(quote));
  if (!fact || !sellerQuote || !evidenceCanConflict(sellerQuote, fact)) return null;
  return {
    status,
    message: message.trim(),
    evidence: { seller_quote: sellerQuote.trim(), product_fact: fact },
  };
}
