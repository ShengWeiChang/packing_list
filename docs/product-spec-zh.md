# Packing List App - Product Specification

## 1. Project Overview 專案概述

### Product Description 產品描述

一個幫助用戶管理旅行準備物品的網頁應用程式，支援分類管理、進度追蹤和響應式設計的打包體驗。

## 2. Definitions 定義

清單 (Checklist)、分類 (Category) 與物品 (Item) 是應用的三個主要資料實體。下列為簡短定義、常用欄位與範例：

- 清單 Checklist
  - 說明：一個旅行打包清單容器，包含旅程資訊與所屬的分類與物品。
  - 屬性：
    - id: string (唯一識別碼)
    - name: string (清單名稱)
    - startDate: string (開始日期，ISO 格式)
    - endDate: string (結束日期，ISO 格式)
    - order: number (顯示/排序優先順序，預設 0)
  - 範例：{ id: "c1", name: "Tokyo Trip", startDate: "2025-12-01", endDate: "2025-12-07", order: 0 }

- 分類 Category
  - 說明：物品的分組或標籤，用於在清單內組織物品（如衣物、盥洗用品）。
  - 屬性：
    - id: string (唯一識別碼)
    - name: string (分類名稱)
    - checklistId: string (所屬清單 ID)
    - order: number (顯示/排序優先順序，預設 0)
  - 範例：{ id: "cat-travel-clothes", name: "衣物", checklistId: "c1", order: 0 }

- 物品 Item
  - 說明：清單中的單一物品條目，包含數量與打包狀態，並可被拖曳排序或移動到不同分類。
  - 屬性：
    - id: string (唯一識別碼)
    - name: string (物品名稱)
    - quantity: number (數量)
    - categoryId: string (所屬分類 ID)
    - isPacked: boolean (是否已打包)
    - checklistId: string (所屬清單 ID)
    - order: number (顯示/排序優先順序，預設 0)
  - 範例：{ id: "item-01", name: "T-shirt", quantity: 3, categoryId: "cat-travel-clothes", isPacked: false, checklistId: "c1", order: 10 }

## 3. Technology Stack 技術架構

### Frontend 前端

- Framework: Vue.js 3 (Composition API)
- Build Tool: Vite 8.3.5
- CSS Framework: Tailwind CSS 3.4.17
- 國際化：Vue I18n 11.4.22
- 拖曳：vuedraggable 4.1.0，搭配本地 SortableJS 1.14.0 觸控結束修補
- 圖示系統：透過本地 `AppIcon` adapter 使用 `@lucide/vue`；語意名稱、尺寸 slot 與無障礙模式仍由專案管理
- 帳戶 UI：Reka UI 2.12.0 Dialog primitives，搭配從 shadcn-vue login／dialog 模式調整而來的專案自有 Vue source；採用範圍僅限開發用帳戶流程。
- Additional Tools: PostCSS, Autoprefixer

### Data Storage 資料存儲

- MVP: Browser localStorage
- 開發預覽：使用 Firebase Web SDK 12.19.0、Firebase Authentication 及選用的 Firestore Emulator 預覽。

### Deployment 部署

- Platform: Vercel（推薦用於 Vite 專案）
- Configuration: `vercel.json` 設定 SPA 路由與快取
- Build Command: `npm run build`
- Output Directory: `dist/`
- Auto-deployment: Git push 至 main 分支時自動觸發部署

### Build & Development Tools 建置與開發工具

- Dev Server: Vite dev server with HMR
- CSS Processing: PostCSS with Tailwind CSS
- Module Bundling: Vite with ES modules
- 型別檢查：TypeScript 6.0.3 / vue-tsc 3.3.13、typescript-eslint 8.72.1、@vue/tsconfig 0.9.1；共用 feature／CI gate 在 runtime tests 前執行 `npm run typecheck`。
- 型別邊界：全部應用模組與 Vue SFC scripts／templates 使用 strict TypeScript，`allowJs: false`；永久 compiler-root guard 防止新增 JS 或 source 漏檢，無過渡 allowance。元件的 action、baseline、event tuple 與 drag slot 均受檢查。Runtime tests 與 Node 工具保留 JS；localStorage runtime validation 仍為必要。
- 宣告相容性：vue-i18n 11.4.22 / Vue 3.5.44 的 TS2724 不相容，以及 Firebase Firestore 宣告引用未提供的 `Temporal` namespace（TS2503），仍需保留 `skipLibCheck: true`；應用／模板程式與 API 使用仍受檢查。限制與重新評估規則見 Code Quality Guide。

## 4. Implemented Features 實做功能

### Core Functionality 核心功能

#### Account Sign-In 帳戶登入（開發預覽）

- 開放方式：Sidebar 帳戶入口與 `AccountDialog.vue` 必須同時處於 Vite 開發模式且設定 `VITE_FIREBASE_ENABLED=true`。Production build 保留既有訪客體驗，即使設定該變數也不開放。
- 範圍：開發模式的帳戶畫面顯示已確認的身分及登出操作。設定 `VITE_FIREBASE_ACCOUNT_PREVIEW=true` 並啟用 demo emulators 後，登入使用者可建立、選取及重新命名空白帳戶清單。關閉清單預覽時，登入後仍使用訪客本機資料來源。
- 登入：Google 開啟 popup；Email link 寄出登入連結。只有 SDK 確認寄送後，才透過專用 localStorage 項目在該瀏覽器／origin 記住收件 Email。有效 callback 有此快取 Email 且未登入不同帳戶時，不開啟 dialog 即自動完成登入；另一瀏覽器、快取缺漏／儲存被封鎖，或自動嘗試失敗時，使用既有手動收件 Email 表單。寄出連結不代表已登入成功。
- Callback 情境與同意：在另一瀏覽器／使用者設定檔開啟連結時，即使該瀏覽器已有登入帳戶，仍可能需要輸入收件 Email。顯示目前帳戶，並在不同收件地址取代其工作階段前要求明確確認；自動完成不得靜默切換帳戶。取消連結登入會移除其 callback 參數，保留既有工作階段與訪客資料。
- 已登入 callback 選擇：callback 無法安全自動完成且已有登入帳戶時，先顯示目前身分，以及繼續使用目前帳戶和使用此連結登入，不顯示 Email 欄位或重新寄送操作。繼續使用會移除 callback 並返回主畫面，不改變登入與訪客資料；使用連結才展開並聚焦收件 Email 表單，不同帳戶仍須確認同意。相符快取 Email 的自動完成與未登入後備流程不變。
- Callback 驗證：安全拒絕格式錯誤或不完整的 action URL，不使帳戶初始化崩潰。本機解析與確認不會驗證所有權、過期、重複使用或帳戶連結；這些檢查仍由原生 Firebase SDK 負責。過時要求完成與被取代的 auth observer 不得發布舊的工作階段或回饋狀態。
- Callback referrer 隱私：提早設定的 `no-referrer` meta policy 與 Vercel 設定中的 `Referrer-Policy: no-referrer` 回應 header，防止後續要求將 callback URL 參數作為 referrer 傳送。Header 設定需經部署才會生效；本機驗證不能證明線上 Vercel policy。
- 側欄狀態：帳戶 footer 依 Firebase auth-state observer 顯示狀態：尚未確認時顯示恢復中，確認登出後顯示登入，確認登入後顯示身分與大頭貼，不加勾選徽章或重複的已登入文字，無法確認時顯示不可用。不得把不可用結果靜默顯示為已登出。
- 大頭貼：Sidebar 帳戶 footer 與登入後帳戶檢視共用 `AccountAvatar.vue`。優先使用 Firebase `User.photoURL`，缺漏時回退至 Google provider 的個人資料圖片 URL，不新增 API scopes、個人資料擷取整合或依賴。只以裝飾性空 alt、`no-referrer` 及固定尺寸 frame 渲染 HTTPS 圖片；缺漏、無效或載入失敗時使用既有帳戶圖示，來源變更時重設失敗後備。既有 auth observer 將 photo URL 經 App 傳至 Sidebar，恢復中、已登出或不可用時清除；名稱／Email 文字及 footer 幾何不變。
- 寄信回饋：寄送操作明確從可寄送變為寄送中，只有 SDK 成功完成後才顯示已寄出。已寄出的主要操作停用，另外提供明確的重新寄送連結及更改電子郵件操作。更改地址會讓表單回到可寄送並聚焦地址，但不使已接受的待登入 Email 快取失效。重新寄送失敗時保留先前接受的收件者／已寄出狀態，允許重試，且不宣稱新的要求已成功。寄出連結仍不代表已登入。
- 登入後返回：從此檢視主動發起的 Google 登入或手動完成的 Email link 登入成功時，關閉帳戶 dialog 並回到主畫面。恢復工作階段或收到其他分頁的 auth-state 變更時，不自動開啟 dialog，也不關閉使用者明確開啟的帳戶檢視。既有外觀與訪客資料 scope 不變。
- 待登入 Email 隱私：這項便利快取只包含收件 Email，不儲存一次性 action code 或 auth token。Email link 成功完成後清除相符的待登入地址，並保留另一地址較新的要求；成功登出後清除該項目。Google 登入不會消耗尚未完成的 Email link 要求。快取存取及清理失敗不使登入失敗，快取不可用時改為手動輸入。不得從 URL 參數取得收件 Email，也不得從目前登入者推測；Firebase 仍驗證連結與收件者。
- 工作階段：Firebase SDK 使用 `browserLocalPersistence`，並透過 auth-state observer 恢復目前使用者。應用沒有閒置登出計時器，也不保證固定登入期限；供應商撤銷、清除瀏覽器儲存及 SDK 政策仍會影響登入。
- 互動：帳戶入口位於 Sidebar 最底部，在範本、主題與語言控制下方，並以上方水平分隔線區隔，圖示對齊既有輔助控制的 slot。`AccountDialog.vue` 使用以真實 Reka Dialog primitives 建立的本地 `AppDialog.vue` wrapper；登入版面由 shadcn-vue source 調整為專案色彩與間距。Reka 提供 modal 焦點、portal 與關閉行為；App 保留背景／抽屜優先順序與 viewport 整合，Firebase services 則負責身分驗證。帳戶文字提供全部七種支援語系。
- 範圍與來源：這是僅限登入流程的 UI 採用，不遷移既有清單、範本、overflow menu 或其他 dialog 元件；不新增 React，也不升級 Tailwind。`AccountDialog.vue` 記錄 shadcn-vue login-03 來源與調整，`source/assets/auth/shadcn-license.txt` 則保留上游 MIT notice；兩者必須隨調整後的 source 一起保留。Google 品牌另依 `assets.md` 管理。
- 設定與證據：見 `testing-guide.md` 的 Firebase 開發預覽章節。Emulator 結果不能證明真實 Google OAuth、信件送達、雲端規則部署或實機行為。

#### Account Checklists 帳戶清單（開發預覽）

- 登入後會開啟目前帳戶獨立的清單空間。登出後，訪客模式顯示仍保存在此瀏覽器的清單。訪客範本保留在此瀏覽器。下文的清單與範本操作適用於訪客模式。帳戶模式不支援範本、刪除、手動複製、移動、排序、批次操作及復原／重做。
- 登入視窗會說明登入後將此瀏覽器已保存的訪客清單移到目前帳戶。成功移轉的清單離開訪客模式，保留在目的帳戶。之後在同一瀏覽器登入的帳戶可移轉新建立的訪客清單。既有帳戶清單、同名清單與後續編輯均保留。工作階段還原可續做該帳戶待處理的移轉工作。在另一個瀏覽器開啟 Email link 可正常登入，原瀏覽器的訪客資料仍留在原處。
- 移轉的清單完整後才會顯示。移轉時可以繼續使用既有帳戶清單。清理只會移除經伺服器確認的訪客版本。中斷、被拒絕、已變更或其他無法安全清理的來源保留以供恢復。其他帳戶無法接手未完成的移轉。
- 帳戶清單與訪客共用清單標題、日期區間、分類卡片及物品列。點選標題或日期即可編輯，兩個日期都必須填寫，結束日不得早於開始日。透過相同的新增按鈕在清單內輸入分類及物品名稱。數量可用加減按鈕調整為 1 到 999，等於 1 時停用減量。
- 物品有未打包、已打包、待買三種狀態。打包會清除待買，標記待買會取消打包。標記已買只會清除待買，物品仍未打包。
- 編輯器依可見資料限制新增，每份清單最多 20 個分類，每個分類最多 25 件物品。達上限時顯示提示、保留輸入，只阻擋該處的新增操作。資料不完整或同時編輯可能導致超量，所有記錄都會保留。
- Firestore 離線時可編輯已載入的資料，或在已知的清單或分類下新增。資料不完整時會提示可能有缺漏，尚未載入所屬分類的物品會顯示名稱和數量。不能依缺漏資料判定清單為空或已全部打包。清單摘要已同步也不保證明細完整。
- 瀏覽器儲存完好且應用仍可載入時，原帳戶可在 Firestore 離線期間重新載入快取及已提交的變更。恢復連線後 SDK 會繼續傳送。重新整理可能遺失未提交的草稿。預覽不提供離線啟動應用的功能。 一般修改在背景同步，操作時不顯示逐筆同步訊息。需要留意的提示浮在畫面底部，清單維持原位。
- 寫入遭拒時可檢視已提交的值、修正可編輯欄位後重送，或放棄該筆輸入。重新載入後若遺失個別寫入的確認，即使傳送結束，結果也可能仍不明。移除該筆本機記錄前請先核對清單。移除不會撤銷寫入。仍在待送的寫入無法放棄。
- 登出或切換帳戶前，須先處理各分頁的草稿與未決變更。若無法確認資料歸屬或完成清理，會阻擋帳戶存取或切換。受阻的 Email link 在有效期限內可以重試。由於完成連結登入前會先清除舊工作階段，若新登入失敗，瀏覽器可能停留在登出狀態。 外部登入身分不符時，須重新輸入原帳戶信箱並明確確認才能兌換連結。

#### Checklist Management 清單管理

- 目的：讓使用者管理多份清單並為每趟旅程建立新清單。
- 主要功能：
  - 建立清單：一律開啟來源 dialog，提供空白清單、個人範本或推薦清單。
    - 空白來源：只建立清單，不加入分類或物品。
    - 具內容來源：產生新的分類／物品 ID、重新映射物品 `categoryId`，並重設打包／待處理狀態。
    - 來源識別名稱：空白來源預設為 `新清單(空白)`；範本或推薦清單預設為 `新清單({name})`。來源名稱會截短，確保完整名稱不超過 100 個字元。
  - 編輯清單：編輯 `name`。
  - 日期編輯：
    - 使用原生 HTML5 日期輸入元件以確保可靠性；編輯時標示開始與結束日期。
    - 雙向保護機制：更改開始日期時，若結束日期早於開始日期，則自動更新結束日期。更改結束日期時，若早於開始日期，則自動修正為開始日期。
    - 同年度日期區間只顯示一次年份；跨年度則在兩端都顯示年份（例如 `Nov 26, 2025 - Jan 5, 2026`）。
  - 複製清單：複製現有清單及其所有分類與物品。
  - 刪除清單：同時刪除該清單下的所有分類與物品（級聯刪除）。
  - 清單排序：拖曳更新 `order`（0 起），排序結果持久化並在重載後維持。
  - 重載選取：重新整理會恢復最後開啟的清單；若該清單已不存在，會選取側邊欄最上方（最高 `order`）的清單。
  - 切換清單：切換後載入該清單的分類與物品，並依 `order` 排序顯示。
- 使用流程：
  - 建立清單 → 新增分類/物品 → 編輯資訊 → 複製/刪除 → 拖曳排序 → 切換清單。
- 驗證方法：
  - 建立後：
    - 空白清單不含分類或物品；具內容清單包含與來源隔離的快照。
    - 所有新分類／物品皆屬於新清單；物品分類 reference 有效且執行期狀態已重設。
    - 預設名稱會識別選取的來源，誤選後仍能辨認建立依據。
    - localStorage（key: `packingListApp`）有新增資料；重新整理後仍存在。
  - 編輯：更新後 UI 立即反映並持久化；日期為 `YYYY-MM-DD`。
  - 複製：複製的清單緊接在原清單後方，名稱加上開始複製時所選語言的後綴；所有分類與物品都以新 ID 複製。
  - 刪除：該清單及其分類與物品自 localStorage 全數移除；UI 切換至其他清單或空狀態。
  - 排序：在側邊欄拖曳清單重新排序；`order` 連續自 0 起；重載後順序維持。
  - 重載選取：重新整理會開啟最後開啟的清單；儲存的清單已不存在時，會安全回退到側邊欄最上方（最高 `order`）的清單。
  - 切換：分類與物品依 `order` 排序載入；進度條以當前清單項目計算。

#### Personal Template Management 個人範本管理

- 目的：讓使用者重複使用自己的分類與物品結構，同時避免範本與使用中的清單混在一起。
- 主要功能：
  - 儲存為範本：從清單 overflow menu 開啟命名 dialog，建立新的範本快照。
  - 建立清單：個人範本來源一律顯示；沒有範本時停用並顯示空狀態訊息。
  - 管理範本：Sidebar 範本選單開啟所選範本的 editor；重新命名與刪除在 editor 內進行。
  - 編輯範本：在獨立的記憶體內 editor 編輯範本名稱、分類、物品、數量與順序。
  - 儲存變更：按下 `儲存範本變更` 或選擇儲存並切換會更新範本 storage；取消不會修改已儲存範本。
  - 導覽：未修改的草稿直接切換；已修改時提供儲存並切換、捨棄並切換或繼續編輯。編輯工具列在捲動時保持可見。
  - 使用時複製：從範本建立清單時產生新的清單、分類與物品 ID，並重設打包／待處理狀態。
- 資料持久化：
  - 範本使用獨立的 localStorage key `packingListTemplates`。
  - 使用中的清單仍儲存在 `packingListApp`；開啟或編輯範本不會新增使用中的清單。
  - 範本快照包含 `name`、`order`、分類與物品，但不包含 `checklistId`、`isPacked`、`isPending` 等清單執行期欄位。
- 互動規則：
  - `儲存為範本` 一律建立新範本；更新既有範本必須透過範本 editor。
  - 範本與語言選單使用相同的 Sidebar dropdown 尺寸及相對位置，點擊外部時關閉。
  - 範本編輯模式隱藏清單日期與清單層級 overflow actions，避免破壞性操作的語意不清。
- 驗證方法：
  - 儲存、重新命名、編輯與刪除在重載後維持。
  - 同一範本可套用多次，每次產生獨立 ID，且不修改來源範本。
  - 開啟、取消或儲存範本編輯都不會修改 `packingListApp`。

#### Recommended Lists 推薦清單

- 目的：為常見旅遊型態提供整理過的唯讀起始清單，且不與個人範本混合。
- 內建推薦清單：一般旅行、商務出差、炎熱地區與寒冷地區。
- 資料設計：
  - 語系無關的 definitions 保存穩定 recommended list／category／item ID 與歸屬關係。
  - 七種支援語系的 content 檔只保存顯示名稱與說明。
  - 重用 item ID，讓多個推薦清單共用同一翻譯項目，而不必重複維護歸屬規則。
  - 每個推薦清單都涵蓋證件、付款、基本衣物、個人用品、健康、電子與旅行用品，再依旅行目的或氣候加入差異項目，不預設活動型專用裝備。
  - 炎熱地區的說明除了炎熱、潮濕與日照強，也明確涵蓋海島與海灘目的地。
- 互動規則：
  - 推薦清單只出現在新增清單 dialog，不能重新命名、編輯、刪除或排序。
  - 炎熱地區將防曬相關物品歸入盥洗與個人用品。
  - 選取推薦清單後建立一般可編輯清單；後續編輯不會改變內建來源。
  - 切換語系會更新 dialog 中的推薦清單選項，但不會翻譯已建立的清單快照。
- 資料持久化：
  - 推薦清單隨應用程式發布，不使用 localStorage key。
  - 只有建立完成的清單快照會寫入 `packingListApp`。
- 驗證方法：
  - 每個推薦清單都能解析出 reference 有效的在地化分類與物品。
  - 重複套用會產生獨立的執行期 ID，並重設打包／待處理狀態。

#### Category Management 分類管理

- 目的：在清單內組織物品，提升瀏覽與管理效率。
- 主要功能：
  - 新增分類：插入末位，`order = 當前最大 order + 1`。
  - 重新命名分類：即時編輯名稱，保存後持久化。
  - 刪除分類：同時刪除該分類下所有物品（級聯刪除）。
  - 分類排序：拖曳更新 `order`（0 起），排序結果持久化並在重載後維持。
  - 進度顯示：依分類內 `isPacked` 狀態即時計算完成百分比。
  - 全部打包／取消：分類標題左側的 checkbox 顯示未勾選、混合與已勾選三種狀態，並透過一次原子性 storage 操作更新所有物品。
  - 收合分類：點擊分類標題旁的箭頭按鈕可收合/展開物品列表，收合時保留標題與進度條，提升長清單的瀏覽效率。收合卡片可接收外部物品並附加至完整分類末端，維持收合；物品數量與進度沿用既有移動／儲存流程更新。 拖曳停留時，在進度條下方暫時撐出一列非互動的物品預覽；拖離或放手後以高度動畫收回，原有收合內容維持隱藏。
- 使用流程：
  - 新增 → 重新命名 → 刪除 → 拖曳排序 → 收合/展開。
- 驗證方法：
  - 新增後分類 `order` 為末位；localStorage 更新，重載後位置一致。
  - 刪除分類後，其物品自 UI 與 localStorage 一併移除。
  - 拖曳排序後，各分類 `order` 連續自 0 起；重載後順序一致。
  - 進度（完成數/總數）與物品勾選同步更新。
  - 全部打包／取消：空分類停用 checkbox；混合狀態下再次勾選會全部打包；復原一次即可還原每個物品先前的打包／待處理狀態。
  - 收合功能：點擊後物品列表平滑收起/展開；收合狀態下標題與進度條仍正確顯示。

#### Item Management 物品管理

- 目的：在清單內管理單一物品條目，支援新增、編輯、刪除、勾選打包狀態與拖曳排序/跨分類移動，並即時影響分類與清單進度。
- 主要功能：
  - 新增物品：在指定分類中建立，`isPacked=false`，`order = 該分類最大 order + 1`。
  - 編輯物品：點名稱直接原位編輯；明確的「編輯名稱」使用同一編輯器。Enter 確認、Escape 取消，保留既有 blur／IME 與失敗草稿處理。拖曳其他物品時，主動讓名稱編輯器失焦，儲存變更或保留儲存失敗的草稿。
  - 設計理由：點名稱是常用改名操作的直接捷徑；明確的「編輯名稱」則讓使用者更容易發現功能。兩個入口共用相同的編輯與儲存行為。
  - 觸控操作：分類收合及三點、物品三點在觸控版面常駐；只顯示圖示且沒有個別按鈕底色。物品展開時以整列標示：未完成分類為灰色，完成分類為淡綠色。待買已選取時顯示深橘帶勾剪貼板，未選取時顯示空白剪貼板。物品三點直接在主列下方展開同寬區域，整合數量、待買、編輯名稱、複製與刪除。編輯時保持展開；其他操作會先儲存名稱，成功後才執行。開啟不聚焦輸入框，也不改變名稱寬度／換行。開啟與關閉以高度動畫連續推動後續物品；減少動態偏好會直接完成，關閉過程中的控制項會設為 inert。
  - 展開規則：每個 Checklist 檢視一次一件；點外關閉且原點擊照常執行，內部快調保持展開；區域內按 Escape 回焦三點。分類收合、物品隱藏／移除與切清單時清理失效展開。
  - 數量：下限為 1；等於 1 時減量變刪除。收合觸控列只在大於 1 時顯示數量摘要，並將已啟用的待買提示保持在一致欄位。
  - 桌面操作：保留滑鼠 hover 快調與管理短選單；依分類完成狀態以灰色或淡綠色標示整個物品列，只有游標所在按鈕顯示與分類相配的灰色或綠色底色。分類／清單三點保留原位浮動命令選單；觸控版每個命令的點擊範圍至少44px、文字16px。分類箭頭控制分類內容顯示。分類與物品名稱 hover 使用與箭頭、三點相同的灰／綠控制項底色；觸控版保留透明圖示控制項。
  - 編輯模式 (Edit Mode)：
    - 採用 `box-shadow` 代替 `border-bottom`，以避免版面位移 (Layout Shift)。
    - 輸入框樣式與顯示文字完全一致（字體大小、行高、內距），確保切換過程平滑（Seamless Toggle）。
    - 進入編輯模式時以防止捲動的方式聚焦並全選名稱；新物品建立後會自動進入此狀態。實際 scrollport 讓輸入框保持在 visual viewport 內，並保留可在短畫面退讓的 28px 舒適留白；清理時還原暫態底部空間。原生鍵盤的舒適度仍需實機驗證。
  - UI 改進：
    - 觸控物品／分類 checkbox label 與核心操作控制提供真實 44×44 CSS px 命中區，圖示保持小巧；桌面控制保留既有密度。
    - 預設根字級下，New Item 文字與物品文字對齊，加號與 checkbox 中心對齊；觸控版面在根字級改變時仍維持對齊。觸控安全且寬度達 768px 時，物品顯示、編輯與 New Item 文字在預設根字級下使用 18px；單行物品列節距約 48px，仍保留 44px 命中區。
  - 勾選狀態：切換 `isPacked` 即時更新分類與清單進度，並保留原 `order`。
  - 拖曳排序：
    - 同分類：重排後依序重寫 `order`（0 起）。
    - 跨分類：更新目標物品 `categoryId` 與 `order`，並調整新舊兩側分類的其他項目 `order` 以保持連續。
- 使用流程：
  - 新增 → 編輯 → 勾選 → 刪除/拖曳排序或移動。
- 驗證方法：
  - 新增後物品 `order` 為末位，`isPacked=false`；localStorage 更新，重載後仍在。
  - 編輯後資料即時反映並持久化；刪除後從 UI 與 localStorage 移除。
  - 同分類重排：各物品 `order` 連續自 0 起；重載後順序一致。
  - 跨分類移動：目標物品 `categoryId`、`order` 正確；來源/目標分類其餘物品 `order` 連續；兩側進度正確更新。

#### Unpacked Items Filter 未攜帶物品篩選

- 目的：在長打包清單中暫時只顯示仍需攜帶的物品以減少捲動，同時保留分類層級的操作。
- 主要功能：
  - 所有支援的 viewport 寬度都在清單標題區的 overflow menu 正前方顯示純圖示「只顯示未攜帶物品」切換按鈕。按鈕提供本地化 tooltip 與可存取名稱，以 `aria-pressed` 暴露啟用狀態，並使用品牌綠選取樣式而不縮短清單進度條。
  - 篩選只存在記憶體中的檢視狀態；不修改清單資料或 localStorage，重新整理後回到完整檢視。
  - 所有分類卡都保留。全數打包的分類仍顯示已勾選的分類頭、完整進度、選單、新增物品操作與放置區，但隱藏已打包物品列。
  - 篩選啟用時，新分類與未打包的新物品仍會顯示且可編輯；範本 editor 不顯示執行期打包篩選。
  - 進度與分類完成狀態一律使用完整物品集，而非篩選後的顯示資料集。
  - 同分類拖曳只在原本的可見槽位間重排可見物品，隱藏的已打包物品保留在其槽位。
  - 跨分類拖曳會把可見放置位置映射至完整目標順序：插在下一個可見物品之前；若放在可見末端或沒有可見物品，則加到完整分類末端。
  - 來源與目標順序會重新編號，並以一次 `updateMultipleItems` 操作共同儲存。
- 使用流程：
  - 開啟篩選 → 檢視或編輯未攜帶物品 → 視需要新增／排序／移動物品 → 關閉篩選以還原完整檢視。
- 驗證方法：
  - 已打包物品列會隱藏並可還原，打包狀態不變；所有分類卡與建立操作都保持可用。
  - 篩選中的同分類與跨分類拖曳會產生連續且可持久化的 `order`，隱藏物品位置遵循上述規則。
  - 重新整理後恢復完整檢視，同時保留物品資料與重新整理前明確執行的拖曳排序。

#### Pending Items (To Buy) 待買物品

- 目的：提供一個虛擬且跨分類的檢視，用於顯示使用者標記為「待買」的物品。
- 主要功能：
  - 標記待買：每個物品新增布林欄位 `isPending`。將物品標記為待買時，系統會自動清除 `isPacked`（避免狀態衝突）。
  - 虛擬分類：待買項目顯示於一般分類上方的虛擬分類（`PendingItemsCategory.vue`），採橘色主題與獨立的緊湊響應式 grid。
  - 完成（清除待買）：在虛擬分類中可對項目執行標記為已買（勾選）操作以清除 `isPending`，該項目隨即移出虛擬分類。
  - 數量顯示：在虛擬分類中，僅當 `quantity > 1` 時才於名稱後顯示數量標籤。
  - 觸控呈現：較小的勾選圖示置於44px完成按鈕內；預設根字級下，名稱與數量分別使用和其他觸控物品摘要一致的18px及14px字級。
- 使用流程
- 將物品標記為待買 → 該物品顯示於待買虛擬分類 → 可選擇標記為已買（取消 isPending）→ 物品移出虛擬分類。
- 驗證：
  - 標記待買會設定 `isPending` 並持久化。
  - 標記待買會同時清除 `isPacked`（設為 false）。
  - 當沒有任何待買項目時，虛擬分類自動隱藏。

#### Progress Tracking 進度追蹤

- 目的：即時、可視化呈現清單與分類的完成度，讓使用者清楚掌握打包進度。
- 主要功能：
  - 清單進度：以當前清單的 `items.length` 為總數、`items.filter(isPacked).length` 為完成數，顯示於清單標題下方進度條（`ProgressBar.vue`）。
  - 分類進度：以該分類下的 `sortedItems.length` 與 `isPacked` 計算完成數，顯示於分類卡片內（`Category.vue`）。
  - 百分比演算法：`Math.round(completed / total * 100)`；當 `total = 0` 時回傳 `0`（`ProgressBar.vue`）。
  - 完成狀態樣式：分類內所有項目 `isPacked=true` 且非空時，分類卡片套用完成樣式（`bg-green-50`）。
  - 完成旅程：非空清單透過成功的本分頁單一勾選、分類整批打包或重做變成全部打包時，會顯示全版旅行覆蓋層。獨立 PNG 圖層呈現行李箱、極簡航廈、飛機與空白行李貼紙；貼紙上的本地化 checklist `startDate`/`endDate` 旅遊期間、checklist `name` 與顯著的本地化出發文案由 HTML 呈現。
  - 完成範圍：初次載入、重新整理、切換至已完成清單及跨分頁 storage 同步均不顯示覆蓋層。取消打包、標記待處理或新增未打包項目後，下一次本分頁完成會再次符合播放資格。
  - 無障礙完成回饋：暫時覆蓋層覆蓋完整 app，但保留原介面的淡淡可見度，並讓底層介面進入 inert 狀態；鍵盤焦點維持在黑底略過控制上，支援 Escape 與點擊背景關閉，結束後將焦點還給觸發控制項。減少動態效果使用者會看到相同的靜態完成內容，不播放旅行移動。
- 使用流程：
  - 勾選/取消勾選物品 → 即時更新分類進度與清單進度。
  - 新增/刪除/拖曳物品 → 自動觸發重新計算並更新進度條。
  - 切換清單 → 以目標清單的項目重新計算並顯示進度。
  - 本分頁由未完成 → 完成 → 顯示完成旅程 → 回到只保留一般進度顯示的已完成清單。
- 驗證方法：
  - 空集合：`total=0` 顯示 `0%`；無除零或 NaN 情況。
  - 四捨五入：例如 1/3 → `33%`，2/3 → `67%`。
  - 完成樣式：分類全數勾選時卡片背景轉綠；空分類不會被視為已完成。
  - 持久化：勾選狀態儲存於 localStorage；重新整理後進度值與 UI 一致。
  - 跨分類移動：來源/目標分類的完成數即時正確更新，清單總進度同步正確。
  - 完成旅程：只有非空清單成功由本分頁未完成變為完成時才開啟覆蓋層；略過、窄螢幕及減少動態效果路徑皆可使用。

#### Undo and Redo 復原與重做

- 目的：在目前瀏覽器分頁期間復原清單、分類和物品的變更。
- 主要功能：
  - 新增、複製、刪除、編輯、打包、待處理及排序各形成一筆歷史操作；分類批次變更為一步。
  - 桌機控制在側邊欄展開時位於選單按鈕旁，收合時隱藏但仍可使用鍵盤快捷鍵。手機控制位於頂欄及展開的側邊欄；頂欄依捲動距離隨向下捲動收起、向上捲動顯示；畫面高度極短時隨頁面捲動，確保內容可操作。刪除清單不需確認，可在目前分頁期間復原。
  - `Ctrl+Z` / `Cmd+Z` 復原；`Ctrl+Shift+Z` / `Cmd+Shift+Z` 或 `Ctrl+Y` 重做。文字輸入保留原生復原，編輯草稿和對話框期間停用全域歷史操作。
  - 控制項顯示停用狀態，並在復原或重做後顯示簡短回饋。
  - 最多 50 筆操作存在同一分頁的記憶體中並跨清單保留。重新載入、關閉分頁、外部 storage 變更或成功變更模板會清除歷史。
- 驗證方法：
  - 復原已刪除的清單或分類時，一次還原相關資料及順序。
  - 套用歷史操作前以原子方式檢查儲存衝突，並保留無關欄位。

#### Responsive Design 響應式設計

- 目的：在不同裝置與視窗寬度下提供自然且順暢的導覽與操作體驗，特別針對手機觸控操作進行優化。
- 設計理由：桌面 hover 提供快速操作，同時避免每列常駐太多控制；觸控版面則讓三點常駐，因為觸控使用者無法依賴 hover。物品操作往下展開，使名稱位置穩定並集中多個操作。分類與清單管理保留原位浮動選單；分類箭頭控制內容展開或收合。
- 版面與操作分開決定：觸控版面中，可用空間決定分類欄數，輸入能力與窄畫面決定觸控安全控制。因此平板可以同時顯示多欄並保留觸控操作。44px 目標是產品互動目標；下列精確欄寬、間距與鍵盤舒適留白描述目前實作，可在不改變該目標下調整。
- 主要功能：
  - 斷點與行為：
    - 手機（<600px）：顯示 `Topbar`（`md:hidden`），`Sidebar` 以抽屜覆蓋（teleport 至 `body`，有半透明遮罩，點擊遮罩關閉），主內容加上模糊與互動鎖定。
    - 狹窄且高度不足的視窗：整個側欄可捲動，讓清單與設定控制項保持可操作；設定選單在捲動內容內展開。
    - 窄桌面（<1000px）：`Sidebar` 同樣以覆蓋抽屜呈現。
    - 桌面（≥1000px）：`Sidebar` 採固定佈局（`sticky top-0`），可展開 `w-52`/收合 `w-16`，桌面手動收合狀態記錄於 `localStorage('sidebar-manually-collapsed')`。
  - 手機版優化 (Mobile Optimization)：
    - 互動優化：
      - 長按拖曳：手機與平板保留長按 200ms，容忍手指小幅移動。長按完成前開始滑動會取消拖曳，讓頁面正常捲動；短點及管理控制項保留原有操作。
      - 觸控區域：核心控制採 44×44 CSS px 產品目標，以實際 button／label 而非圖示量測；這不代表完整 WCAG 合規宣告。
      - 鍵盤避讓：以防止捲動的方式聚焦編輯輸入框；使用 visual viewport 與 scrollport 範圍的交集、最小無動畫捲動與可縮小的舒適留白。Dialog 表面跟隨可見 viewport 範圍，必要時在內部捲動。
      - 輸入能力：`useTouchLayout` 在 Checklist 內共用寬度（<768px）、任一 coarse pointer 與 no-hover queries 並清理訂閱。觸控安全呈現獨立於 Sidebar 斷點；混合裝置實際 touch 點物品三點也可開列內操作。
    - 視覺優化：
      - 介面簡化：手機版隱藏部分編輯按鈕，改以點擊文字進入編輯模式；Overflow Menu (`...`) 常駐顯示。
      - 側邊欄調整：手機版 Sidebar 使用 `w-72` 寬度、較大的字體與間距；抽屜開合以滑動呈現，並尊重減少動態偏好。
  - 內容佈局：
    - 類別瀑布流：觸控安全檢視依容器實際寬度呈現最多四欄 CSS columns，目標每欄340px、間距12px；狹窄容器維持單欄。其他檢視依 viewport 寬度呈現 1（<768）、2（≥768）、3（≥1180）、4（≥1536）欄。版面與觸控控制分別決定。
    - 卡片不斷行：分類外層設 `break-inside: avoid`，並有平滑 transition 以降低重排抖動。
  - 可用性：
    - 抽屜開啟時鎖定 `document.body.style.overflow='hidden'`，避免背景滾動；轉場約 200–300ms。
- 使用流程：
  - 依視窗寬度自動切換佈局；手機透過漢堡按鈕開關 `Sidebar`；桌面可手動切換收合並被記憶。
  - 手機操作時，長按項目進行拖曳排序；點擊文字進行編輯。
- 驗證方法：
  - 尺寸在 <600、600–999、≥1000 間切換，`Topbar` 顯示、`Sidebar` 抽屜/固定模式與主內容模糊行為正確。
  - 手機版驗證：
    - 拖曳需長按才觸發，短按不觸發。
    - 輸入框編輯時不會被鍵盤遮擋。
    - 選單按鈕常駐顯示，且易於點擊。
    - Sidebar 寬度足夠且字體清晰。
  - 實機驗收：手機上操作物品工具列、編輯後接著執行其他操作、長名稱與捲動，並在底部使用原生鍵盤及 IME 新增物品，確認輸入仍可正常使用。平板以直向、橫向及分割畫面重做，包含多欄與側欄開合；有外接鍵盤或滑鼠時，檢查焦點與 Escape。記錄裝置、系統、瀏覽器、步驟與結果；模擬瀏覽器無法證明原生鍵盤舒適度或實際觸控手感。自動化響應式證據與限制見 `testing-guide-zh.md`。
  - 抽屜開啟時：主內容加上 `blur + pointer-events-none`；點擊遮罩可關閉抽屜；關閉後恢復 body 滾動。
  - 桌面刷新後：`Sidebar` 收合狀態依 `localStorage` 記憶值呈現。
  - 瀑布流各斷點欄數正確，分類卡片不被切割斷行。

#### Internationalization (i18n) 語言支援

- 目的：提供多語系介面，讓使用者可在多語言之間切換，並在全站即時生效且可持久化偏好。
- 主要功能：
  - 語言切換器：位於 Sidebar，以地球圖示和可見文字按鈕搭配下拉選單呈現。
  - 支援語言：英文（`en`）、繁體中文（`zh-TW`）、西班牙文（`es`）、日文（`ja`）、韓文（`ko`）、法文（`fr`）與巴西葡萄牙文（`pt-BR`）。
  - 初始偵測與回退：優先使用有效的 localStorage 偏好；否則依序使用第一個支援的瀏覽器語言，最後回退英文（`en`）。
  - 瀏覽器語言映射：`zh` 與 `zh-*` 映射為 `zh-TW`；`en`、`es`、`ja`、`ko` 與 `fr`（包含各自的地區變體）映射為相應的基礎語系；`pt` 與所有 `pt-*` 變體（包含 `pt-PT`）映射為 `pt-BR`。不支援的候選語言會跳過。
  - 無障礙文案：按鈕 `aria-label/title` 等輔助文字與 HTML 文件語言也會隨語系切換。
  - 字串回退：缺漏字串時以 `fallbackLocale: 'en'` 使用英文。
- 使用流程：
  - 使用者於 Sidebar 選擇語言後，介面文字立即更新，偏好儲存至 `user-locale`。其他開啟中的分頁會套用支援的偏好變更；儲存不可用時，目前分頁在本次工作階段保留選擇。
- 驗證方法：
  - 互動測試：在 Sidebar 切換語言後，按鈕、標題、選單與 `aria-label/title` 皆立即更新。
  - 持久化與同步測試：重新整理後維持已儲存語言；支援的偏好變更會更新其他開啟中的分頁，偏好寫入被拒時目前分頁仍可使用。
  - 偵測測試：在沒有有效偏好時，依序檢查瀏覽器語言並套用上述映射；全部不符合時才回退英文。
  - 回退測試：暫時移除某翻譯鍵，確認會回退顯示英文（`fallbackLocale` 生效）。

#### Accessibility 無障礙性

- 目的：依 WCAG 指引改善鍵盤與螢幕閱讀器操作；靜態檢查與局部 runtime 證據不代表完整 WCAG 合規。
- 主要功能：
  - 鍵盤導航：所有互動元素（按鈕、連結、輸入框）皆可透過 `Tab` 鍵聚焦與操作；非原生按鈕實作 `Enter`/`Space` 觸發。
  - 焦點管理：
    - 隱藏元素（如 Hover 按鈕）在聚焦時自動顯示（`opacity-0` -> `opacity-100`）。
    - 關閉的觸控操作區會卸載，避免隱形 tab stops；分類收合時內容為 inert。列內區域不是 modal，不限制焦點於區內。
    - 確保無焦點陷阱，且焦點指示清晰可見。
  - 語意化與 ARIA：
    - 優先使用原生語意標籤（`<button>`, `<nav>`, `<main>`）。
    - 為圖示按鈕添加 `aria-label`；使用 `aria-expanded` 標示折疊狀態。
- 驗證方法：
  - 靜態檢查：通過 `eslint-plugin-vuejs-accessibility` 檢查無錯誤。
  - 鍵盤測試：僅使用鍵盤即可完成建立清單、新增物品、編輯、刪除等所有核心流程。
  - 螢幕閱讀器：確認所有按鈕與狀態皆有正確的朗讀標籤。

#### Drag and Drop 拖曳功能

- 目的：透過拖曳快速排序與重組清單/分類/物品，降低編輯成本並保持順序一致性。
- 技術實作與取捨 (Trade-offs)：
  - Checklist & Item：
    - 實作方式：採用 **Flexbox (Column)** 佈局。
    - 特性：標準的垂直條列，拖曳時其他項目會平滑滑動 (Sliding) 讓出空間，符合物理直覺，UX 體驗極佳。
  - Category：
    - 實作方式：採用 **CSS Columns (Masonry/瀑布流)** 佈局。
    - 特性：
      - 優點：空間利用率高，不同高度的分類卡片能像磚塊般緊密堆疊，無垂直縫隙。
      - 取捨：高度變化仍可能讓卡片換欄。閱讀順序保留「由上往下、再由左至右」（N字型）；新增卡片可能出現在第一欄下方，而非最右側。
    - 取捨決策：保留緊密瀑布流，在分類拖曳與收合／展開重排時，讓受影響卡片以動畫移動，放手前即可看見預期版面。
- 主要功能：
  - 清單拖曳（`Sidebar.vue` 中 `vuedraggable` group: `'checklists'`）：
    - 側邊欄拖曳清單以重排，結束後將所有清單 `order = 0..n`。
    - 放置限制：僅允許在清單容器內放置。
  - 分類拖曳（`Checklist.vue` 中 `vuedraggable` group: `'categories'`）：
    - 清單內拖曳分類以重排，結束後將所有分類 `order = 0..n`。
    - 放置限制：僅允許在分類容器內放置。
  - 物品拖曳（`Category.vue` 中 `vuedraggable` group: `'items'`）：
    - 同分類排序：一般模式依視覺順序排列；只顯示未攜帶物品時，於原本的可見槽位間重排可見物品，使隱藏的已打包物品保留其槽位。接著將完整分類重寫為 `order = 0..n`；不更動 `isPacked`。
    - 跨分類移動：更新目標物品的 `categoryId`；插在下一個可見目標物品之前，若放在所有可見物品之後或沒有可見物品則放在完整目標分類末端；來源與目標分類皆重新編號為 `order = 0..n`。
    - 放置限制：僅允許在物品容器間放置（`group.put` 檢查）。
  - 視覺與動效：
    - `ghost/chosen/drag` 區分插入佔位與抓取視覺。分類位移由單一 Sortable 動畫 owner 提供約200ms緩動；浮動預覽直接跟隨指標、不加緩動。減少動態偏好會停用排序與收合位移。 物品插入預覽使用內嵌虛線，checkbox 與文字對齊既有物品；收合接收卡片本身不加虛線。
    - 側邊欄清單、物品或分類放手後於儲存完成前保持在預覽位置。若儲存失敗，顯示順序恢復至重新讀取的儲存狀態；若只有後續讀取失敗，保留已儲存的預覽並顯示既有警告。
    - 移動尚未完成時，分類進度與打包控制項依畫面顯示的物品計算。分類打包請求會等待相關移動儲存並重新讀取；若移動或後續讀取失敗，取消該次打包並保留既有錯誤或警告。
    - 將物品拖入沒有可見物品的分類時，拖曳中的佔位會出現在「新增物品」上方並將按鈕往下推。放手後移動指標才恢復一般 hover；來源的下一個物品或「新增物品」按鈕不殘留錯誤反白。
    - 觸控拖曳物品及分類時，預覽在手指移動或頁面捲動後維持原抓取點，不受卡片裁切或緩動影響。單一浮動視覺副本不可互動且不進入輔助導覽；手勢結束、取消或檢視卸載時移除。
    - 排序側邊欄清單時不會重播側邊欄展開動畫。
    - 側邊欄待儲存順序只改排序，保留最新名稱及新增／刪除的清單；先前儲存完成不會清除後續待處理的放置。
    - 系統 `touchcancel` 會還原拖曳前來源／目標位置，不儲存已取消的排序或移動，涵蓋空白、篩選及收合接收區；先前已完成的編輯仍保留。正常觸控放手仍會儲存。
  - 持久化：
    - 物品拖曳事件會將來源／目標所有受影響項目交由一次 `updateMultipleItems` 操作寫入，並重新載入資料以確保一致；重新整理後順序維持。
    - 寫入前在 write lock 內比較受影響分類的完整物品 ID 集合與拖曳 baseline。併發新增、刪除或移動若改變成員，整次拖曳會以衝突拒絕並重新讀取儲存順序；無關名稱／狀態變更與未變的隱藏物品槽位仍可相容。
- 使用流程：
  - 按住清單、項目或分類 → 拖至目標位置或分類 → 放開 → 觸發重排與保存。
- 驗證方法：
  - 清單拖曳：所有 `checklists.order` 連續自 0 起；重載後順序一致。
  - 分類拖曳：所有 `categories.order` 連續自 0 起；重載後順序一致。
  - 同分類拖曳：該分類內 `items.order` 連續自 0 起；重載後順序一致。
  - 跨分類移動：目標物品 `categoryId` 與 `order` 正確；來源/目標分類其餘項目 `order` 皆連續；兩側分類與清單進度即時更新。
  - 互動體驗：拖曳時有半透明/指示樣式，動效平滑無明顯抖動或閃爍。

### Technical Implementation 技術實作

#### Architecture Pattern 架構模式

- Model-View-ViewModel: 清晰的資料模型層
- Composition API: 邏輯復用與狀態管理
- Service Layer: 抽象資料訪問層
- Component-Based: 模組化UI組件

#### Data Persistence 資料持久化

- LocalStorageService 實現資料本地存儲
- 抽象 DataService 介面支持未來擴展
- `DataService` 包含來源範圍的訂閱、history 套用、選取偏好與 disposal；`usePackingLists` 可注入 instance，預設仍使用 LocalStorageService。
- `TemplateDataService` 提供 `useTemplates` 使用的同步 local view 與 mutation 操作；注入 instance 預設為 TemplateService。既有清單／範本鎖與驗證仍保留在 services 內。
- 本機寫入成功後發布單筆 `SaveReceipt`，local 為 `persisted`、remote 為 `not-applicable`；契約可表達本機持久化未確認，以及遠端待處理、已確認、拒絕或未確認結果，但不宣稱已實作雲端功能。
- 每個 composable 公開的唯讀 `lastWrite` 僅代表最近觀察到的單筆寫入。它不能證明所有寫入均已同步，也不能授權清除帳戶資料；後續 persistence event 更新該 receipt 時不會新增另一筆 history。
- JSON序列化與模型實例化
- 清單與範本分別使用 `packingListApp` 與 `packingListTemplates` key。寫入透過共用 Web Lock 協調參與此機制的分頁，在鎖內讀取最新資料，並在目的 key 儲存成功後才發布結果。
- 欄位意圖更新會比較所編輯欄位的預期原值：不同欄位的變更可共存，對相同欄位的過期變更則會被拒絕。批次變更全部寫入或全部不寫入。
- 物品的打包與待處理狀態屬於同一衝突群組：變更任一狀態時，若任一欄位已改變便拒絕過期操作，且狀態編輯不得產生同時打包與待處理的物品。無關編輯不會改寫舊有狀態值。
- 損壞資料或不支援的 schema 會保留原始 storage 內容，並拒絕對該 domain 寫入。舊資料缺少的預設值只在記憶體正規化，讀取時不重寫。
- 讀取失敗會指出受影響的 domain 並提供重試；storage 可讀取時，可下載損壞或不支援資料的原始內容。要求下載不代表備份已確實存入磁碟。
- 清單與範本 domain 分別回報狀態。儲存失敗時保留目前的行內名稱／日期或 dialog 草稿並顯示錯誤；若寫入成功但重新讀取失敗，會另行提示以避免重複寫入。
- 行內編輯器在變更儲存前消失時，草稿會另行顯示供複製或關閉；這份復原文字只存在記憶體中，不會重新建立已刪除的資料。
- 範本儲存失敗後，切換到另一個範本前必須明確確認放棄草稿；範本儲存進行中則不能切換編輯器。
- 保留 localStorage 以避免儲存遷移；Web Locks 不可用時拒絕安全寫入。舊版部署的分頁可能不參與鎖，單一 key 寫入也不提供跨 key 原子交易。若需要更廣的寫入相容性或更強的交易能力，可重新評估 IndexedDB。

#### State Management 狀態管理

- usePackingLists Composable 集中管理業務邏輯
- 每個 composable 擁有一個不可變的資料來源 scope。Disposal 解除 service 訂閱，並阻擋延遲的非同步資料、錯誤、loading 與 history 更新；它不清除已保存資料，也不取消已發出的寫入。另一個來源使用新 scope。
- 響應式資料綁定
- 計算屬性自動更新

## 5. File Structure 檔案結構

```
packing-list/
├── index.html                        # 入口HTML檔案
├── LICENSE                           # 授權條款
├── package.json                      # 專案依賴配置
├── package-lock.json                 # 鎖定檔
├── .env.example                      # 選用的僅限開發模式帳戶設定
├── .firebaserc                       # 本機 emulator 的安全 demo 專案預設值
├── firebase.json                     # Firestore 規則與 loopback emulators；不含 Hosting
├── firestore.rules                   # 只允許擁有者存取清單、分類與物品
├── playwright.firebase.config.js     # 隔離的 Chromium／WebKit 帳戶／emulator 整合
├── .nvmrc                            # 本機開發與 CI 共用的 Node.js 版本
├── vercel.json                       # Vercel 部署配置（SPA 路由、快取設定）
├── build-css-vars.js                 # CLI 腳本：從 source/utils/constants.ts 生成 CSS 變數
├── postcss.config.js                 # PostCSS配置
├── tailwind.config.js                # Tailwind CSS配置
├── vite.config.js                    # Vite建置配置
├── tsconfig.json                     # 應用型別檢查的編輯器入口
├── tsconfig.app.json                 # 瀏覽器應用 compiler 範圍
├── tsconfig.type-tests.json          # Compile-only 契約範圍
├── scripts/                          # 驗證與 repository 工具
│   ├── testFirebase.js               # 對非 demo 設定拒絕執行的 Rules 與瀏覽器 runner
│   ├── checkTypeScriptScope.js        # Source roots 與僅限 TS 的 guard
│   ├── checkTypeScriptContracts.js    # 預期的 TS 與模板錯誤診斷 probes
│   └── check-sortable-patch.js        # 驗證套用修補的 Sortable 依賴
├── patches/                          # 指定版本的依賴修補
│   └── sortablejs+1.14.0.patch       # 觸控結束點擊保護修復
├── public/                           # 靜態資源
│   └── favicon.svg                   # 網站圖示（主題綠底白勾）
├── docs/                             # 專案文件目錄
│   ├── product-spec.md               # 產品規格
│   └── code-quality.md               # 程式碼品質與規範
└── source/                           # 原始碼目錄
    ├── App.vue                       # 根元件
    ├── assets/                       # 內建視覺資產
    │   └── completion/               # 打包完成 PNG 插畫圖層
    ├── index.css                     # 全域樣式與Tailwind
    ├── main.ts                       # 應用程式入口點
    ├── vueAttributes.d.ts            # Vue data attribute 型別擴充
    ├── components/                   # UI元件
    │   ├── AccountAvatar.vue         # 執行期個人圖片與固定尺寸帳戶圖示後備
    │   ├── AccountDialog.vue         # 僅限開發的帳戶登入
    │   ├── AccountDetails.vue        # 帳戶清單日期、分類與物品
    │   ├── AccountRecovery.vue       # 核對未決帳戶寫入
    │   ├── AddCategoryButton.vue     # 新增分類按鈕
    │   ├── AddItemButton.vue         # 新增物品按鈕
    │   ├── AppDialog.vue             # 帳戶流程使用的真實 Reka Dialog modal wrapper
    │   ├── AppIcon.vue               # 共用語意圖示 adapter
    │   ├── Category.vue              # 分類卡片元件
    │   ├── Checklist.vue             # 清單主內容元件
    │   ├── Item.vue                  # 物品卡片元件
    │   ├── OverflowMenu.vue          # 更多選項選單
    │   ├── NewChecklistDialog.vue    # 清單來源選擇 dialog
    │   ├── PackingCompletionOverlay.vue # 全版打包完成旅程
    │   ├── PendingItemsCategory.vue  # 待買物品區塊
    │   ├── ProgressBar.vue           # 進度條元件
    │   ├── SaveTemplateDialog.vue    # 新範本命名 dialog
    │   ├── Sidebar.vue               # 側邊欄導航
    │   ├── TemplateEditor.vue        # 獨立個人範本 editor
    │   ├── Topbar.vue                # 手機版頂部工具欄
    │   ├── componentContracts.ts     # 共用元件 action／event／draft 型別
    │   └── typedDraggable.ts         # 型別化拖曳控制與動畫 adapter
    ├── composables/                  # Vue組合式函數
    │   ├── useMasonryMotion.ts        # 透過 Sortable 動畫處理觀測到的換欄重排
    │   ├── usePackingLists.ts        # 核心業務邏輯組合函數
    │   ├── useAccountChecklists.ts   # 帳戶清單摘要、選取與復原狀態
    │   ├── useTemplates.ts           # 範本 state 與 CRUD 邏輯
    │   ├── useTouchLayout.ts         # Checklist 輸入能力訂閱
    │   └── useVisualViewport.ts      # Modal 表面的可見 viewport 範圍
    ├── i18n/                         # i18n 初始化與語系偵測/持久化
    │   └── index.ts                  # 建立 vue-i18n、語言映射與讀寫 localStorage
    ├── locales/                      # 語系翻譯檔
    │   ├── en.json                   # 英文翻譯字串
    │   ├── es.json                   # 西班牙文翻譯字串
    │   ├── fr.json                   # 法文翻譯字串
    │   ├── ja.json                   # 日文翻譯字串
    │   ├── ko.json                   # 韓文翻譯字串
    │   ├── pt-BR.json                # 巴西葡萄牙文翻譯字串
    │   └── zh-TW.json                # 繁體中文翻譯字串
    ├── data/                         # 資料檔案
    │   ├── recommendedListContentEn.ts   # 英文推薦清單內容
    │   ├── recommendedListContentEs.ts   # 西班牙文推薦清單內容
    │   ├── recommendedListContentFr.ts   # 法文推薦清單內容
    │   ├── recommendedListContentJa.ts   # 日文推薦清單內容
    │   ├── recommendedListContentKo.ts   # 韓文推薦清單內容
    │   ├── recommendedListContentPtBr.ts # 巴西葡萄牙文推薦清單內容
    │   ├── recommendedListContentZhTw.ts # 繁體中文推薦清單內容
    │   ├── recommendedListDefinitions.ts # 語系無關的推薦清單歸屬規則
    │   └── recommendedLists.ts           # 依語系解析推薦清單
    ├── models/                       # 資料模型層
    │   ├── contracts.ts              # DTO、constructor、mutation 與 snapshot 契約
    │   ├── Category.ts               # 分類模型類別
    │   ├── Checklist.ts              # 清單模型類別
    │   ├── Item.ts                   # 物品模型類別
    │   └── Template.ts               # 個人範本模型
    ├── services/                     # 服務層
    │   ├── authService.ts            # 透過 Firebase SDK 進行 Google／Email link 登入
    │   ├── firebaseClient.ts         # 延遲建立且明確啟用的開發用 Firebase client
    │   ├── storageTypes.ts           # 舊資料解碼保證與 service 邊界型別
    │   ├── dataService.ts            # 抽象資料服務介面
    │   ├── accountChecklistRepository.ts # Emulator 清單路徑、解碼及寫入
    │   ├── accountDrafts.ts          # 受保護的分頁內明細草稿
    │   ├── accountRecovery.ts        # 持久保存未確認的輸入
    │   ├── accountSession.ts         # 跨分頁資料歸屬與工作階段切換
    │   ├── serviceEvents.ts          # 來源變更事件與單筆寫入持久化證據
    │   ├── templateDataService.ts    # 範本 local-view 與 mutation 契約
    │   ├── localStorageService.ts    # 清單 localStorage 實現
    │   ├── recommendedListService.ts # 內建推薦清單套用邏輯
    │   ├── storageTransaction.ts     # 共用 storage 解碼與寫入協調
    │   └── templateService.ts        # 個人範本 localStorage 實現
    └── utils/                        # 工具函數
        ├── constants.ts              # 應用常數與 THEME_COLORS
        ├── dragDrop.ts               # 拖曳群組防護與預覽隔離
        ├── focusEditingInput.ts      # 行內編輯焦點與可見性
        ├── helpers.ts                # ID、日期、JSON clone 與 debounce
        ├── instantiateTemplate.ts    # 共用 template-shaped 資料實體化
        ├── operationErrors.ts        # 將 unknown 失敗縮窄為穩定的操作錯誤
        ├── order.ts                  # 完整與可見槽位排序
        └── positioning.ts            # 下拉選單位置計算
```

備註：

- `source/utils/constants.ts` 中的 `THEME_COLORS` 顏色定義會透過執行 `npm run build:css-vars` 自動生成至 `source/index.css` 的 CSS 變數。
- 工作流程：編輯 `constants.ts` → 執行 `npm run build:css-vars` → 提交更新後的 `index.css`。

## 6. UI/UX Design 使用者介面設計

### Visual Design 視覺設計

#### Color System 配色系統

側欄日／月按鈕可切換淺色和深色模式。初始模式跟隨系統；手動選擇儲存在本機，並同步至其他開啟的分頁。所有主題色依已確認的 500ms 日夜進度同步漸變，包括背景、文字與邊線。側欄圖示與字樣在可見色票跨過中點時一起切換；反向切換由當下顏色接續，減少動態效果時立即切換。已勾選 checkbox 的底色與進度條一致，勾號保留清楚對比。

應用程式使用集中式顏色管理系統，採用語義化命名；以下數值為淺色主題：

**文字色：**

- `text-primary` (`#212121`) — 深灰色，用於主要文字（標題、內文）
- `text-secondary` (`#646464`) — 中灰色，用於次要文字（時間戳記、輔助說明）

**背景色：**

- `bg-primary` (`#ffffff`) — 白色，用於卡片和側邊欄
- `bg-secondary` (`#f8fafc`) — 淺灰色，用於頁面背景

**品牌主題色：**

- `theme-primary` (`#2f6b46`) — 森林綠，用於進度條和品牌元素
- `theme-secondary` (`#d3e3db`) — 淺綠灰，用於進度條背景
- `success-attention` (`#e3f2e8`) — 淺且低飽和的綠色，用於完成分類中操作的物品列
- `success-control-hover` (`#d3e3db`) — 低飽和綠色，用於完成分類中 hover 的控制項

**待買物品：**

- 背景: `#fff7ed` (orange-50)
- 文字: `#7c2d12` (orange-900)
- 強調: `#ea580c` (orange-600)
- 按鈕: `#f97316` (orange-500)

**實作方式：**

- 顏色來源：淺色定義於 `source/utils/constants.ts`（`THEME_COLORS`）；受管理的深色色票定義於 `scripts/cssVars.js`。
- 建置流程：執行 `npm run build:css-vars` 會在 `source/index.css` 生成 CSS 變數；`npm run check:css-vars` 不寫檔即可檢查一致性。
- 使用方式：
  - CSS: `var(--text-primary)`、`var(--bg-primary)`、`var(--theme-primary)`
  - Tailwind: `text-primary`、`bg-bg-primary`、`bg-theme-primary`
  - JavaScript: `THEME_COLORS.textPrimary`、`THEME_COLORS.bgPrimary`

#### Design System 設計系統

- 字體: 系統字體棧 (system font stack)
- 圓角: 統一使用 Tailwind 的圓角系統
- 陰影: 輕微陰影提供層次感
- 間距: Tailwind 間距系統確保一致性

### Responsive Breakpoints 響應式斷點

- 手機: `< 600px` - 垂直佈局，顯示 Topbar（`md:hidden`）
- 窄桌面: `600px - 999px` - Sidebar 以抽屜覆蓋主內容
- 桌面: `≥ 1000px` - Sidebar 固定佈局，可展開/收合（狀態將被記憶）

### Interaction Design 互動設計

#### Sidebar Behavior 側邊欄行為

- 手機與窄桌面: 抽屜式設計，teleport 至 `body` 並覆蓋主內容，搭配半透明遮罩；點擊遮罩關閉
- 抽屜開啟時移入焦點、Tab／Shift+Tab 循環、Escape 關閉並回焦入口。背景為 inert；上層 dialog 擁有焦點時抽屜也為 inert。只有高度變化的 resize 保留抽屜狀態，最後一個 modal 關閉後由 App 還原原本的 body 捲動設定。
- 短命令選單 teleport 至卡片 transform 之外，依 visual viewport 空間在入口上方／下方展開，空間有限時內部捲動。若兩側空間都放不下一個完整命令，選單可以覆蓋入口，使命令仍可操作。鍵盤開啟時聚焦首個命令，Escape 回焦入口。
- 桌面: 固定顯示，可手動收合為圖示模式；收合狀態會寫入 localStorage 以便記憶
- 桌面與平板收合側欄時不可捲動，只有完整顯示的清單列可互動；展開後恢復完整清單與垂直捲動，收合時清單回到頂端。
- 新增清單、範本與語言標籤使用相同淡入淡出時間。收合清單的字首保持完整，並與標題及全名的左緣對齊；全名淡出，等寬度轉場結束後才顯示字首。
- 側欄輔助控制依序為範本、主題、語言；較小圖示與新增清單圖示共用中心線，清單 overflow 控制則保持右側對齊。開發模式啟用帳戶入口時，它接在這些控制下方並位於最底部，以水平分隔線區隔。
- 範本與語言選項沿用命令 overflow menu 的字級、padding 與觸控列高。側欄收合時，設定選單在側邊保持可讀寬度，限制高度並允許內部捲動。Escape 先關閉開啟的設定選單並回焦入口，再按一次才關閉抽屜。

#### Content Layout 內容佈局

- 觸控安全 Checklist 檢視依可用內容寬度顯示最多四欄分類，並保留觸控控制；其他檢視保留依 viewport 決定的 1–4 欄響應式瀑布流。
- 卡片設計: 統一的卡片樣式系統、`break-inside: avoid` 避免斷行
- 表單互動: 即時編輯與驗證

### Component Specifications 元件規格

| 元件名稱                 | 功能描述                | 互動行為                                                                   |
| ------------------------ | ----------------------- | -------------------------------------------------------------------------- |
| AccountAvatar            | 執行期帳戶圖片          | 僅限 HTTPS 的裝飾圖片、no-referrer、固定幾何及可重設圖示後備               |
| AccountDialog            | 開發用帳戶預覽          | 調整自 shadcn-vue 的登入版面；Firebase Google／Email link 登入             |
| AppDialog                | Reka 帳戶 modal wrapper | 受控顯示、title／description、portal、關閉控制、viewport 配合及回焦        |
| AppIcon                  | 共用語意圖示 adapter    | 將專案圖示名稱對應至單一圖示家族；套用尺寸 slot 與裝飾／具名稱的無障礙行為 |
| Sidebar                  | 清單與範本導航          | 響應式收合/展開、清單選擇與排序、範本選單開啟範本 editor                   |
| Topbar                   | 手機版導航欄            | 漢堡選單，新增清單快捷按鈕                                                 |
| Checklist                | 主內容區域              | 顯示分類／物品、分類排序、瀑布流與只顯示未攜帶物品切換                     |
| PendingItemsCategory     | 待買物品虛擬分類        | 橘色主題；多欄格局；顯示標記為待買的物品                                   |
| Category                 | 分類卡片                | 包含物品列表，進度顯示，編輯功能，拖曳物品重新排序或移動                   |
| Item                     | 物品條目                | 勾選打包/待買，即時編輯，刪除，支援拖曳移動                                |
| ProgressBar              | 進度條                  | 動態顯示完成百分比                                                         |
| OverflowMenu             | 更多選項                | 編輯/複製/刪除等操作選單                                                   |
| NewChecklistDialog       | 清單來源選擇            | 選擇空白清單、個人範本或唯讀推薦清單                                       |
| PackingCompletionOverlay | 完成旅程覆蓋層          | 顯示本分頁 100% 打包旅程；支援略過、焦點還原與減少動態效果                 |
| SaveTemplateDialog       | 新範本命名              | 儲存新範本快照前驗證名稱                                                   |
| TemplateEditor           | 獨立範本編輯            | 編輯範本內容；明確儲存、取消或刪除且不建立清單                             |

## 7. Data Models 資料模型

以下範例描述一般 UI 建立的資料。`contracts.ts` 與 `storageTypes.ts` 區分 model DTO 與 decoder 的舊資料保證：日期未受驗證，型別保留 `unknown`；數量字串與任意狀態值只在 Item model 正規化，範本的巢狀快照不會自動正規化。讀取保留額外欄位且不寫回 storage。

### Checklist 清單模型

```javascript
{
  id: string,           // 唯一識別碼
  name: string,         // 清單名稱（可為空字串 - UI 層提供預設值）
  startDate: string,    // 開始日期 (ISO格式)
  endDate: string,      // 結束日期 (ISO格式)
  order: number         // 顯示順序 (預設: 0)
}
```

開發預覽的帳戶根文件位於 `users/{uid}/checklists/{listId}`。DTO 的 `id` 來自 document ID。欄位為 `schemaVersion: 1`、`name`、`YYYY-MM-DD` 格式的 `startDate` 和 `endDate`、非負整數 `order`、`state: active` 及 `deletedAt: null`。改名只更新 `name`。Firestore Rules 只允許擁有者存取這些文件，並禁止硬刪除。

根文件也可局部更新日期。其下同層的子集合 `categories/{categoryId}` 與 `items/{itemId}` 從路徑取得 `checklistId`，兩者皆儲存 `name`、`order` 與 `deletedAt: null`。物品另存 `categoryId`、`quantity` 及單一 `status`（`unpacked`、`packed` 或 `pending`）。讀取時依狀態推導 `isPacked` 和 `isPending`。並行局部更新會保留無關欄位，同一欄位以最後獲接受的寫入為準。

### Category 分類模型

```javascript
{
  id: string,          // 唯一識別碼
  name: string,        // 分類名稱
  checklistId: string, // 所屬清單 ID
  order: number        // 顯示順序 (預設: 0)
}
```

### Item 物品模型

```javascript
{
  id: string,          // 唯一識別碼
  name: string,        // 物品名稱
  quantity: number,    // 數量
  categoryId: string,  // 所屬分類ID
  isPacked: boolean,   // 打包狀態
  isPending: boolean,  // 待買狀態
  checklistId: string, // 所屬清單ID
  order: number        // 顯示順序 (預設: 0)
}
```

### Template 範本模型

```javascript
{
  id: string,           // 唯一識別碼
  name: string,         // 範本名稱
  order: number,        // 顯示順序
  categories: Array,    // 分類快照：id、name、order
  items: Array          // 物品快照：name、quantity、categoryId、order
}
```
