export async function checkWebGPU() {
  if (!navigator.gpu) throw new Error('此瀏覽器未提供 WebGPU。請使用支援 WebGPU 的桌面版 Chrome 或 Edge。');
  const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
  if (!adapter) throw new Error('找不到可用的 WebGPU 裝置。請檢查瀏覽器的圖形加速，再重新整理。');
  if (!adapter.features.has('shader-f16')) {
    throw new Error('目前 GPU 缺少此模型所需的 shader-f16。請更新瀏覽器與顯示驅動程式，或換一台裝置。');
  }
  return adapter;
}
