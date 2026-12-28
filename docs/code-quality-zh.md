# Packing List App - Code Quality Specification

## 1. Overview 概述

### Purpose 目的

透過自動化的格式化與靜態檢查，保持程式碼一致、可讀、好維護。

### Scope 範圍

適用於本專案技術棧：Vue 3 + Vite + Tailwind（ES Modules）。

## 2. Toolchain 工具鏈

- ESLint（Flat Config）搭配 eslint-plugin-vue、eslint-plugin-tailwindcss、eslint-plugin-vuejs-accessibility
- Prettier 搭配 prettier-plugin-tailwindcss
- simple-import-sort（import/export 排序）
- husky + lint-staged（pre-commit 自動化）
- TypeScript 6.0.3 + vue-tsc 3.3.13、typescript-eslint 8.72.1、@vue/tsconfig 0.9.1

Source of Truth 權威設定來源：

- ESLint：`eslint.config.js`
- Prettier：`.prettierrc`、`.prettierignore`
- 編輯器：`.vscode/settings.json`
- 指令：`package.json`（lint、format、validate）
- 型別：`tsconfig.app.json`、`tsconfig.type-tests.json`；`tsconfig.json` 為編輯器入口

## 3. Conventions 規範

### 3.1 File Naming Conventions 檔案命名規範

遵循業界標準命名模式，以確保一致性與 IDE 相容性：

**Vue 元件** (source/components/)

- 使用 **PascalCase**：`MyComponent.vue`、`UserProfile.vue`
- Vue.js 官方風格指南建議

**JavaScript/TypeScript 模組**

- **Classes/Models 類別/模型**：PascalCase（例如 `Category.ts`、`User.ts`）
- **Services/Utils 服務/工具**：camelCase（例如 `dataService.ts`、`helpers.ts`）
- **Composables 組合式函式**：camelCase 搭配 "use" 前綴（例如 `usePackingLists.ts`）
- **Config files 設定檔**：kebab-case（例如 `vite.config.js`、`tailwind.config.js`）

**測試檔案**

- **Unit/Component tests 單元/元件測試**：對應原始檔 + `.test.js`
  - `MyComponent.vue` → `MyComponent.test.js`
  - `helpers.ts` → `helpers.test.js`
- **E2E tests 端對端測試**：kebab-case + `.spec.js`
  - `app-loading.spec.js`、`user-login.spec.js`
  - Playwright 官方慣例

**文件檔案** (docs/)

- 使用 **kebab-case**：`code-quality.md`、`user-guide.md`
- 例外：`README.md`、`CONTRIBUTING.md`（大寫慣例）

**資料/語系檔案**

- 語系後綴使用 **camelCase**
- `recommendedListContentEn.ts`、`recommendedListContentZhTw.ts`
- 避免底線或混合分隔符號

### 3.2 Prettier Formatting 格式化

- 引號：單引號
- 分號：開啟
- 尾隨逗號：ES5（物件/陣列；不含函式參數）
- 單行寬度：100
- Vue 範本：每行一個屬性
- Tailwind 類別：由外掛自動排序

Validation 驗證

- 套用格式化：`npm run format`
- 僅檢查（不寫入）：`npm run format:check`

### 3.3 Tailwind CSS Conventions Tailwind CSS 規範

- 設計系統優先順序：標準 Tailwind classes → 自訂設定擴展 → 任意值（最後手段）
- Spacing 刻度：使用 4px 倍數；非標準值在 `tailwind.config.js` 中擴展
- Class 組織：依功能分組（layout → spacing → colors → states）；Prettier 自動排序
- CSS Modules：用於複雜佈局（masonry、動畫）；kebab-case 命名；優先使用 CSS 變數
- 主題色彩：使用 `npm run check:css-vars` 確認 `THEME_COLORS`、`scripts/cssVars.js` 受管理的深色色票與生成 CSS 一致；使用 `npm run build:css-vars` 更新兩個標記區域，且勿在 `source/index.css` 其他位置重複宣告其變數。

主題動畫使用單一根節點色票時間軸，沿用已確認預覽的 sRGB 色彩插值與 smoothstep 曲線。期間不得疊加元件顏色過渡；保留布局／透明度動畫，只有 duration 的工具類必須限定到原本需要的屬性。

Validation 驗證

- ESLint 規則防止衝突的 classes 並強制簡寫使用
- Tailwind 自訂 classes 必須在 `tailwind.config.js` 中定義
- 任意值會觸發審查警告
- CSS Modules classes 會觸發 ESLint 警告（預期行為）

### 3.4 ESLint (Vue)

- 規則基礎：plugin-vue 推薦規則
- 元件屬性順序：啟用規則以維持一致
- 未使用參數：允許底線前綴以表示刻意未用（如 `_evt`）
- 瀏覽器全域：允許 `window`、`document`、`localStorage` 等
- 診斷等級：`no-console` 與 `no-debugger` 設為警告

Validation 驗證

- 檢查：`npm run lint`
- 自動修正：`npm run lint:fix`

### 3.5 Imports/Exports Ordering 匯入/匯出排序

依 simple-import-sort 預設群組排序：

1. Node 內建模組
2. 外部套件
3. 專案內部別名/相對匯入
4. 樣式與副作用匯入

Validation 驗證

- 自動修正匯入順序：`npm run lint:fix`

### 3.6 Vue Template Attributes Order 範本屬性順序

採用 eslint-plugin-vue 預設順序（vue/attributes-order）：

1. Definition — 元件定義：`is`, `v-is`
2. List Rendering — 列表：`v-for`
3. Conditionals — 條件：`v-if`, `v-else-if`, `v-else`, `v-show`, `v-cloak`
4. Render Modifiers — 渲染修飾：`v-once`, `v-pre`
5. Global — 全域識別：`id`
6. Unique — 單一屬性：`ref`, `key`
7. Slot — 插槽：`v-slot`, `slot`
8. Two-Way Binding — 雙向綁定：`v-model`
9. Other Directives — 其他指令：自訂 `v-*`
10. Other Attributes — 一般屬性，順序為：

- Dynamic Attributes — 動態屬性：`:prop="foo"`, `v-bind:prop="foo"`
- Static Attributes — 靜態屬性：`prop="foo"`, `custom-prop="foo"`
- Shorthand Boolean Attributes — 簡寫布林屬性（如 `disabled`）

11. Events — 事件：`@click="onClick"`, `v-on="events"`
12. Content — 內容：`v-text`, `v-html`

Notes 說明

- 規則會在群組內排序；多數情況可自動修正。
- 大型元素建議「每行一屬性」（Prettier）以提升可讀性與 diff 品質。

Validation 驗證

- 多數排序問題可自動修正：`npm run lint:fix`

### 3.7 Vue Script Section Order 元件腳本區段順序

在 `<script setup>`（或元件腳本）採以下由上而下順序：

1. Imports（vue、外部庫、本地模組）— 自動排序：vue → 外部套件 → 本地模組
2. Internationalization (i18n) — `useI18n()` 等初始化
3. Constants — 非響應式常數、配置
4. Props & Emits — `defineProps`、`defineEmits`
5. Composables — `useXxx()` 等組合式函數呼叫
6. State — `ref`、`reactive`
7. Computed — `computed`
8. Functions — 事件處理、輔助函式
9. Lifecycle hooks — `onMounted`、`onUnmounted` 等
10. Watchers — `watch`、`watchEffect`

此順序貼近讀者心智：輸入 → 設定 → 狀態/推導 → 行為 → 生命週期 → 反應式監聽。

Validation 驗證

- 風格建議，非 ESLint 強制；匯入排序由 `simple-import-sort` 自動處理，區塊順序依團隊習慣/Code Review 維持。

### 3.8 JavaScript/TypeScript File Section Order JS／TS 檔案區段順序

JS／TS 檔案應根據類型採用適當的分組：

1. Imports（vue、外部庫、本地模組）— 自動排序：side-effects (CSS) → vue → 外部套件 → 本地模組
2. Constants — 模組層級常數、配置
3. Service initialization — 服務實例化（僅 Composables）
4. State — `ref`、`reactive`（僅 Composables）
5. Computed properties — `computed`（僅 Composables）
6. Functions — 所有函式、方法
7. Watchers — `watch`、`watchEffect`（僅 Composables）
8. Class definition — 類別定義（Class 檔案）

**Composables** (如 `usePackingLists.ts`)：採用 1 → 3 → 4 → 5 → 6 → 7

**Class 檔案** (如 `localStorageService.ts`, Models)：採用 1 → 8

**Utility/Configuration 檔案**：採用 1 → 2 → 6

Validation 驗證

- 使用 `// ---` 分隔線（80 字元）標示各區段
- 區塊名稱首字母大寫（如 `Imports`, `State`, `Functions`）
- 風格建議，非 ESLint 強制；透過 Code Review 維持

### 3.9 Comment Style 註解風格

專案使用 4 種註解類別，各有特定用途與格式：

**File Headers 檔案標頭**

每個檔案開頭的區塊註解，包含必要的元資料欄位。

**JavaScript 檔案** (`.js`)：

```javascript
/*
================================================================================
File: source/path/fileName.js
Description: Brief description of the file's purpose
Author: Your Name
License: MIT (SPDX: MIT)
Created: YYYY-MM-DD
================================================================================
*/
```

**Vue 檔案** (`.vue`)：

```vue
<!--
================================================================================
File: source/components/ComponentName.vue
Description: Brief description of the component's purpose
Author: Your Name
License: MIT (SPDX: MIT)
Created: YYYY-MM-DD
================================================================================
-->
```

**Section Dividers 區段分隔線**

用於區分檔案內的邏輯區塊，總長度固定 **80 字元**（包含 `//` 和空格）：

```javascript
// -----------------------------------------------------------------------------
// Section Name
// -----------------------------------------------------------------------------
```

**巢狀區段**：在函式或類別內部的分隔線，同樣保持總長度 80 字元（含縮排）：

```javascript
export function useExample() {
  // ---------------------------------------------------------------------------
  // Service initialization
  // ---------------------------------------------------------------------------

  const service = new Service();
}
```

**區段名稱規則：**

- 使用標題大小寫（Title Case）：`Imports`、`State`、`Functions`
- 主要區段（Imports、Class definition、Functions、Watchers）和類別內部區段（Checklist CRUD、Item CRUD）都使用相同格式

**JSDoc Comments JSDoc 註解**

匯出的函式、方法與類別都需要 JSDoc 說明。JavaScript 模組需包括：

- 簡要說明
- `@param {Type} name - 說明` 各參數說明
- `@returns {Type} 說明` 非 void 回傳值說明

TypeScript 與 Vue scripts 保留行為說明，不要求重複的 JSDoc 型別標記；受檢查的契約由 TypeScript annotations 描述。

```javascript
/**
 * Calculate the total number of packed items
 * @param {Array<Item>} items - Array of items to count
 * @returns {number} Total count of packed items
 */
function countPackedItems(items) {
  return items.filter((item) => item.packed).length;
}
```

**Inline Comments 行內註解**

僅用於複雜邏輯、臨時解法或待辦事項：

```javascript
// Calculate exponential moving average (α = 0.3)
const ema = currentValue * 0.3 + previousEma * 0.7;

// WORKAROUND: Safari requires explicit focus after 300ms delay
setTimeout(() => input.focus(), 300);

// TODO: Implement pagination when list exceeds 100 items
```

避免僅重述程式碼的註解。

Validation 驗證

- JSDoc：由 ESLint 強制執行（`eslint-plugin-jsdoc`）
- 區段分隔線：手動維持在 80 字元
- 檔案標頭與行內註解：Code Review

### 3.10 Accessibility (A11y) 無障礙設計

遵循 WCAG 2.1 Level AA 標準，確保應用程式對所有使用者（包括鍵盤使用者與螢幕閱讀器使用者）皆可訪問。

- **Keyboard Navigation 鍵盤導航**：
  - 所有互動元素（按鈕、連結、輸入框）必須可透過 `Tab` 鍵聚焦。
  - 非原生按鈕必須添加 `role="button"`、`tabindex="0"`，並實作 `@keydown.enter` 與 `@keydown.space`。
- **Focus Management 焦點管理**：
  - 隱藏的互動元素（如 Hover 才會出現的按鈕）在聚焦時必須顯示。
  - 關閉的列內操作區必須卸載或以其他方式移出鍵盤導覽；只有 opacity 不足夠。桌面 hover 控制聚焦時仍須顯示。
- **Semantic HTML & ARIA**：
  - 優先使用原生語意標籤。
  - 為沒有文字標籤的圖示按鈕添加 `aria-label`。
  - 使用 `aria-expanded` 與 `aria-controls` 標示折疊/展開狀態。
- **Focus Indicators 焦點指示**：
  - 所有可聚焦元素在聚焦狀態下必須有清晰的視覺回饋。

Validation 驗證

- 靜態檢查：`npm run lint` (透過 `eslint-plugin-vuejs-accessibility`)
- 手動測試：使用鍵盤 `Tab` 鍵遍歷所有功能，確認無焦點陷阱且所有功能皆可操作。

### 3.11 TypeScript Contracts and Checking TypeScript 契約與檢查

- `npm run typecheck` 執行應用範圍 guard、`vue-tsc --noEmit`、compile-only contracts 與故意錯誤的診斷 probes。Vite build 只轉譯而不檢查型別。
- 啟用 `strict`、`noUncheckedIndexedAccess` 與 `strictTemplates`。應用 project 使用瀏覽器 globals 與 `vite/client`，不注入 Node 或 Vitest globals。
- 全部應用模組與 Vue SFC scripts 均使用 TypeScript，`allowJs: false`；遷移 manifest 與暫時 lint override 已移除。永久 scope guard 拒絕 JS 模組、非 TS Vue scripts，以及未進入 compiler roots 的 source 檔（包含新增 declarations）。
- Runtime JS tests、Node 設定／scripts、locale JSON 與視覺資產保留原格式；這些不屬於 browser 應用 compiler project，也不代表應用仍在混用 JS／TS。
- TS 模組沿用既有命名 stem 並改為 `.ts`：類別／模型用 PascalCase，services、utilities、composables 與型別模組用 camelCase。Compile-only tests 放在 `tests/type-tests/`，以 owner stem 加 `.test.ts` 命名；Vitest 排除此目錄。
- 純型別依賴使用 `import type`。外部 JSON 與捕獲錯誤先視為 `unknown`，直到既有 runtime 檢查或正規化足以縮窄契約；TS 不能取代 storage validation。
- 不得用 `any`、`@ts-ignore`、`@ts-nocheck`、blanket module shims 或無依據 assertion 通過 gate。第三方邊界的狹窄例外需附理由；附說明的 `@ts-expect-error` 只用於負向型別測試。
- ESLint 對全部 TS／Vue 套用 TypeScript recommended rules，保留 Vue outer parser；TypeScript unused-variable rules 取代重疊 core rules。lint-staged 與 VSCode ESLint 包含 TS，應用中的 suppression comments 與 explicit any 會被拒絕。
- Composable 集合輸出為深唯讀，選取 ID 仍可寫入 `string | null`，computed 選取實體可能為 `undefined`。泛型 loader 保留 `T | null`，寫入成功與刷新失敗分別回報；分頁範圍 history 記錄受影響的實體與欄位，並以原子方式檢查衝突。
- `componentContracts.ts` 定義共用 action／event／draft 契約；runtime props 的 constructor、required、default 與 validator 保留，事件 tuple 保留可選第二個 baseline。儲存 callback 為 Promise，失敗可能回傳 null；App 的泛型 action runner 保留完整參數及回傳型別。
- `typedDraggable.ts` 只描述實際使用的 vuedraggable 4.1.0 API，以同一 runtime 元件提供依 list entity 型別化的 model、item slot 與 change payload；此具依據的第三方 assertion 不新增 wrapper，也不容許 any 擴散。`vueAttributes.d.ts` 僅補充 data attributes，沒有通用元件 shim。
- Facade 的 `useDraggableControls` 管理 vuedraggable 4.1.0 `_sortable` 邊界，在建構後及手勢前透過 Sortable `option()` API 重設長按移動門檻。它統一 native／fallback 的 DPR 差異，並在卸載時移除 listeners；升級相依套件時須重查此版本相關邊界與觸控微動測試。它也套用目前減少動態偏好的排序設定。
- Legacy 日期在元件 props／draft 中仍為 unknown；狹窄 DOM、RegExp 與 Date／比較操作的 assertion 保留原生轉換行為，不代表資料已驗證。唯讀範本的 baseline 複製 snapshot records 與 arrays 後傳入既有 DTO service 契約，保留相同欄位與比較內容。
- 依賴宣告限制：vue-i18n 升級至 11.4.22 後，以 `skipLibCheck: false` 重查仍回報其匯入 Vue 3.5.44 未提供的 `GenericComponentInstance`（TS2724），並新增 Firebase Firestore 宣告引用未提供的 `Temporal` namespace（TS2503）。保留 Vue base config 的 `skipLibCheck: true`：它略過全部 `.d.ts` 檔案的內部檢查，包含本地 declarations，並非只抑制這些 vendor 錯誤。應用 source、Vue templates 及 API 使用仍受檢查。Vue／i18n／Firebase 或 TypeScript library 升級時重新評估，這些宣告不相容修復後移除此例外。

### 3.12 Responsive Interaction Ownership 響應式互動責任

- `useDraggableControls` 在 `touchcancel` 時，於 vuedraggable 修改 model 前攔截 Sortable `onAdd`／`onRemove`／`onUpdate`，將 DOM 還原到原 parent／index，並讓 end 清理繼續執行。所有拖曳表面包含空的收合接收區都使用此 guard；正常 `touchend` 與滑鼠放置保留原 callback。清理時還原 callback 與 listener，升級套件時重查 callback 順序與 DOM 還原。
- `patches/sortablejs+1.14.0.patch` 在兩個套件入口的 `touchcancel`，以及 `touchend` 的下一個 task，清除 Sortable 遺留的點擊抑制旗標；安裝時先確認精確版本與套件解析位置，再由 `patch-package --error-on-fail` 套用。上游提供受支援修復時重新評估並移除，檢查正常放手的防誤點和所有拖曳表面後的首次點擊。上游討論：https://github.com/SortableJS/Sortable/pull/2365。
- Sidebar 擁有僅排序的待儲存清單 projection 與未完成儲存計數；App 在儲存或失敗復原後確認收尾。保留 props 的最新欄位與成員，刷新無法完成時保留已儲存預覽，待後續讀取後釋放。先前收尾不得清除後續待處理移動或進行中的手勢。
- 物品拖曳批次從完整來源／目標 baseline 推導 `expectedCategoryMembership`，包含隱藏物品與空接收區。`LocalStorageService.updateMultipleItems` 在 write lock 內、寫入前驗證受影響分類範圍與完整物品 ID 集合；不符時以 `conflict` 原子拒絕批次。一般名稱／打包批次不傳這個拖曳專用 option，保留欄位意圖合併。
- `useMasonryMotion` 僅觀測分類尺寸與直接子節點變動，將重排交給同一 Sortable 動畫 state manager；分類拖曳時交由原生 drag-over 動畫處理。分類內容與物品操作列以 `data-height-motion` 標示高度過渡的 owner；過渡時同欄卡片直接跟隨排版變化，換欄仍以動畫移動。不可在 wrapper 另加互搶的 transform transition。Resize、減少動態與卸載會清理所管理的 timer／transform；浮動預覽獨立處理。
- `useTouchLayout` 管理 Checklist 輸入能力訂閱與清理，Sidebar 寬度門檻獨立；Checklist 擁有一次展開的物品 ID，Category 轉送，Item 保留編輯／草稿狀態。不得持久化展開或複製 mutation handlers。當指標在另一個物品開始手勢時，Item 保留失焦的編輯畫面直到手勢結束，並透過既有儲存／失敗流程儲存，避免換行名稱在拖曳開始前移動按下的物品；放手後指標首次移動時，Item 僅在支援 hover 的裝置上為指標所在列恢復控制項。Category 擁有收合時使用的獨立空接收區，將新增轉交既有移動 handler，且隱藏或沒有物品拖曳時須停用該 Sortable。 接收區的 MutationObserver 將原生佔位轉為進度條下方的暫時視覺快照；原生 ghost 隱藏，observer 在卸載時清理，快照保留到收回動畫結束，且不參與儲存資料。
- 保留可用版面空間與輸入能力的產品區分：寬的觸控檢視可以多欄，混合裝置仍必須能以觸控開啟物品操作。不要只用裝置名稱或 viewport 寬度推斷 hover 能力。
- 兩個改名入口共用編輯器。編輯中接著執行其他操作時，維持先儲存再操作的順序與失敗草稿；僅展開操作區不得聚焦輸入框或讓物品名稱重新排版。點外關閉不可吞掉目標點擊；單純捲動不可觸發點外操作。
- `source/index.css` 的 `touch-target` 在窄／coarse／no-hover 檢視放大真實控制；scoped `inline-action` 屬於 Item。待買完成鈕內含較小視覺圖示；觸控 overflow 命令維持至少44px高。已批准的 scoped class 名稱列入 ESLint whitelist。
- `OverflowMenu` 的觸控物品／分類入口沒有個別底色，桌面 hover 時則依分類狀態顯示底色；Category 提供觸控可見性，Item 管理未完成與完成分類的整列 hover／展開回饋。支援滑鼠時，名稱 hover 使用相同的狀態對應控制項色彩。維持 44px 觸控命中區與鍵盤焦點可見。
- `Category` 管理較寬觸控版的物品間距；`Item` 與 `AddItemButton` 保持顯示／編輯字體和文字對齊一致，不移動加號或縮小觸控目標。 物品容器使用 flex gap 而非依 DOM 兄弟順序計算的 margin，讓空清單的原生佔位即使被 append 在 footer 後方，仍與放手後有相同的視覺間距。
- 觸控多欄容器使用 `contain: layout`，處理 Chromium 寬度變動時的重繪問題。調整此 containment 時，應一併檢查欄數隨寬度動態變化與 popup 定位。
- 列內操作區是非 modal button group，觸發器提供名稱與 expanded／controls 關係。依原因關閉：Escape 回焦、點外保留目的焦點、改名聚焦輸入框。
- `focusEditingInput` 管理編輯器 scrollport 幾何、暫態底部空間與清理；每個 scrollport 由一個啟用編輯器擁有。`useVisualViewport` 管理 modal viewport 訂閱。App 管理 modal 背景隔離與共用 body 捲動：它記錄 lock 前的 inline overflow 與右 padding，在隱藏 overflow 前補償量得的 scrollbar 寬度，並在最後一個 overlay 關閉後還原兩者；上層 dialog 優先於抽屜。手機抽屜視覺離場時設為 inert 並對輔助科技隱藏，焦點回到適當的啟用表面。Popup 透過 `positionDropdownWithinViewport` 共用定位；優先 portal 至最近的 modal 祖先，否則使用 `body`，以維持焦點與 inert 歸屬。

### 3.13 Data Source Scope and Persistence Evidence 資料來源範圍與持久化證據

- `usePackingLists` 接受 `DataService`；`useTemplates` 的第二個參數接受 `TemplateDataService`。預設仍使用 localStorage services。每個 composable 擁有自己的 service instance 與訂閱；切換來源時建立新 scope，不在帳戶之間共用可變 service。
- `ServiceEvents` 發布 `external-change`、`committed` 與 `persistence` events。History 只附於已提交的 mutation，不因後續 acknowledgement 重複記錄。Observer 失敗不得把成功的 storage 寫入變成表面上的 mutation 失敗。
- Mutation 與 history 保留來源的 baseline 檢查、write lock 與 transaction 邊界。範本讀取及套用使用同步 local view；不得在此介面內隱藏網路請求，也不能把鎖內範本驗證搬成 composable 提前讀取。
- `SaveReceipt` 識別單筆寫入，將本機 `persisted`/`unconfirmed` 證據與遠端 `not-applicable`/`pending`/`acknowledged`/`rejected`/`unconfirmed` 狀態分開。LocalStorage 寫入的 remote 為 `not-applicable`；只有畫面更新不能證明持久保存或雲端確認。
- Composable 的唯讀 `lastWrite` 只描述最近觀察到的寫入。它不是完整待寫入清冊、整體同步狀態，也不是清除帳戶資料的許可。未來 cloud adapter 必須另外建立實際 acknowledgement 與復原保證。
- Source disposal 解除訂閱與 observers，不刪除資料，也不取消已向原來源發出的寫入。延遲的讀寫結果、錯誤、loading 變更與 history callback 不得更新已 dispose 的 scope；重複 dispose 必須安全。
- 被忽略的 `plans/` 草稿與討論原型不屬於正式 ESLint/Prettier 掃描範圍。其工具維持隔離；這項排除不放寬應用 source 或受追蹤 tests 的規則。

### 3.14 Firebase Development Boundary Firebase 開發邊界

- `firebaseClient.ts` 只有在 `import.meta.env.DEV` 且 `VITE_FIREBASE_ENABLED=true` 時才延遲建立具名稱的 app；production build 不得啟用帳戶預覽。缺漏或矛盾設定一律拒絕使用，錯誤訊息不暴露設定值。
- `.env.example` 說明公開的 Firebase Web 識別值；實際本機值保存在被忽略的 `.env.local`。不得把服務帳戶金鑰、CLI token 或管理憑證放入前端可見的 `VITE_*` 變數。
- `authService.ts` 以 `browserLocalPersistence` 與 auth-state 訂閱將登入交給 SDK。不要新增密碼儲存、自製 token refresh 引擎或固定閒置期限。專用的 `packingListEmailForSignIn` localStorage 項目只在 SDK 成功寄送連結後寫入，並透過 `getPendingEmail()` 提供同瀏覽器 callback 完成使用。Email link 成功完成後只移除相符的待登入地址，保留另一地址較新的要求；成功登出清除該項目，Google 登入則不會消耗它。捕捉被拒絕的儲存讀取／寫入／移除，保留手動輸入後備。不得持久化 action code／token，也不得從 URL 參數或目前使用者推導收件 Email；成功完成或明確取消 callback 後才移除已使用的登入參數。
- 將明確登入意圖與 auth-state 觀測分開：主動發起的 Google／手動 Email 完成成功後關閉帳戶 dialog；帶有快取收件 Email 且未登入不同帳戶的 callback 則不開啟 dialog 即嘗試完成。快取缺漏或自動錯誤時，開啟既有手動表單。恢復工作階段及其他分頁通知不得自動開啟帳戶 UI，也不得關閉明確開啟的帳戶檢視；在不改外觀或訪客來源下，驗證延遲非同步結果與失敗路徑。
- 對尚未完成且已登入的 callback 採漸進揭露：先顯示既有身分與明確的繼續使用／使用連結選擇，再渲染收件者輸入或重新寄送控制。繼續使用只捨棄 callback 並關閉 dialog；選擇連結才展開並聚焦既有收件者表單，且保留工作階段切換同意。不得改變相符快取的自動完成或未登入後備流程。
- 防禦性解析 callback URL：錯誤編碼或不完整 action 欄位必須產生可復原的無效連結狀態，不得在 mount 期間拋出錯誤。收件 Email 不放入 URL，也不得從目前帳戶推測。收件地址與已登入帳戶不同時，必須先明確同意切換工作階段，才呼叫 SDK 完成登入；取消會移除 callback 參數而不登出。Firebase 仍驗證 action code、收件者、過期、重複使用與供應商／帳戶連結。
- 保留 `index.html` 中資源載入前的 `no-referrer` meta policy，以及 `vercel.json` 全路徑的 `Referrer-Policy: no-referrer` 回應 header。驗證 callback 頁面後續實際要求未帶 Referer header；這不會向目的伺服器隱藏初始 URL，也不能證明尚未部署的 header 已在線上生效。
- 防止過時要求回饋及待登入 Email 快取變更覆蓋較新操作、登出、unmount 與被取代的 auth-state 觀測。序列化 observer 驅動的帳戶清理並阻擋過時延續，同時允許目前主動登入在自己預期的 observer 通知後完成。不得實作自製 token 驗證，也不得將前端同意 UI 宣稱為伺服器授權邊界。
- 帳戶 UI 顯示身分、對應的儲存或預覽提示及登出。正式版維持訪客模式。
- 由 SDK observer 發布側欄帳戶狀態，明確區分恢復中、已登出、已登入與不可用。使用身分／大頭貼，不加勾選徽章或重複已登入文字，並保留可及身分與狀態屬性；不得從按鈕點擊推定已登入，也不得把 observer 錯誤當成已確認的訪客身分。寄信的可寄送／寄送中／已寄出狀態與 auth state 分開追蹤，只有目前 SDK 要求成功後才發布已寄出，並維持明確的重新寄送／更改地址操作。停用已寄出的主要操作；更改地址只重設 UI 狀態／焦點，不清除已接受的 SDK 待登入 Email 快取。重新寄送失敗時保留最後接受的收件者／已寄出狀態，並提供重試。
- 保留訪客 localStorage 和草稿。在開發用清單預覽中，`accountSession.ts` 將 demo Auth 使用者綁定至 localStorage 中按專案區分的擁有者。必須具備 Web Locks 與 IndexedDB。沿用同一 app 與 loopback Firestore emulator，使用 SDK 的多分頁持久快取。歸屬不明時阻擋存取，包含仍有殘留資料卻缺少擁有者的情況。
- 跨分頁依序處理工作階段變更。點擊前先為 Google 登入保留操作權，讓點擊直接開啟 popup。統一協調自動與手動完成 Email link 登入及登出。保留受阻的 callback，不將驗證碼寫入日誌或儲存空間。 Email callback 需要已被占用的 Auth 鎖時，可以通知其他分頁釋放閒置的 Google 預留。已啟動的登入操作仍會持有同一把獨占鎖直到結束。
- 解除擁有者綁定前，檢查各分頁草稿與未決記錄，等待 SDK 寫入結束，停止各分頁讀取與用戶端，再次檢查並清除 Firestore 持久快取。逾時或中斷均不得強制捨棄資料。隱藏已停用的帳戶並拒絕過時回呼。清除快取不保證安全抹除。
- `accountChecklistRepository.ts` 驗證文件路徑與寫入內容。每筆寫入綁定原始 UID、工作階段世代與目標，只更新編輯欄位。Firestore Rules 限制只有擁有者可存取，驗證文件結構與可編輯欄位，一般子文件寫入時要求清單有效，建立物品時要求所屬分類存在且未刪除，並禁止硬刪除。筆數上限與日期先後由編輯器檢查。
- `guestImportSource.ts` 透過共用儲存鎖擷取已保存的訪客資料，並持久保留待處理來源給單一 UID。伺服器確認後，透過同一把鎖比對原始來源，只移除相符的清單與所屬資料。相同來源版本與帳戶對應穩定的目的 ID。`guestImportPublisher.ts` 以有界段落執行線上交易，並在同一交易建立 active root、將帶入標記為已發布。限擁有者的 Rules 會隱藏保留匯入路徑的暫存明細。看到已發布標記時重試不會改寫帳戶後續編輯。傳送綁定目前帳戶工作階段，Auth 還原不會觸發新訪客快照。 `guestImportAttempts.ts` 的 Email 請求快照最多可使用 24 小時。預覽啟動會清理過期紀錄。移交後，從其他請求移除已不在本機的來源與所屬資料，保留仍在本機的版本。保存待處理 Email 快照前，在同一把儲存鎖內重新核對當前訪客資料。
- 分別追蹤摘要和所選清單明細的完整性。用伺服器支援的快照確認涵蓋範圍，獨立追蹤待送與確認。明細另要求所有物品的所屬分類均已載入。不得從部分查詢結果推定資料不存在。
- 在 `accountRecovery.ts` 中先將輸入提交至 IndexedDB，才交給 SDK 寫入。分開保留建立操作與獨立欄位。同一交易只取代同一擁有者與目標的重疊更新欄位，跨分頁時其他欄位仍保留原 token。Firestore 負責傳送。個別寫入的 promise 只能結算相符的 token。值相同或佇列已清空均無法證明單筆成功。保留不明結果供核對，只有遭拒的寫入可明確重送。
- Emulator 模式必須設定 `VITE_FIREBASE_USE_EMULATORS=true`、使用 `demo-*` 專案及固定的 loopback Auth／Firestore 端點。`.firebaserc` 預設為 `demo-packinglist-p2`；`scripts/testFirebase.js` 拒絕非預期的專案或端點。測試不得靜默回退至真實服務。只有此受防護的 demo 模式，Auth 才使用 `disableWarnings: true`，避免 SDK 底部 banner 遮住最底部帳戶控制；另外以明確的 console warning 標示 emulator 使用中。真雲端模式不套用此抑制。
- `firebase.json` 只設定 Firestore 規則與本機 emulators，不含 Firebase Hosting。部署仍需另行授權並明確指定專案；執行本機測試不代表批准雲端規則部署或費用設定變更。
- Firebase Web SDK 12.19.0 與限定範圍的 app／compat overrides 保留 Node 24.10 相容性。`@firebase/rules-unit-testing` 5.0.2 是僅限開發測試的依賴。針對 cross-spawn 與 vue-i18n 的更新不代表 npm audit 已無問題；剩餘 Firebase／gRPC 及開發工具 advisories 仍需按範圍評估，並在交付前明確接受殘餘風險。

### 3.15 Scoped Account UI Adoption 帳戶 UI 的限定採用範圍

- 帳戶流程透過 `source/components/AppDialog.vue` 使用真實 `reka-ui` 2.12.0 runtime。將 dialog 焦點圈限、portal 分層、語意 title／description、Escape 與點外關閉交給其 primitives；明確保留專案的受控顯示、viewport 與回焦整合。
- `AccountDialog.vue` 將 [shadcn-vue login-03 source](https://www.shadcn-vue.com/r/styles/new-york-v4/login-03.json) 與 [Dialog source 模式](https://www.shadcn-vue.com/docs/components/dialog) 調整至既有 Vue、Tailwind 3、語意色彩及本地化。這些是專案自有的調整後 source 檔案，不是 React 元件，也不是新的全域樣式系統。
- 複製或調整 substantial source 時，在元件 header 保留上游來源 reference，並隨 source 保留 `source/assets/auth/shadcn-license.txt`；shadcn-vue 使用 [MIT 授權](https://github.com/unovue/shadcn-vue/blob/dev/LICENSE)。不得把獨立擁有的 Google 品牌圖樣列為此授權的一部分；其來源與替換規則記錄於 `assets.md`。
- 只有帳戶 UI 使用此 wrapper。清單及範本控制沿用既有 dialog 實作。將 wrapper 用於其他地方時，需另外評估行為變更並提供相關回歸證據。
- 保留 Sidebar 最底部的帳戶入口與分隔線，讓圖示及標籤 slot 對齊既有輔助控制，並維持收合 rail 與手機抽屜可操作。編輯時不得重排既有 Tailwind class 字串。
- `AccountAvatar.vue` 渲染既有 Firebase auth observer 提供的執行期個人資料，不是 curated bundled asset 或新的個人資料 API。優先使用 Firebase user 圖片，缺漏時使用 Google provider 圖片，並沿用帳戶／App／Sidebar event 路徑傳遞選定 URL，不新增 observer 或 scopes。只允許 HTTPS 圖片 URL；保留裝飾性空 alt、`referrerpolicy="no-referrer"`、固定幾何、圖片錯誤時的帳戶圖示後備，以及來源變更時重設後備。恢復中／已登出／不可用狀態清空圖片，並保留旁邊可存取的身分文字；不需要依賴或資產庫遷移。
- UI primitives 不負責登入、信件送達、工作階段持久化、Firestore 存取或帳戶資料清理。這些契約保留在 Firebase services 與帳戶 state，並分別驗證 modal 整合及實際登入／資料流程；安裝 Reka 不代表整合流程已通過。

## 4. Git Hooks (Husky) Git 勾子

- Purpose 目的：在提交前強制執行品質檢查。
- How 做法：pre-commit 透過 lint-staged 只檢查與格式化「已暫存」的檔案。
- Where 位置：`.husky/pre-commit`、`.lintstagedrc.json`、`package.json`（"prepare": "husky"）。
- Test 測試：先暫存檔案後執行 `npx lint-staged`，或直接嘗試 `git commit`。

## 5. Development Workflow 開發流程

- 全域格式化：`npm run format`
- 稽核檢查：`npm run lint`
- 自動修正：`npm run lint:fix`
- 驗證（lint + format 檢查）：`npm run validate`
- 檢查應用型別與 checker contracts：`npm run typecheck`
- Pre-commit：對已暫存檔案自動執行 lint-staged
- GitHub Actions 在 pull request 與 push 到 `main` 時，於 macOS 與 Windows 執行 `npm run verify:feature`，並於 Linux 測試容器執行核心 smoke；參見 `.github/workflows/test.yml`。
- 維護 `docker/Dockerfile` 固定的 image digest 時，須一併維護 `docker/test-entrypoint.sh` 的 Playwright 版本與 lockfile；升級時驗證兩種支援架構並重跑容器檢查。

## 6. Editor Integration (VS Code) 編輯器整合

- 儲存時格式化（Prettier 為預設格式器）
- 儲存時啟用 ESLint 修正（explicit）
- Tailwind 類別 Regex 支援以改善 IntelliSense
- 設定來源：`.vscode/settings.json`

## 7. Exceptions & Overrides 例外與覆寫

- 優先調整設定檔以反映期望行為
- 若需個案例外，請縮小影響範圍並附上理由，例如：
  `// eslint-disable-next-line <rule> -- 說明原因`

## 8. Maintenance 維護

- 當設定變更時，請同步更新本文件之摘要
- 以設定檔為最終準則；本文著重原則與使用方式

## 9. Future Considerations 未來考量

- 依已觀察到的缺口、維護成本及相容性評估可選工具，不使用固定規模門檻：
  - `eslint-plugin-unicorn`：挑選能防止反覆問題且不產生過多噪音的規則。
  - `stylelint`：當 CSS 或 Vue style 缺陷需要專屬檢查時評估。
  - `eslint-plugin-i18n-json`：針對尚未涵蓋的本地化風險評估；現有測試已檢查語系 key 一致性。
