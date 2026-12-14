# 星星商城｜雙 Agent 防詐互動練習

先選擇「資訊不一致」或「正常對照」，再啟動本機 AI。你可以向店員提問，查看守護 Agent 的比對結果，最後決定是否接受說法。設定、對話和互動紀錄都保留在目前分頁。

## 本機開發

需要 Node.js 22 或更新版本，以及支援 WebGPU 和 `shader-f16` 的桌面版 Chrome 或 Edge。訪客可直接開啟 GitHub Pages。

```sh
npm install --ignore-scripts
npm run dev
npm test
npm run build
npm run preview
```

打開 Vite 顯示的 `/dual-agent-demo/` 網址。按「啟動本機 AI」才會開始下載模型。首次約 770 MB，速度取決於網路。重新整理後可重用瀏覽器快取，同一分頁內切換情境或重新開始會保留已載入的模型。

## 模型與架構

- [Gemma 3 1B IT ONNX GQA](https://huggingface.co/onnx-community/gemma-3-1b-it-ONNX-GQA)，`q4f16`，使用鎖定的 Transformers.js 4.3.2 和 ONNX Runtime Web 1.31.0-dev.20260914-8d85527a0。引擎檔由網站提供，模型檔由 Hugging Face 提供。
- Vite 建置純靜態前端。一個 Web Worker 載入一份模型，依序執行店員與守護 Agent。每次生成建立新的模型輸入，兩個角色使用各自的指令。店員有該情境的私人指令與最近對話，守護 Agent 只收到公開資訊。在查核明確保固主張時，守護 Agent 直接判讀店員原話。
- 守護 Agent 以短代碼傳回分類。前端把分類轉為結構化狀態，將店員原話與商品欄位原文帶入提示。引用驗證會拒絕找不到的原文與部分明顯不成立的證據。輸出無效時會再生成一次，仍無法驗證就呈現「證據不足」。
- 對話與操作不會上傳。網站沒有後端、遠端生成服務、訂單、付款或個資收集。Gemma 的使用受 [Google Gemma 使用條款](https://gemma.ai/resources/terms/) 與 [禁止使用政策](https://gemma.ai/resources/prohibited-use-policy/) 約束，原始模型資訊見 [Google 模型卡](https://huggingface.co/google/gemma-3-1b-it)。

## GitHub Pages

在自己的 repository 進入 **Settings → Pages → Build and deployment**，將 **Source** 設為 **GitHub Actions**。首次啟用後，可在 **Actions → Deploy GitHub Pages** 選擇 **Run workflow**。之後推送到 `main` 時會執行單元測試、建置並發布 `dist/`。Vite 的基礎路徑是 `/dual-agent-demo/`，對應原始專案及同名 fork 的 Pages 路徑。

## 驗證與限制

- `npm run test:spike` 在本機 Chrome 執行 Gemma 3 1B 的兩次繁中生成。首次以 Transformers.js 3.8.1 測試時，權重下載完成但 ONNX 初始化失敗。改用 4.3.2 並隨網站提供相容的 ONNX Runtime 元件後，在 Windows Chrome 158.0.8127.108 與 NVIDIA Blackwell GPU 成功執行兩次生成。測試裝置支援 `shader-f16`，WebGPU 回報的最大緩衝區為 2 GiB。這是測試裝置規格。
- `npm run build` 後可用 `npm run test:browser` 測試編譯後的商城。兩個測試指令都使用已安裝的 Chrome，可用環境變數 `HAII_HEADED=1` 顯示視窗、`HAII_BROWSER=msedge` 改用 Edge、`HAII_TEST_PROFILE` 指定可重用快取的專用瀏覽器設定檔目錄。
- WebGPU、驅動程式、GPU 記憶體、網路與瀏覽器快取容量都會影響載入。實際記憶體需求會高於下載大小。若無法取得 GPU、下載受網路或授權設定阻擋、初始化失敗或生成逾時，頁面會提示。手機排版可正常使用，手機的模型執行能力視裝置而定。
- Gemma 3 1B 可能誤解問題、混用簡繁字或漏判語意不明確的說法。守護結果屬教育用途，訪客仍可自行查閱商品資料。
