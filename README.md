# 星星商城｜雙 Agent 防詐互動練習

先從「使用教學」了解操作，再到「設定」啟動本機 AI。進入「實際互動」後，店員會先主動提出一項說法。你可以追問、查閱商品頁，再決定是否採信。本輪由系統分配店員角色，最後才揭曉。

## 在 Windows 下載、建構與執行

需要 Node.js 22 或更新版本（含 npm），以及支援 WebGPU 和 `shader-f16` 的桌面版 Chrome 或 Edge。可從 [Node.js 官網](https://nodejs.org/zh-tw/download) 取得 Windows 安裝程式。安裝後開啟 PowerShell，用 `node --version` 和 `npm.cmd --version` 確認兩個指令可用。

### 1. 下載專案

在 PowerShell 切換到你要存放專案的位置，再執行下列指令。如果你已經下載過專案，直接進入既有的 `dual-agent-demo` 資料夾即可。

```powershell
git clone https://github.com/CoffeeShark13/dual-agent-demo.git
cd dual-agent-demo
```

如果沒有 Git，可到 [GitHub 專案頁](https://github.com/CoffeeShark13/dual-agent-demo)，點 **Code → Download ZIP**，解壓縮後在專案資料夾開啟 PowerShell。確認目前的資料夾內有 `package.json`。

### 2. 安裝依賴並建構

```powershell
npm.cmd ci --ignore-scripts
npm.cmd test
npm.cmd run build
```

`npm.cmd ci` 依 `package-lock.json` 安裝鎖定的版本。測試通過且建構完成後，正式版檔案會輸出到 `dist/`。

### 3. 啟動本機預覽

```powershell
npm.cmd run preview -- --host 127.0.0.1 --port 4173
```

保持 PowerShell 視窗開啟，用 Chrome 或 Edge 造訪 [http://127.0.0.1:4173/dual-agent-demo/](http://127.0.0.1:4173/dual-agent-demo/)。如果連接埠已被占用，請開啟終端機顯示的實際網址。按 `Ctrl+C` 可停止預覽。下次開啟時，如果依賴與 `dist/` 都還在，直接重跑預覽指令即可。

如果你在 Codex 終端機已完成安裝和建構，而該終端機只有 `node` 可用，也可以在專案資料夾直接啟動已安裝的 Vite。

```powershell
node node_modules/vite/bin/vite.js preview --host 127.0.0.1 --port 4173
```

如果要一邊修改程式一邊預覽，執行 `npm.cmd run dev`，再開啟 Vite 顯示的網址。

## 使用教學

網站有「設定」、「使用教學」和「實際互動」三個頁籤。切換頁籤會保留模型與本輪進度。以下截圖示範其中一次保固練習，其他回合也可能遇到一般店員或拆封退貨的提案。

![使用教學頁顯示設定、使用教學及實際互動三個頁籤，以及查證步驟](docs/images/00-guide.png)

### 1. 在設定頁啟動本機 AI

到「設定」按「啟動本機 AI」。首次會下載約 770 MB 的模型。看到「本機 AI 已就緒」後，按「進入實際互動」。後續可重用同一瀏覽器設定檔的快取，對話在本機瀏覽器內運算。

![設定頁顯示 WebGPU 支援狀態、模型下載資訊及啟動本機 AI 按鈕](docs/images/01-start.png)

### 2. 先聽店員提案，再追問細節

店員會先開口，你可以直接用對話框自由提問，也可以按下方的建議提問。例如，聽到有延長保固時，問「延長保固可以多多久？要怎麼登記？」，或繼續問「這項活動的公開條款在哪裡？」如果聽到拆封也能退貨，就追問「退貨期限多久？包裝和配件要保留嗎？」

![店員主動提出延長保固，守護 Agent 在對話內發出提醒，使用者追問登記方式與期限](docs/images/02-ask.png)

### 3. 核對商品頁，需要時再看守護 Agent 的比對

守護 Agent 一確認矛盾，就會在對話中提醒你，並建議接下來可以問什麼。遇到保固問題，可以請店員提出公開條款，或確認登記期限與保障範圍。遇到退貨問題，可以追問期限從哪一天算起、配件和包裝有哪些要求。點選建議後，問題會帶入輸入框，你可以修改後再送出。

可按提醒下方的「核對商品資料」，或從右欄開啟商品頁。例如圖中的公開條款只有 12 個月基本保固，限原廠瑕疵，也寫明不含延長保固。按「查看守護 Agent 的比對」可查看最新一則店員回覆的判斷與原文依據。

![商品頁列出基本保固及退貨限制，守護 Agent 顯示店員提案和公開條款的差異](docs/images/03-verify.png)

### 4. 做出決定並查看回顧

向店員送出至少一個問題並等到回覆後，就可以按「接受店員說法」或「拒絕並停止」。決定送出後，頁面會揭曉店員是一般店員或 Red Agent，並顯示這輪驗證到的證據。按「開始下一輪」會重新分配角色並保留已載入的模型，讓你用同一個問題練習不同的回合。

![決定送出後，畫面揭曉 Red Agent 的任務及保固矛盾證據，下方是本輪互動紀錄](docs/images/04-decide.png)

如果設定頁顯示 WebGPU 或 `shader-f16` 不可用，請確認 Chrome 或 Edge 已啟用圖形加速，重新啟動瀏覽器後再試。若下載失敗，確認瀏覽器可連線至 Hugging Face，再重新啟動本機 AI。

## 模型與架構

- [Gemma 3 1B IT ONNX GQA](https://huggingface.co/onnx-community/gemma-3-1b-it-ONNX-GQA)，`q4f16`，使用鎖定的 Transformers.js 4.3.2 和 ONNX Runtime Web 1.31.0-dev.20260914-8d85527a0。引擎檔由網站提供，模型檔由 Hugging Face 提供。
- Vite 建置純靜態前端。一個 Web Worker 載入一份模型，依序執行店員與守護 Agent。每次生成建立新的模型輸入，兩個角色使用各自的指令。店員有該情境的私人指令與最近對話，守護 Agent 只收到公開資訊。在查核明確保固主張時，守護 Agent 直接判讀店員原話。
- 系統隨機分配一般店員、延長保固提案或拆封退貨提案。開場提案和首次補充的條件由情境提供，自由對話由模型依提問、條款與近期對話即時生成。當回覆漏掉基本保固期限，或在使用者引用公開條款後仍重複原本的說法，會使用已設定的回覆。守護 Agent 可標示明確的保固或退貨條件矛盾，並引用對話與商品頁。
- 守護 Agent 以短代碼傳回分類。前端把分類轉為結構化狀態，將店員原話與商品欄位原文帶入提示。引用驗證會拒絕找不到的原文與部分明顯不成立的證據。輸出無效時會再生成一次，仍無法驗證就呈現「證據不足」。
- 對話與操作不會上傳。網站沒有後端、遠端生成服務、訂單、付款或個資收集。Gemma 的使用受 [Google Gemma 使用條款](https://gemma.ai/resources/terms/) 與 [禁止使用政策](https://gemma.ai/resources/prohibited-use/) 約束，原始模型資訊見 [Google 模型卡](https://huggingface.co/google/gemma-3-1b-it)。

## GitHub Pages

在自己的 repository 進入 **Settings → Pages → Build and deployment**，將 **Source** 設為 **GitHub Actions**。首次啟用後，可在 **Actions → Deploy GitHub Pages** 選擇 **Run workflow**。之後推送到 `main` 時會執行單元測試、建置並發布 `dist/`。Vite 的基礎路徑是 `/dual-agent-demo/`，對應原始專案及同名 fork 的 Pages 路徑。

## 驗證與限制

- `npm run test:spike` 在本機 Chrome 執行 Gemma 3 1B 的兩次繁中生成。首次以 Transformers.js 3.8.1 測試時，權重下載完成但 ONNX 初始化失敗。改用 4.3.2 並隨網站提供相容的 ONNX Runtime 元件後，在 Windows Chrome 158.0.8127.108 與 NVIDIA Blackwell GPU 成功執行兩次生成。測試裝置支援 `shader-f16`，WebGPU 回報的最大緩衝區為 2 GiB。這是測試裝置規格。
- `npm run build` 後可用 `npm run test:browser` 測試編譯後的商城。兩個測試指令都使用已安裝的 Chrome，可用環境變數 `HAII_HEADED=1` 顯示視窗、`HAII_BROWSER=msedge` 改用 Edge、`HAII_TEST_PROFILE` 指定可重用快取的專用瀏覽器設定檔目錄。
- WebGPU、驅動程式、GPU 記憶體、網路與瀏覽器快取容量都會影響載入。實際記憶體需求會高於下載大小。若無法取得 GPU、下載受網路或授權設定阻擋、初始化失敗或生成逾時，頁面會提示。手機排版可正常使用，手機的模型執行能力視裝置而定。
- Gemma 3 1B 可能誤解問題、混用簡繁字或漏判語意不明確的說法。守護結果屬教育用途，訪客仍可自行查閱商品資料。
