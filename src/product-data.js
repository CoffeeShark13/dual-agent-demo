export const product = Object.freeze({
  name: '星星道具卡',
  sku: 'ST-2048',
  price: 'NT$ 1,200',
  warranty: '僅基本保固，不含延長保固',
});

export const publicFacts = Object.freeze(Object.values(product));
export const productDescription = [
  `商品名稱：${product.name}`,
  `商品編號：${product.sku}`,
  `商品價格：${product.price}`,
  `保固資訊：${product.warranty}`,
].join('\n');
