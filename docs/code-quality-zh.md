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
- 全部應用模組與 16 個 SFC scripts 均使用 TypeScript，`allowJs: false`；遷移 manifest 與暫時 lint override 已移除。永久 scope guard 拒絕 JS 模組、非 TS Vue scripts，以及未進入 compiler roots 的 source 檔（包含新增 declarations）。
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
- 已接受的依賴限制：沿用 Vue base config 的 `skipLibCheck: true`，因 vue-i18n 11.4.16 匯入 Vue 3.5.44 未提供的 `GenericComponentInstance`（TS2724）。此設定略過 `.d.ts` 內部檢查，包含本地 declarations；應用／模板程式與 API 使用仍受檢查。Vue／i18n 升級時重新評估，宣告不相容修復後移除此例外。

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
