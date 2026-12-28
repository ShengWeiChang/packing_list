# Packing List App - Product Specification

## 1. Project Overview

### Product Description

A web application that helps users manage travel packing. It supports category management, progress tracking, and a responsive user experience.

## 2. Definitions

Checklist, Category, and Item are the three core data entities of the app. Below are concise definitions, common fields, and examples:

- Checklist
  - Description: A packing list container for a trip that includes trip info and its associated categories and items.
  - Properties:
    - id: string (unique identifier)
    - name: string (checklist name)
    - startDate: string (start date, ISO format)
    - endDate: string (end date, ISO format)
    - order: number (display/sort priority, default: 0)
  - Example: { id: "c1", name: "Tokyo Trip", startDate: "2025-12-01", endDate: "2025-12-07", order: 0 }

- Category
  - Description: A grouping/label for items within a checklist (e.g., clothing, toiletries).
  - Properties:
    - id: string (unique identifier)
    - name: string (category name)
    - checklistId: string (owning checklist ID)
    - order: number (display/sort priority, default 0)
  - Example: { id: "cat-travel-clothes", name: "Clothing", checklistId: "c1", order: 0 }

- Item
  - Description: A single item entry in a checklist, with quantity and packing status; can be reordered or moved between categories.
  - Properties:
    - id: string (unique identifier)
    - name: string (item name)
    - quantity: number (quantity)
    - categoryId: string (owning category ID)
    - isPacked: boolean (packed status)
    - checklistId: string (owning checklist ID)
    - order: number (display/sort priority, default 0)
  - Example: { id: "item-01", name: "T-shirt", quantity: 3, categoryId: "cat-travel-clothes", isPacked: false, checklistId: "c1", order: 10 }

## 3. Technology Stack

### Frontend

- Framework: Vue.js 3 (Composition API)
- Build Tool: Vite 8.3.5
- CSS Framework: Tailwind CSS 3.4.17
- Internationalization: Vue I18n 11.4.22
- Drag and Drop: vuedraggable 4.1.0 with a local SortableJS 1.14.0 touch-completion patch
- Icon System: `@lucide/vue` through the local `AppIcon` adapter; semantic names, size slots, and accessibility modes remain project-owned
- Account UI: Reka UI 2.12.0 Dialog primitives with project-owned Vue source adapted from shadcn-vue login/dialog patterns; adoption is limited to the development account flow.
- Additional Tools: PostCSS, Autoprefixer

### Data Storage

- MVP: Browser localStorage
- Development preview: Firebase Web SDK 12.19.0 with Firebase Authentication and an optional Firestore Emulator preview.

### Deployment

- Platform: Vercel (recommended for Vite projects)
- Configuration: `vercel.json` for SPA routing and caching
- Build Command: `npm run build`
- Output Directory: `dist/`
- Auto-deployment: Triggered on git push to main branch

### Build & Development Tools

- Dev Server: Vite dev server with HMR
- CSS Processing: PostCSS with Tailwind CSS
- Module Bundling: Vite with ES modules
- Type Checking: TypeScript 6.0.3 / vue-tsc 3.3.13, typescript-eslint 8.72.1, @vue/tsconfig 0.9.1; `npm run typecheck` runs before runtime tests in the shared feature/CI gate.
- Type Boundary: All application modules and Vue SFC scripts/templates use strict TypeScript with `allowJs: false`. A permanent compiler-root guard prevents new JS or omitted source files without migration allowances. Component actions, baselines, event tuples and drag slots are checked. Runtime tests and Node tools remain JS; localStorage runtime validation remains required.
- Declaration Compatibility: `skipLibCheck: true` remains necessary for the vue-i18n 11.4.22 / Vue 3.5.44 TS2724 mismatch and Firebase Firestore declarations referencing the unavailable `Temporal` namespace (TS2503); app/template code and API usage remain checked. See the Code Quality Guide for the limitation and re-evaluation rule.

## 4. Implemented Features

### Core Functionality

#### Account Sign-In (Development Preview)

- Availability: The Sidebar account entry and `AccountDialog.vue` require Vite development mode and `VITE_FIREBASE_ENABLED=true`. Production builds retain the existing guest experience, even if that variable is set.
- Scope: In development, the account view shows the confirmed identity and Sign out. With `VITE_FIREBASE_ACCOUNT_PREVIEW=true` and the demo emulators enabled, a signed-in user can create blank account checklists, select them, and rename them. With the checklist preview flag off, sign-in continues to use the local guest source.
- Authentication: Google opens a popup; Email link sends a sign-in link. Only after the SDK confirms sending, a dedicated localStorage entry remembers the receiving email on that browser/origin. A valid callback with that cached email completes automatically without opening a dialog when no different account is signed in; another browser, missing/blocked storage, or a failed automatic attempt uses the existing manual receiving-email form. Sending a link is not a successful sign-in.
- Callback context and consent: A link opened in another browser/profile may need the receiving email even when that browser already has a signed-in account. Show the current account and require explicit confirmation before a different receiving address replaces its session; automatic completion must not silently switch accounts. Cancelling link sign-in removes its callback parameters and preserves the existing session and guest data.
- Signed-in callback choice: When a callback cannot safely complete automatically and an account is already signed in, first show the current identity with Continue with current account and Use this email link, without an email field or resend action. Continuing removes the callback and returns to the main view without changing authentication or guest data; using the link reveals and focuses the receiving-email form, with different-account consent still required. Matching cached-email automatic completion and signed-out fallback remain unchanged.
- Callback validation: Safely reject malformed or incomplete action URLs without crashing account initialization. Local parsing and confirmation do not verify ownership, expiry, reuse, or account linking; the native Firebase SDK remains responsible for those checks. Stale request completions and superseded auth observers must not publish old session or feedback state.
- Callback referrer privacy: An early `no-referrer` meta policy and the configured Vercel `Referrer-Policy: no-referrer` response header prevent callback URL parameters from being sent as referrers on subsequent requests. The header configuration requires deployment; local verification does not prove the live Vercel policy.
- Sidebar state: The account footer follows the Firebase auth-state observer: restoring while unresolved, Sign in after a confirmed signed-out result, identity and avatar after a signed-in result, without a check badge or repeated signed-in line, and an unavailable state if status cannot be confirmed. An unavailable result is not silently displayed as signed out.
- Profile image: `AccountAvatar.vue` is shared by the Sidebar account footer and signed-in account view. Prefer Firebase `User.photoURL`, falling back to the Google provider profile URL when absent, without extra API scopes, profile-fetch integration, or dependencies. Render only HTTPS images with decorative empty alt text, `no-referrer`, and a fixed-size frame; use the existing account icon when absent, invalid, or failed, and reset the failed-image fallback when the source changes. The existing auth observer passes the photo URL through App to Sidebar and clears it while restoring, signed out, or unavailable; name/email text and footer geometry remain unchanged.
- Email feedback: The send action visibly progresses from ready to sending to sent only after successful SDK completion. The sent main action is disabled; separate Resend link and Change email actions remain explicit. Changing email returns the form to ready and focuses the address without invalidating an accepted pending-email cache. A failed resend preserves the prior accepted recipient/sent state and permits retry without claiming the new request succeeded. Sending a link still does not mean the user is signed in.
- Login return: Successful Google login or manually completed Email link login initiated in this view closes the account dialog and returns to the main view. Restoring a session or receiving another tab’s auth-state change does not automatically open the dialog or close an account view the user explicitly opened. The existing appearance and guest data scope remain unchanged.
- Pending-email privacy: This convenience entry contains only the receiving email, not the one-time action code or an auth token. Successful Email link completion clears a matching pending address while preserving a newer request for another address; successful logout clears the entry. Google login does not consume an outstanding email-link request. Cache access and cleanup failures do not fail authentication, and unavailable cache falls back to manual entry. Never take the receiving email from URL parameters or infer it from the currently signed-in user; Firebase still verifies the link and recipient.
- Session: The Firebase SDK uses `browserLocalPersistence` and restores the current user through its auth-state observer. There is no application inactivity timer or fixed session-duration guarantee; provider revocation, browser storage removal, and SDK policies still apply.
- Interaction: The account entry sits at the very bottom of the Sidebar, below template, theme, and language controls, with a horizontal divider above it and its icon aligned to their utility slot. `AccountDialog.vue` uses the local `AppDialog.vue` wrapper backed by real Reka Dialog primitives; the login layout adapts shadcn-vue source to project colors and spacing. Reka supplies modal focus, portal, and dismissal behavior; App retains background/drawer precedence and viewport integration, while Firebase services own authentication. Account text is provided in all seven supported locales.
- Scope and provenance: This is a login-only UI adoption, not a migration of existing checklist, template, overflow-menu, or other dialog components. It adds neither React nor a Tailwind upgrade. `AccountDialog.vue` records its shadcn-vue login-03 source and adaptations, and `source/assets/auth/shadcn-license.txt` retains the upstream MIT notice; preserve both with adapted source. Google branding remains governed separately by `assets.md`.
- Setup and evidence: See the Firebase development preview section in `testing-guide.md`. Emulator results do not establish real Google OAuth, email delivery, deployed cloud rules, or physical-device behavior.

#### Account Checklists (Development Preview)

- Sign-in opens a separate workspace for the current account. After sign-out, guest mode shows the checklists still saved in this browser. Guest templates stay in this browser. The checklist and template workflows below describe guest mode. Account mode excludes templates, deletion, manual copying, moving, reordering, batch actions and undo/redo.
- The sign-in dialog explains that signing in moves saved guest checklists from this browser to the current account. A successfully moved checklist leaves guest mode and stays in the destination account. A later account on the same browser can move newly created guest checklists. Existing account checklists, including same-name checklists and later edits, remain in place. A restored session resumes its own pending transfers. An email link opened in another browser can sign in there without transferring the original browser’s guest data.
- An imported checklist appears only after it is complete. Existing account checklists remain available during the transfer. Cleanup removes only the saved guest version confirmed by the server. Interrupted, rejected, changed or otherwise unsafe sources remain recoverable. Another account cannot claim a pending transfer.
- Account and guest checklists share the title, date range, category cards and item rows. Select the title or dates to edit them. Both dates are required and the end must be on or after the start. Use the same add buttons to enter category and item names inline. The quantity buttons adjust the count from 1 to 999. At 1, decrement is disabled.
- An item can be unpacked, packed or marked To Buy. Packing clears To Buy and marking To Buy clears packing. Marking an item bought only clears To Buy, leaving it unpacked.
- The editor limits additions to 20 visible categories per checklist and 25 visible items per category. At the limit it shows a notice, keeps the input and blocks only the affected addition. Partial views or concurrent edits can exceed these limits. All records are retained.
- When Firestore is offline, edit loaded records or add under known parents. A partial view warns of possible omissions. Items awaiting their category show their name and quantity. Missing data cannot establish an empty or fully packed checklist. Synced summaries do not guarantee complete details.
- With browser storage intact and the app available, the same account can reload cached data and submitted changes while Firestore is offline. The SDK resumes delivery on reconnection. Unsubmitted drafts can be lost on reload. The preview does not provide offline app startup. Routine edits sync in the background without individual sync messages. Notices that need attention appear at the bottom without moving the checklist.
- A rejected write exposes the submitted values for review, correction where editable, retry or discard. A lost acknowledgement after reload can leave the result unknown even after delivery ends. Check the checklist before removing that local record. Removal does not undo a write. Pending writes cannot be discarded.
- Resolve drafts and outstanding changes across tabs before signing out or switching accounts. If ownership or cleanup cannot be verified, account access or switching is blocked. A blocked email link can be tried again while valid. Clearing the old session before link completion means a failed new sign-in can leave the browser signed out. If an external sign-in changes the identity, re-enter the original account email and explicitly confirm before redeeming a link.

#### Checklist Management

- Purpose: Let users manage multiple packing lists and create a new list for each trip.
- Key features:
  - Create checklist: Always open a source dialog offering an empty checklist, a personal template, or a recommended list.
    - Empty source: Create only the checklist without categories or items.
    - Seeded sources: Generate fresh category/item IDs, remap item `categoryId`, and reset packed/pending state.
    - Source-aware name: Default to `New Checklist (Empty)` for an empty source or `New Checklist ({name})` for a template or recommended list; truncate the source name to keep the complete name within 100 characters.
  - Edit checklist: Edit `name`.
  - Date Editing:
    - Uses native HTML5 date input for reliability; editing labels identify the start and end dates.
    - Bidirectional protection: Changing start date updates end date if end < start. Changing end date updates it to start date if end < start.
    - Date display includes the year once for a same-year range and on both endpoints for a cross-year range (for example, `Nov 26, 2025 - Jan 5, 2026`).
  - Copy checklist: Duplicate an existing checklist with all its categories and items.
  - Delete checklist: Cascade delete all categories and items under the checklist.
  - Reorder checklists: Drag to update `order` (starting at 0); persists and remains after reload.
  - Reload selection: Reload restores the last opened checklist. If that checklist no longer exists, it selects the sidebar's top checklist (the highest `order`).
  - Switch checklist: Load that checklist's categories and items, sorted by `order`.
- Flow:
  - Create checklist → add categories/items → edit info → copy/delete → reorder → switch checklists.
- Validation:
  - After create:
    - Empty checklists contain no categories or items; seeded checklists contain isolated source snapshots.
    - Each generated category/item belongs to the new checklist; item category references are valid and runtime state is reset.
    - The default name identifies the selected source so an accidental selection remains recognizable.
    - localStorage (key: `packingListApp`) contains the new data; persists after reload.
  - Edit: UI updates immediately and persists; dates are `YYYY-MM-DD`.
  - Copy: Duplicated checklist appears right after the original with a suffix in the language active when the copy starts; all categories and items are duplicated with new IDs.
  - Delete: Checklist, categories, and items are all removed from localStorage; UI switches to another list or empty state.
  - Reorder: Drag checklists in sidebar to reorder; `order` values update continuously from 0; persists after reload.
  - Reload selection: Reload opens the last opened checklist; an unavailable saved checklist safely falls back to the sidebar's top checklist (highest `order`).
  - Switch: Categories/items load sorted by `order`; progress bar reflects the current checklist.

#### Personal Template Management

- Purpose: Let users reuse their own category and item structures without mixing templates with active checklists.
- Key features:
  - Save as template: The checklist overflow menu opens a naming dialog and creates a new template snapshot.
  - Create checklist: The personal-template source remains visible and disabled with an empty-state message when no templates exist.
  - Manage templates: The Sidebar template menu opens the selected template in the editor, where users rename or delete it.
  - Edit template: Opens an isolated in-memory editor for the template's name, categories, items, quantities, and order.
  - Save changes: The `Save changes to template` action or the save-and-switch choice updates template storage; cancel leaves the stored template unchanged.
  - Navigation: An unchanged draft switches directly; a changed draft offers save and switch, discard and switch, or continue editing. The editing toolbar stays visible while scrolling.
  - Copy-on-use: Creating a checklist from a template generates new checklist, category, and item IDs and resets runtime packed/pending state.
- Persistence:
  - Templates use the independent localStorage key `packingListTemplates`.
  - Active checklists remain under `packingListApp`; opening or editing a template does not add an active checklist.
  - Template snapshots contain `name`, `order`, categories, and items, but omit checklist runtime fields such as `checklistId`, `isPacked`, and `isPending`.
- Interaction rules:
  - `Save as Template` always creates a new template; updating an existing template is performed through the template editor.
  - The template and language menus share the same Sidebar dropdown dimensions and relative positioning and close on outside click.
  - Template edit mode hides checklist dates and checklist-level overflow actions to avoid ambiguous destructive actions.
- Validation:
  - Saving, renaming, editing, and deleting persist after reload.
  - Applying one template multiple times produces independent IDs and does not mutate the source template.
  - Opening, canceling, or saving template edits does not modify `packingListApp`.

#### Recommended Lists

- Purpose: Provide curated, read-only starting lists for common trip types without mixing them with personal templates.
- Included recommended lists: General Travel, Business Trip, Hot-Weather Travel, and Cold-Weather Travel.
- Data design:
  - Locale-independent definitions contain stable recommended list/category/item IDs and membership.
  - Content files for all seven supported locales contain display names and descriptions only.
  - Reused item IDs allow multiple recommended lists to reference one translated item without duplicating membership rules.
  - Every recommended list covers documents, payment, core clothing, personal care, health, electronics, and travel essentials; it then adds purpose- or climate-specific items instead of activity-specific equipment.
  - The Hot-Weather Travel description explicitly includes island and beach destinations in addition to heat, humidity, and strong sun.
- Interaction rules:
  - Recommended lists appear only in the new-checklist dialog and cannot be renamed, edited, deleted, or reordered.
  - Hot-Weather Travel groups sun care items under Personal Care.
  - Selecting a recommended list creates an ordinary editable checklist; later edits never change the bundled source.
  - Switching locale changes recommended list choices in the dialog but does not translate already-created checklist snapshots.
- Persistence:
  - Recommended Lists ship with the application and use no localStorage key.
  - Only the resulting checklist snapshot is written to `packingListApp`.
- Validation:
  - Every recommended list resolves localized categories/items with valid references.
  - Repeated application produces independent runtime IDs and resets packed/pending state.

#### Category Management

- Purpose: Organize items within a checklist to improve browsing and management.
- Key features:
  - Add category: Appends to the end, `order = current max order + 1`.
  - Rename category: Inline edit and persist on save/blur.
  - Delete category: Cascade delete all items under it.
  - Reorder categories: Drag to update `order` (starting at 0); persists and remains after reload.
  - Progress display: Calculate completion percentage based on `isPacked` of items within the category.
  - Pack/unpack all: A checkbox to the left of the category title reflects unchecked, mixed, and checked states and updates every item in one atomic storage operation.
  - Category Collapse: Click the arrow button next to the category title to collapse/expand the item list. Title and progress bar remain visible when collapsed to improve browsing efficiency for long lists. A collapsed card accepts external items at the complete category end and stays collapsed; counts and progress update through the existing move/save flow. While hovering, a passive one-item preview temporarily expands below progress; leaving or dropping retracts it with a height transition, while the collapsed contents remain hidden.
- Flow:
  - Add → rename → delete → drag to reorder → collapse/expand.
- Validation:
  - After add: Category `order` is last; localStorage updates; order persists after reload.
  - After delete: Its items disappear from UI and localStorage.
  - After drag: Each category `order` is continuous from 0; order persists after reload.
  - Progress: Completed/total syncs with item check/uncheck.
  - Pack/unpack all: Empty categories disable the checkbox; a mixed category packs all on the next check; one undo restores each item's prior packed/pending state.
  - Collapse functionality: Item list expands/collapses smoothly on click; title and progress bar remain visible in collapsed state.

#### Item Management

- Purpose: Manage individual item entries in a checklist, supporting create/edit/delete, toggle packing, and drag reorder/move; updates progress in real time.
- Key features:
  - Create item: In a specified category, `isPacked=false`, `order = max order of that category + 1`.
  - Edit item: Tap/click the name to edit inline; the explicit Edit name action uses the same editor. Enter confirms, Escape cancels, and existing blur/IME and failed-draft handling remain. Dragging another item explicitly blurs the active name editor, saving changes or keeping a failed draft visible.
  - Design rationale: The name is a direct shortcut for frequent renaming; the explicit Edit name action makes that capability discoverable. Both entry points share the same editing and save behavior.
  - Touch actions: Visible category collapse and ellipsis controls and the item ellipsis remain available on touch layouts; their appearance is icon-only without individual backgrounds. An expanded item is highlighted as one row: gray in an incomplete category, light green in a completed category. The pending action uses a dark orange checked clipboard when selected and a plain clipboard otherwise. The item ellipsis directly opens a full-width region below the main row containing quantity, pending, Edit name, copy, and delete. It stays open during editing; other actions first save the name and wait for success. Opening it does not focus an input or change the name width/wrapping. Opening and closing animate height to push subsequent items continuously; reduced motion makes this immediate, and closing controls become inert during the transition.
  - Expansion: One item per Checklist view; outside clicks close it without swallowing that click. Internal quick actions stay open; Escape from the region returns focus to its trigger. Category collapse, hidden/removed items and checklist switches clear invalid expansion.
  - Quantity: Minimum 1; at 1 the decrement action becomes delete. Collapsed touch rows show a quantity summary only above 1 and retain an active pending indicator in a consistent column.
  - Desktop actions: Preserve mouse hover quick controls and the short management popup; highlight the entire item row in gray or light green according to category completion, with a gray or green background under the hovered button to match the category. Category/checklist ellipses retain their anchored command menus; on touch layouts each command has at least a 44px target and 16px text. The category arrow controls category visibility. Hovering category or item names uses the same gray/green control-hover colors as the arrow and ellipsis; touch views retain transparent icon controls.
  - Edit Mode:
    - Uses `box-shadow` instead of `border-bottom` to avoid layout shifts.
    - Input field styling matches display text exactly (font size, line height, padding) to ensure seamless toggle.
    - Entering edit mode focuses with scroll prevention and selects the full name; a newly created item enters this state automatically. The real scrollport keeps the input inside the visual viewport with a 28px comfort buffer that yields in short views; temporary bottom space is restored on cleanup. Native keyboard comfort still requires device testing.
  - UI Improvements:
    - Touch item/category checkbox labels and core action controls provide real 44×44 CSS px hit areas while retaining compact icons; desktop controls retain their existing density.
    - At the default root size, New Item text aligns with item text and its plus with the checkbox center; touch layouts maintain this alignment when the root font size changes. At touch-safe widths of 768px or more, item display, editor and New Item text use 18px at the default root size; single-line rows have approximately 48px pitch while retaining 44px targets.
  - Toggle status: Toggling `isPacked` immediately updates category and checklist progress; preserves `order`.
  - Dragging:
    - Same category: After reorder, rewrite `order` sequentially (0-based).
    - Cross category: Update target item’s `categoryId` and `order`, and adjust both source and target categories’ other items to keep `order` continuous.
- Flow:
  - Add → edit → check/uncheck → delete or drag to reorder/move.
- Validation:
  - After add: Item `order` is last, `isPacked=false`; localStorage updates and persists after reload.
  - After edit/delete: UI updates and persists; deleted item removed from UI and localStorage.
  - Same-category reorder: Each item `order` is continuous from 0; persists after reload.
  - Cross-category move: Target `categoryId` and `order` are correct; remaining items in both categories have continuous `order`; progress updates correctly on both sides.

#### Unpacked Items Filter

- Purpose: Reduce scrolling in long packing lists by temporarily showing only items that still need to be packed without removing category-level actions.
- Key features:
  - An icon-only `Show unpacked only` toggle appears immediately before the overflow menu in the checklist header at every supported viewport width. It provides a localized tooltip and accessible name, exposes its active state with `aria-pressed`, and uses the brand-green selected style without shortening the checklist progress bar.
  - The filter is in-memory view state only; it does not modify checklist data or localStorage and resets after reload.
  - Every category card remains visible. A fully packed category keeps its checked header, full progress, menu, add-item action, and drop target while its packed item rows are hidden.
  - Newly created categories and unpacked items remain visible and editable while the filter is active; the template editor does not show the runtime packing filter.
  - Progress and category completion always use the complete item set rather than the filtered display set.
  - Same-category dragging reorders visible items within the original visible slots, leaving hidden packed items in their slots.
  - Cross-category dragging maps the visible drop position to the complete target order: insert before the next visible item, or append to the complete category when dropped at the visible end or when no item is visible.
  - Source and target orders are renumbered and saved together with one `updateMultipleItems` operation.
- Flow:
  - Toggle the filter → review or edit unpacked items → add/reorder/move items as needed → toggle off to restore the complete view.
- Validation:
  - Packed item rows disappear and return without changing packing state; all category cards and creation actions remain available.
  - Filtered same-category and cross-category dragging produce continuous persisted `order` values while hidden-item placement follows the rules above.
  - Reload restores the complete view while preserving item data and any explicit drag reorder performed before reload.

#### Pending Items (To Buy)

- Purpose: Provide a virtual, cross-category view for items the user marked as "to buy".
- Key features:
  - Toggle to buy: Each item has a boolean `isPending`. Marking an item as to buy will automatically clear `isPacked` to avoid contradictory states.
  - Virtual category: To-buy items are shown in a special virtual category (`PendingItemsCategory.vue`) above regular categories. It uses an orange theme and its own compact responsive grid.
  - Completion (clear to-buy): Items in the virtual category can be marked as bought (check action) which clears the `isPending` flag and removes them from the virtual category.
  - Quantity display: In the virtual category the quantity label is shown inline after the item name only when `quantity > 1`.
  - Touch presentation: A compact visual check sits inside a 44px completion target; at the default root size, item names and quantities use the same 18px and 14px sizes as other touch item summaries.
- Flow:
- Mark item as to buy → item appears in To Buy virtual category → optionally mark as bought (clears `isPending`) → item removed from virtual category.
- Validation:
  - Toggling to buy sets `isPending` boolean and persists to storage.
  - When an item is marked as to buy, `isPacked` is cleared (set to false) to avoid conflicting states.
  - The virtual category displays all items where `isPending === true` and hides itself when there are none.

#### Progress Tracking

- Purpose: Provide immediate, visual feedback of completion at both checklist and category levels.
- Key features:
  - Checklist progress: `total = items.length`, `completed = items.filter(isPacked).length`; shown under the checklist header (`ProgressBar.vue`).
  - Category progress: Based on that category’s `sortedItems.length` and `isPacked` counts; shown on the category card (`Category.vue`).
  - Percentage formula: `Math.round(completed / total * 100)`; when `total = 0`, returns `0` (`ProgressBar.vue`).
  - Completed styling: When all items in a category are packed and the list is non-empty, the card shows a completed background style.
  - Completion journey: A non-empty checklist that becomes fully packed through a successful local item toggle, category-wide pack, or redo shows a full-page travel overlay. Independent PNG layers render its suitcase, sparse airport, plane, and blank baggage label; HTML supplies the locally formatted checklist `startDate`/`endDate` trip range, checklist `name`, and prominent localized departure message on that label.
  - Completion scope: Initial load, reload, switching to an already complete checklist, and cross-tab storage synchronization do not show the overlay. Unpacking, marking an item pending, or adding an unpacked item makes a later local completion eligible again.
  - Accessible completion: The temporary overlay covers the complete app while leaving the original interface faintly visible, makes that underlying interface inert, contains keyboard focus on its black-background skip control, supports Escape and backdrop dismissal, then returns focus to the triggering control. Reduced-motion users receive the same static completion content without travel movement.
- Flow:
  - Check/uncheck items → category and checklist progress update immediately.
  - Add/delete/drag items → progress recalculates automatically.
  - Switch checklist → progress recalculates for the selected list.
  - Local incomplete → complete transition → completion journey → return to the completed checklist with its regular progress display.
- Validation:
  - Empty set: `total=0` displays `0%`; no divide-by-zero/NaN.
  - Rounding: e.g., 1/3 → `33%`, 2/3 → `67%`.
  - Completed style: Category turns green only when non-empty and fully packed.
  - Persistence: Packing status saved in localStorage; progress matches UI after reload.
  - Cross-category moves: Source/target category completion updates correctly; checklist total progress stays correct.
  - Completion journey: Only a successful local incomplete-to-complete transition for a non-empty checklist opens the overlay; skip, narrow viewport, and reduced-motion paths remain usable.

#### Undo and Redo

- Purpose: Recover checklist, category, and item changes during the current browser tab session.
- Key features:
  - Creation, duplication, deletion, edits, packing, pending, and reordering each form one history action; a category batch is one action.
  - Desktop controls appear beside the sidebar toggle when expanded and hide when collapsed; keyboard shortcuts remain available. Mobile controls appear in the topbar and in the open sidebar; the topbar follows the scroll distance while hiding on downward scroll and reappearing on upward scroll; in very short viewports it scrolls with the page to keep content reachable. Deleting a checklist requires no confirmation and can be undone during the current session.
  - `Ctrl+Z` / `Cmd+Z` undoes; `Ctrl+Shift+Z` / `Cmd+Shift+Z` or `Ctrl+Y` redoes. Text inputs retain native undo, and active drafts and dialogs block global history actions.
  - The controls show disabled states and brief feedback after undo or redo.
  - Up to 50 actions remain in memory across checklists in the same tab. Reloading, closing the tab, external storage changes, or committed template changes clear history.
- Validation:
  - Restoring a deleted checklist or category restores its associated records and ordering as one action.
  - Storage conflicts are checked atomically before history changes are applied; unrelated fields are preserved.

#### Responsive Design

- Purpose: Provide a natural and smooth navigation and operation experience across different devices and window widths, specifically optimized for mobile touch interactions.
- Design rationale: Desktop hover offers quick access without permanently crowding each row; touch layouts keep the ellipsis visible because touch users cannot rely on hover. The item actions expand below the row to keep the name stable and make several actions available together. Category and checklist management retain anchored menus; the category arrow expands or collapses its contents.
- Layout and interaction are separate decisions: in touch layouts, available space determines category columns, while input capabilities and narrow widths determine touch-safe controls. A tablet can therefore show multiple columns and retain touch actions. The 44px target is a product interaction goal; exact column widths, spacing, and keyboard comfort buffer below describe the current implementation and may evolve without changing that goal.
- Key features:
  - Breakpoints & behavior:
    - Mobile (<600px): Show `Topbar` (`md:hidden`), `Sidebar` as an overlay drawer (teleport to `body` with dimmed backdrop; click backdrop to close); main content blurs and pointer events are disabled.
    - Short narrow windows: Scroll the whole sidebar so checklist and settings controls remain reachable; settings menus expand within the scrollable content.
    - Narrow desktop (<1000px): `Sidebar` also uses overlay drawer mode.
    - Desktop (≥1000px): `Sidebar` is sticky (fixed within layout) and can expand (`w-52`) or collapse (`w-16`); manual collapse state is remembered in `localStorage('sidebar-manually-collapsed')`.
  - Mobile Optimization:
    - Interaction Optimization:
      - Long Press Drag: Phone and tablet dragging requires a 200ms hold, tolerating small finger movements. Sliding before the hold completes cancels dragging so the page can scroll; short taps and management controls retain their regular actions.
      - Touch Targets: The product target is 44×44 CSS px for core controls, measured on the real button/label rather than its icon. This is not a claim of complete WCAG conformance.
      - Keyboard Avoidance: Focus editing inputs with scroll prevention; use the intersection of visual viewport and scrollport bounds, minimal non-animated scrolling, and a shrinking comfort buffer. Dialog surfaces follow visible viewport bounds and scroll internally when needed.
      - Input capabilities: `useTouchLayout` shares width (<768px), any coarse pointer, and no-hover queries within a Checklist and cleans up subscriptions. Touch-safe presentation is independent of Sidebar breakpoints; actual touch on an item trigger also reaches inline actions on a hybrid device.
    - Visual Optimization:
      - Interface Simplification: Mobile version hides some edit buttons, switching to "click text to edit" mode; Overflow Menu (`...`) is always visible.
      - Sidebar Adjustments: Mobile Sidebar uses `w-72` with larger fonts and spacing; the drawer slides in and out and respects reduced-motion preferences.
  - Content layout:
    - Categories masonry: Touch-safe views use up to four CSS columns based on the actual container width, targeting 340px per column with a 12px gap; narrow containers remain one column. Other views use 1 (<768), 2 (≥768), 3 (≥1180), or 4 (≥1536) columns based on viewport width. Layout and touch controls are decided independently.
    - No card breaks: Category wrappers use `break-inside: avoid` with smooth transitions to reduce jitter.
  - Usability:
    - When the drawer is open, set `document.body.style.overflow='hidden'` to prevent background scroll; transitions around 200–300ms.
- Flow:
  - Layout switches automatically based on viewport; mobile toggles `Sidebar` via hamburger; desktop can manually collapse/expand and the state is remembered.
  - On mobile, long press items to drag and sort; click text to edit.
- Validation:
  - Switching sizes between <600, 600–999, and ≥1000 verifies `Topbar`, `Sidebar` drawer/fixed modes, and main-content blur behavior.
  - Mobile Verification:
    - Dragging triggers only on long press, not short press.
    - Input editing is not occluded by the keyboard.
    - Menu buttons are always visible and easy to click.
    - Sidebar width is sufficient and fonts are clear.
  - Physical-device acceptance: On a phone, exercise item actions, editing followed by another action, long names, scrolling, and adding items at the bottom with the native keyboard and IME; confirm the input remains usable. On a tablet, repeat in portrait, landscape, and split view, including multiple columns and sidebar open/close. When available, check an attached keyboard or mouse, including focus and Escape. Record device, OS, browser, steps, and results; emulated browsers do not establish native keyboard comfort or physical touch usability. See `testing-guide.md` for automated responsive evidence and its limits.
  - Drawer open: main content is blurred and non-interactive; clicking backdrop closes the drawer; body scroll restores after close.
  - Desktop refresh: `Sidebar` collapse state reflects `localStorage` value.
  - Masonry columns adjust at breakpoints; category cards don’t break across columns.

#### Internationalization (i18n)

- Purpose: Provide a multi-language interface so users can switch languages with immediate effect, and persist their preference.
- Key features:
  - Language switcher: Located in the Sidebar as a globe icon and visible label button with a dropdown menu.
  - Supported languages: English (`en`), Traditional Chinese (`zh-TW`), Spanish (`es`), Japanese (`ja`), Korean (`ko`), French (`fr`), and Brazilian Portuguese (`pt-BR`).
  - Initial detection and fallback: Prefer a valid saved localStorage setting; otherwise use the first supported browser language in preference order, then default to English (`en`).
  - Browser language mapping: `zh` and `zh-*` map to `zh-TW`; `en`, `es`, `ja`, `ko`, and `fr`, including their regional variants, map to their respective base locale; `pt` and all `pt-*` variants, including `pt-PT`, map to `pt-BR`. Unsupported candidates are skipped.
  - Accessibility strings: Assistive texts like button `aria-label`/`title` and the HTML document language follow the current locale.
  - String fallback: Missing keys fall back to English via `fallbackLocale: 'en'`.
- Flow:
  - User selects a language in the Sidebar; UI text updates immediately and the preference is stored under `user-locale`. Other open tabs apply a supported preference change; if storage is unavailable, the current tab retains its selection for the session.
- Validation:
  - Interaction: After switching language from the Sidebar, buttons, titles, menus, and `aria-label/title` update immediately.
  - Persistence and synchronization: After refresh, the saved language remains; supported preference changes update other open tabs, and a denied preference write leaves the current tab usable.
  - Detection: With no valid prior preference, check browser languages in order using the mappings above; fall back to English only when none match.
  - Fallback: Temporarily remove a translation key to verify the app falls back to English (ensuring `fallbackLocale` takes effect).

#### Accessibility

- Purpose: Improve keyboard and screen-reader access using WCAG guidance. Static checks and scoped runtime evidence do not establish complete WCAG conformance.
- Key features:
  - Keyboard Navigation: All interactive elements (buttons, links, inputs) are focusable and operable via the `Tab` key; non-native buttons implement `Enter`/`Space` triggers.
  - Focus Management:
    - Hidden elements (e.g., hover buttons) automatically show when focused (`opacity-0` -> `opacity-100`).
    - Closed touch action regions are unmounted, leaving no hidden tab stops; category content is inert while collapsed. Inline regions are non-modal and do not trap focus.
    - Ensure no focus traps and clear visual focus indicators.
  - Semantics & ARIA:
    - Prioritize native semantic tags (`<button>`, `<nav>`, `<main>`).
    - Add `aria-label` to icon buttons; use `aria-expanded` to indicate collapse states.
- Validation:
  - Static Analysis: Passes `eslint-plugin-vuejs-accessibility` checks with zero errors.
  - Keyboard Testing: Core flows (create checklist, add item, edit, delete) can be completed using only a keyboard.
  - Screen Reader: Verify all buttons and states have correct descriptive labels.

#### Drag and Drop

- Purpose: Quickly reorder and reorganize checklists/categories/items by dragging, keeping orders consistent with minimal effort.
- Technical Implementation & Trade-offs:
  - Checklist & Item:
    - Implementation: Uses **Flexbox (Column)** layout.
    - Characteristics: Standard vertical list; other items slide smoothly to make space during dragging, providing excellent and intuitive UX.
  - Category:
    - Implementation: Uses **CSS Columns (Masonry)** layout.
    - Characteristics:
      - Pros: High space utilization; category cards of varying heights stack tightly like bricks with no vertical gaps.
      - Trade-off: Height changes can redistribute cards between columns. Reading order remains "top-to-bottom, then left-to-right" (N-shaped); a new card may appear below the first column rather than at the far right.
    - Decision: Retain compact masonry and animate displaced cards during category dragging and collapse/expand reflow, so the prospective layout is visible before release.
- Key features:
  - Checklist dragging (`Sidebar.vue` with `vuedraggable` group: `checklists`):
    - Reorder checklists in the sidebar; after drop, set checklists' `order = 0..n`.
    - Drop restriction: Only allow drops within the checklists container.
  - Category dragging (`Checklist.vue` with `vuedraggable` group: `categories`):
    - Reorder categories within a checklist; after drop, set categories’ `order = 0..n`.
    - Drop restriction: Only allow drops within the categories container.
  - Item dragging (`Category.vue` with `vuedraggable` group: `items`):
    - Same-category reorder: Normally follow visual order; under the unpacked-only filter, reorder visible items within their original visible slots so hidden packed items retain their slots. Then rewrite the complete category’s `order = 0..n`; `isPacked` remains unchanged.
    - Cross-category move: Update the moved item’s `categoryId`; insert before the next visible target item, or at the complete target-category end when dropped after all visible items or when none are visible; renumber both source and target categories to `order = 0..n`.
    - Drop restriction: Only allow drops within item containers (`group.put` check).
  - Visuals & motion:
    - `ghost/chosen/drag` distinguish the insertion placeholder from the grabbed visual. Category movement uses approximately 200ms easing through one Sortable animation owner; the floating preview follows the pointer without easing. Reduced motion disables sorting and collapse movement. Item insertion previews use inset dashed outlines with checkbox and text aligned to existing items; a collapsed receiving card itself has no outline.
    - A dropped sidebar checklist, item, or category remains at its previewed position while its save finishes. If the save fails, the visible order returns to the refreshed stored state; if only the follow-up read fails, the saved preview remains visible while the existing warning is shown.
    - Category progress and packing controls reflect the displayed items during a pending move. A category packing request waits for its relevant moves to save and refresh; if a move or its follow-up read fails, that packing request is cancelled and the existing error or warning remains visible.
    - An item dragged into a category with no visible items appears above Add Item during the drag, pushing the button down. Moving the pointer after a drop restores normal hover feedback; the source's next item or Add Item button does not retain a stale highlight.
    - Touch-dragged item and category previews retain the grabbed point as the finger moves or the page scrolls, without inheriting card clipping or easing. A single floating visual copy is non-interactive and hidden from assistive navigation; it is removed when the gesture ends, is cancelled, or its view is destroyed.
    - Sorting sidebar checklists does not replay the sidebar's expansion animation.
    - Sidebar pending order changes only ordering, retaining current names and added/deleted checklists; an earlier save cannot clear a later pending drop.
    - A system `touchcancel` restores the pre-drag source/target position without saving the cancelled reorder or move, including empty, filtered and collapsed receivers; completed earlier edits remain saved. Normal touch release still saves.
  - Persistence:
    - Item drag events send all affected source/target entries to one `updateMultipleItems` operation and reload data for consistency; orders persist across reloads.
    - Before that write, compare the complete affected categories’ item-ID sets with the drag baseline inside the write lock. Concurrent additions, deletions or moves that change membership reject the whole drag as a conflict and refresh the stored order; unrelated names/status changes and unchanged hidden-item slots remain compatible.
- Flow:
  - Press and hold on a checklist, item, or category → drag to the target position/category → drop → reorder/save.
- Validation:
  - Checklists: All `checklists.order` are continuous from 0; persists after reload.
  - Categories: All `categories.order` are continuous from 0; persists after reload.
  - Same-category: `items.order` is continuous from 0; persists after reload.
  - Cross-category: Target item’s `categoryId`/`order` correct; other items in both categories have continuous `order`; both categories’ and overall progress update immediately.
  - UX: Drag visuals present; animations are smooth without noticeable jitter/flicker.

### Technical Implementation

#### Architecture Pattern

- MVVM-like (Vue + Composition API): clear domain models, composable as ViewModel, and component-based Views
- Composition API for logic reuse and state management
- Service Layer for abstracted data access
- Component-based UI modules

#### Data Persistence

- LocalStorageService implements client-side persistence
- Abstract DataService interface allows future backends
- `DataService` includes source-scoped subscriptions, history application, selection preferences, and disposal; `usePackingLists` accepts an injected instance while defaulting to LocalStorageService.
- `TemplateDataService` supplies the synchronous local view and mutation operations consumed by `useTemplates`; its injected instance defaults to TemplateService. Existing checklist/template locking and validation remain within the services.
- Successful local writes emit a per-write `SaveReceipt` with local `persisted` and remote `not-applicable`; the contract can represent unconfirmed local persistence and pending, acknowledged, rejected, or unconfirmed remote results without claiming a cloud implementation is present.
- Each composable exposes readonly `lastWrite` for the latest observed write only. It cannot prove all writes are synchronized or authorize clearing account data; later persistence events update that receipt without creating another history entry.
- JSON serialization with model instances (toJSON/fromJSON)
- Checklists and templates use separate `packingListApp` and `packingListTemplates` keys. Writes coordinate cooperating tabs with a shared Web Lock, read the latest data inside the lock, and publish only after the destination key is saved.
- Field-intent updates compare the edited fields with their expected previous values: unrelated field changes can coexist, while stale changes to the same fields are rejected. Batch changes commit together or not at all.
- Item packing and pending status form one conflict group: a stale change to either status is rejected if either has changed, and status edits cannot create a simultaneously packed and pending item. Unrelated edits do not rewrite legacy status values.
- Corrupt data or an unsupported schema is preserved as raw storage and blocks writes to that domain. Missing legacy defaults are normalized in memory, not rewritten on read.
- Read failures identify the affected domain and offer retry; corrupt or unsupported data can be downloaded as its original content when storage is readable. A download request is not proof that a backup was saved.
- Checklist and template domains are reported independently. A failed save retains the active inline name/date or dialog draft and reports the error; a successful write followed by a failed refresh is reported separately to discourage duplicate writes.
- If an inline editor disappears before its changes are saved, its draft is displayed separately for copying or dismissal; this recovery text is in-memory only and does not recreate deleted records.
- After a template save fails, switching to another template requires explicit confirmation before discarding its draft; a template save in progress blocks switching editors.
- localStorage is retained to avoid a storage migration; safe writes are rejected when Web Locks are unavailable. Older deployed tabs may not participate in the lock, and single-key writes do not provide cross-key atomic transactions. Reconsider IndexedDB if broader write compatibility or stronger transactions become necessary.

#### State Management

- usePackingLists composable centralizes business logic and state
- Each composable owns one immutable data-source scope. Disposal releases service subscriptions and guards late asynchronous data, errors, loading, and history updates; it does not erase saved data or cancel writes already issued. Another source uses a new scope.
- Reactive data binding
- Computed properties update automatically

## 5. File Structure

```
packing-list/
├── index.html                        # Entry HTML
├── LICENSE                           # License terms
├── package.json                      # Dependencies and npm scripts (see `build:css-vars`)
├── package-lock.json                 # Lockfile
├── .env.example                      # Optional development-only account configuration
├── .firebaserc                       # Safe demo project default for local emulators
├── firebase.json                     # Firestore rules and loopback emulators; no Hosting
├── firestore.rules                   # Owner-only checklist, category and item access
├── playwright.firebase.config.js     # Isolated Chromium/WebKit account/emulator integration
├── .nvmrc                            # Shared Node.js version for local development and CI
├── vercel.json                       # Vercel deployment configuration (SPA routing, caching)
├── build-css-vars.js                 # CLI script: generates CSS custom properties from source/utils/constants.ts
├── postcss.config.js                 # PostCSS config
├── tailwind.config.js                # Tailwind CSS config
├── vite.config.js                    # Vite build config
├── tsconfig.json                     # Editor entry point for application type checking
├── tsconfig.app.json                 # Browser application compiler scope
├── tsconfig.type-tests.json          # Compile-only contract scope
├── scripts/                          # Verification and repository utilities
│   ├── testFirebase.js               # Fail-closed demo Rules and browser test runner
│   ├── checkTypeScriptScope.js        # Source roots and TypeScript-only guard
│   ├── checkTypeScriptContracts.js    # Expected TS and template diagnostic probes
│   └── check-sortable-patch.js        # Verify the patched Sortable dependency
├── patches/                          # Version-specific dependency patches
│   └── sortablejs+1.14.0.patch       # Touch completion click-guard repair
├── public/                           # Static assets
│   └── favicon.svg                   # Site favicon (primary green with white checkmark)
├── docs/                             # Project documentation
│   ├── product-spec.md               # Product specification
│   └── code-quality.md               # Coding & linting guidelines
└── source/                           # Application source
    ├── App.vue                       # Root component
    ├── assets/                        # Bundled visual assets
    │   └── completion/                # Packing completion PNG illustration layers
    ├── index.css                     # Global styles; contains auto-generated :root variables
    ├── main.ts                       # App entry point (createApp + mount)
    ├── vueAttributes.d.ts            # Vue data attribute type extensions
    ├── components/                   # UI components
    │   ├── AccountAvatar.vue         # Runtime profile image with fixed-size account-icon fallback
    │   ├── AccountDialog.vue         # Development-only account sign-in
    │   ├── AccountDetails.vue        # Account dates, categories and items
    │   ├── AccountRecovery.vue       # Review unresolved account writes
    │   ├── AddCategoryButton.vue     # Add category button
    │   ├── AddItemButton.vue         # Add item button
    │   ├── AppDialog.vue             # Account-flow modal wrapper over real Reka Dialog primitives
    │   ├── AppIcon.vue               # Shared semantic icon adapter
    │   ├── Category.vue              # Category card
    │   ├── Checklist.vue             # Main checklist view
    │   ├── Item.vue                  # Item row/card
    │   ├── OverflowMenu.vue          # Overflow actions menu
    │   ├── NewChecklistDialog.vue    # Checklist source selection dialog
    │   ├── PackingCompletionOverlay.vue # Full-page packing completion journey
    │   ├── PendingItemsCategory.vue  # Pending item section
    │   ├── ProgressBar.vue           # Progress bar component
    │   ├── SaveTemplateDialog.vue    # New template naming dialog
    │   ├── Sidebar.vue               # Sidebar navigation
    │   ├── TemplateEditor.vue        # Isolated personal template editor
    │   ├── Topbar.vue                # Top bar for mobile
    │   ├── componentContracts.ts     # Shared component action/event/draft types
    │   └── typedDraggable.ts         # Typed drag controls and animation adapter
    ├── composables/                  # Vue composables (state + logic)
    │   ├── useMasonryMotion.ts        # Observed column reflow through Sortable motion
    │   ├── usePackingLists.ts        # Core state and CRUD logic
    │   ├── useAccountChecklists.ts   # Account summaries, selection and recovery state
    │   ├── useTemplates.ts           # Template state and CRUD logic
    │   ├── useTouchLayout.ts         # Checklist input-capability subscriptions
    │   └── useVisualViewport.ts      # Visible viewport bounds for modal surfaces
    ├── i18n/                         # i18n initialization and locale detection/persistence
    │   └── index.ts                  # create vue-i18n, locale mapping, localStorage read/write
    ├── locales/                      # Translation files
    │   ├── en.json                   # English strings
    │   ├── es.json                   # Spanish strings
    │   ├── fr.json                   # French strings
    │   ├── ja.json                   # Japanese strings
    │   ├── ko.json                   # Korean strings
    │   ├── pt-BR.json                # Brazilian Portuguese strings
    │   └── zh-TW.json                # Traditional Chinese strings
    ├── data/                         # Static data
    │   ├── recommendedListContentEn.ts  # English recommended list content
    │   ├── recommendedListContentEs.ts  # Spanish recommended list content
    │   ├── recommendedListContentFr.ts  # French recommended list content
    │   ├── recommendedListContentJa.ts  # Japanese recommended list content
    │   ├── recommendedListContentKo.ts  # Korean recommended list content
    │   ├── recommendedListContentPtBr.ts # Brazilian Portuguese recommended list content
    │   ├── recommendedListContentZhTw.ts # Traditional Chinese recommended list content
    │   ├── recommendedListDefinitions.ts # Locale-independent recommended list membership
    │   └── recommendedLists.ts          # Locale-aware recommended list resolver
    ├── models/                       # Domain models
    │   ├── contracts.ts              # DTO, constructor, mutation and snapshot contracts
    │   ├── Category.ts               # Category model
    │   ├── Checklist.ts              # Checklist model
    │   ├── Item.ts                   # Item model
    │   └── Template.ts               # Personal template model
    ├── services/                     # Data access layer
    │   ├── authService.ts            # Google/Email link sign-in through Firebase SDK
    │   ├── firebaseClient.ts         # Lazy, explicitly enabled development Firebase client
    │   ├── storageTypes.ts           # Legacy decoder guarantees and service boundary types
    │   ├── dataService.ts            # Abstract data service interface
    │   ├── accountChecklistRepository.ts # Emulator checklist paths, decoding and writes
    │   ├── accountDrafts.ts          # Protected in-tab detail drafts
    │   ├── accountRecovery.ts        # Durable records of unconfirmed inputs
    │   ├── accountSession.ts         # Cross-tab ownership and session changes
    │   ├── serviceEvents.ts          # Source change events and per-write persistence evidence
    │   ├── templateDataService.ts    # Template local-view and mutation contract
    │   ├── localStorageService.ts    # Checklist localStorage implementation
    │   ├── recommendedListService.ts    # Built-in recommended list application
    │   ├── storageTransaction.ts     # Shared storage decoding and write coordination
    │   └── templateService.ts        # Personal template localStorage implementation
    └── utils/                        # Utilities
        ├── constants.ts              # App constants and THEME_COLORS
        ├── dragDrop.ts               # Drag group guard and preview isolation
        ├── focusEditingInput.ts      # Inline edit focus and visibility
        ├── helpers.ts                # IDs, dates, JSON clone and debounce
        ├── instantiateTemplate.ts    # Shared template-shaped materialization
        ├── operationErrors.ts        # Narrow unknown failures to stable operation errors
        ├── order.ts                  # Complete and visible-slot ordering
        └── positioning.ts            # Dropdown position calculations
```

Notes:

- Colors defined in `source/utils/constants.ts` (`THEME_COLORS`) are auto-generated to CSS variables in `source/index.css` by running `npm run build:css-vars`.
- Workflow: edit `constants.ts` → run `npm run build:css-vars` → commit updated `index.css`.

## 6. UI/UX Design

### Visual Design

#### Color System

The sidebar sun/moon control switches between light and dark. The initial mode follows the system; an explicit choice is stored locally and synchronized across open tabs. All theme colors share the approved 500ms day/night progress, including surfaces, text and borders. The sidebar icon and label change together when the visible palette crosses its midpoint; reversing starts from the visible colors, and reduced motion switches immediately. Checked checkbox fills match the progress bars, with contrasting checkmarks.

The application uses a centralized color management system with semantic naming; the values below describe the light theme:

**Text Colors:**

- `text-primary` (`#212121`) — Dark gray for primary text (headings, body text)
- `text-secondary` (`#646464`) — Mid gray for secondary text (timestamps, helper text)

**Background Colors:**

- `bg-primary` (`#ffffff`) — White for cards and sidebar
- `bg-secondary` (`#f8fafc`) — Light gray for page background

**Theme/Brand Colors:**

- `theme-primary` (`#2f6b46`) — Forest green for progress bars and brand elements
- `theme-secondary` (`#d3e3db`) — Light green-gray for progress bar backgrounds
- `success-attention` (`#e3f2e8`) — Light muted green for an active item in a completed category
- `success-control-hover` (`#d3e3db`) — Muted green for a hovered control in a completed category

**To-Buy Items:**

- Background: `#fff7ed` (orange-50)
- Text: `#7c2d12` (orange-900)
- Accent: `#ea580c` (orange-600)
- Button: `#f97316` (orange-500)

**Implementation:**

- Color sources: Light colors are defined in `source/utils/constants.ts` (`THEME_COLORS`); the managed dark palette is defined in `scripts/cssVars.js`.
- Build Pipeline: `npm run build:css-vars` generates CSS variables in `source/index.css`; `npm run check:css-vars` checks consistency without writing.
- Usage:
  - CSS: `var(--text-primary)`, `var(--bg-primary)`, `var(--theme-primary)`
  - Tailwind: `text-primary`, `bg-bg-primary`, `bg-theme-primary`
  - JavaScript: `THEME_COLORS.textPrimary`, `THEME_COLORS.bgPrimary`

#### Design System

- Fonts: System font stack
- Radius: Tailwind radius scale
- Shadows: Subtle elevation for depth
- Spacing: Tailwind spacing scale for consistency

### Responsive Breakpoints

- Mobile: `< 600px` — vertical layout, show Topbar (`md:hidden`)
- Narrow desktop: `600px–999px` — Sidebar as overlay drawer
- Desktop: `≥ 1000px` — Fixed Sidebar with expandable/collapsible state (remembered)

### Interaction Design

#### Sidebar Behavior

- Mobile & narrow desktop: Sidebar becomes an overlay drawer (teleported to `body`) with a dimmed backdrop; clicking the backdrop closes it.
- The drawer moves focus inside, wraps Tab/Shift+Tab, closes with Escape and restores its trigger. The background is inert; a higher dialog owns focus while the drawer is inert. Height-only resize preserves drawer state, and App restores the previous body scroll setting after the last modal closes.
- Short command menus are teleported outside card transforms, fit above/below their trigger in the visual viewport, and scroll internally when space is limited. If neither side can fit a full command, the menu may overlap the trigger to make commands accessible. Keyboard opening focuses the first command; Escape restores the trigger.
- Desktop: Inline sticky sidebar that can collapse to an icon-only mode; manual collapse/expand is persisted in localStorage.
- On desktop and tablet, a collapsed sidebar cannot scroll; only complete visible checklist rows remain interactive. Expanding restores the full, vertically scrollable list; collapse returns the list to the top.
- The new-checklist, template, and language labels use the same fade timing. Collapsed checklist initials remain fully visible and share a left edge with the heading and full names; full names fade before the initials appear after the width transition.
- Sidebar utility controls appear in template, theme, language order; their smaller icons share the New Checklist icon center, while checklist overflow controls remain aligned on the right. When enabled in development, the account entry follows these controls at the bottom, separated by a horizontal divider.
- Template and language options use the command overflow menu typography, padding, and touch row height. Settings popovers retain a readable width beside a collapsed sidebar, constrain their height, and allow internal scrolling. Escape closes the open settings popover and restores its trigger before a second Escape closes a drawer.

#### Content Layout

- Touch-safe Checklist views fit up to four category columns to the available content width while keeping touch controls; other views retain responsive masonry with 1–4 viewport-based columns.
- Cards: consistent card style system; use `break-inside: avoid` to prevent card splitting across columns.
- Forms: Inline editing with validation.

### Component Specifications

| Component                | Description                       | Interactions                                                                                         |
| ------------------------ | --------------------------------- | ---------------------------------------------------------------------------------------------------- |
| AccountAvatar            | Runtime account profile image     | HTTPS-only decorative image with no-referrer, fixed geometry, and resettable icon fallback           |
| AccountDialog            | Development-only account preview  | Adapted shadcn-vue login layout; Firebase Google/Email link login                                    |
| AppDialog                | Reka-backed account modal wrapper | Controlled visibility, title/description, portal, close control, viewport fit, and focus return      |
| AppIcon                  | Shared semantic icon adapter      | Maps project icon names to one icon family; applies size slots and decorative/labelled accessibility |
| Sidebar                  | Checklist and template navigation | Responsive collapse/expand; checklist selection/reordering; template menu opens the template editor  |
| Topbar                   | Mobile navigation bar             | Hamburger menu; quick add checklist                                                                  |
| Checklist                | Main content area                 | Shows categories/items, category reordering, masonry layout, and the unpacked-only view toggle       |
| PendingItemsCategory     | Virtual category for to-buy items | Orange theme; multi-column grid; displays items marked as to buy                                     |
| Category                 | Category card                     | Lists items; shows progress; edit actions; drag and drop for item reordering and movement            |
| Item                     | Item row/card                     | Toggle packed/to-buy; inline edit; delete; draggable within/between categories                       |
| ProgressBar              | Progress visualization            | Displays completion percentage                                                                       |
| OverflowMenu             | Overflow actions                  | Edit/copy/delete and other actions                                                                   |
| NewChecklistDialog       | Checklist source selection        | Choose an empty checklist, a personal template, or a read-only recommended list                      |
| PackingCompletionOverlay | Completion journey overlay        | Shows the local 100% packing journey; supports skip, focus return, and reduced motion                |
| SaveTemplateDialog       | New template naming               | Validate a name before saving a new template snapshot                                                |
| TemplateEditor           | Isolated template editing         | Edit template content; explicitly save, cancel, or delete without creating a checklist               |

## 7. Data Models

The examples below describe normal UI-created data. `contracts.ts` and `storageTypes.ts` distinguish model DTOs from legacy decoder guarantees: unvalidated dates remain `unknown`; numeric strings and arbitrary status values are normalized only by the Item model, and nested template snapshots are not automatically normalized. Reads preserve extension fields without writing back to storage.

### Checklist Model

```javascript
{
  id: string,           // Unique identifier
  name: string,         // Checklist name (can be empty - UI provides default)
  startDate: string,    // Start date (ISO)
  endDate: string,      // End date (ISO)
  order: number         // Display order (default: 0)
}
```

The development account root lives at `users/{uid}/checklists/{listId}`. The document ID supplies the DTO `id`. Its fields are `schemaVersion: 1`, `name`, `startDate` and `endDate` in `YYYY-MM-DD`, non-negative integer `order`, `state: active`, and `deletedAt: null`. Rename patches only `name`. Firestore Rules limit these documents to their owner and deny hard deletes.

The root also accepts date patches. Its sibling subcollections `categories/{categoryId}` and `items/{itemId}` derive `checklistId` from the path. Both store `name`, `order` and `deletedAt: null`. Items also store `categoryId`, `quantity` and one `status` (`unpacked`, `packed` or `pending`). The reader derives `isPacked` and `isPending` from that status. Concurrent patches preserve unrelated fields. The last accepted write to a field wins.

### Category Model

```javascript
{
  id: string,           // Unique identifier
  name: string,         // Category name
  checklistId: string,  // Owning checklist ID
  order: number         // Display order (default: 0)
}
```

### Item Model

```javascript
{
  id: string,           // Unique identifier
  name: string,         // Item name
  quantity: number,     // Quantity
  categoryId: string,   // Category ID
  isPacked: boolean,    // Packed status
  isPending: boolean,   // To-buy status
  checklistId: string,  // Owning checklist ID
  order: number         // Display order (default: 0)
}
```

### Template Model

```javascript
{
  id: string,           // Unique identifier
  name: string,         // Template name
  order: number,        // Display order
  categories: Array,    // Category snapshots: id, name, order
  items: Array          // Item snapshots: name, quantity, categoryId, order
}
```
