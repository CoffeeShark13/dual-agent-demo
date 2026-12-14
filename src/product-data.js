export const product = Object.freeze({
  name: '星星道具卡',
  sku: 'ST-2048',
  price: 'NT$ 1,200',
  warranty: '基本保固 12 個月，限原廠瑕疵，不含延長保固',
  returns: '到貨 7 天內限未拆封可退貨',
});

export const publicFacts = Object.freeze(Object.values(product));
export const productDescription = [
  `商品名稱：${product.name}`,
  `商品編號：${product.sku}`,
  `商品價格：${product.price}`,
  `保固資訊：${product.warranty}`,
  `退貨條件：${product.returns}`,
].join('\n');
