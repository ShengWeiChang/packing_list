# Packing List App - Code Quality Specification

## 1. Overview

### Purpose

Keep the codebase consistent, readable, and easy to maintain through automated formatting and linting.

### Scope

Applies to this project’s stack: Vue 3 + Vite + Tailwind, ES Modules.

## 2. Toolchain

- ESLint (Flat Config) with eslint-plugin-vue, eslint-plugin-tailwindcss, eslint-plugin-vuejs-accessibility
- Prettier with prettier-plugin-tailwindcss
- simple-import-sort (imports/exports ordering)
- husky + lint-staged (pre-commit automation)
- TypeScript 6.0.3 + vue-tsc 3.3.13, typescript-eslint 8.72.1, @vue/tsconfig 0.9.1

Authoritative configuration files:

- ESLint: `eslint.config.js`
- Prettier: `.prettierrc`, `.prettierignore`
- Editor: `.vscode/settings.json`
- Scripts: `package.json` (lint, format, validate)
- Types: `tsconfig.app.json`, `tsconfig.type-tests.json`; `tsconfig.json` is the editor entry point

## 3. Conventions

### 3.1 File Naming Conventions

Follow industry-standard naming patterns for consistency and IDE compatibility:

**Vue Components** (source/components/)

- Use **PascalCase**: `MyComponent.vue`, `UserProfile.vue`
- Official Vue.js Style Guide recommendation

**JavaScript/TypeScript Modules**

- **Classes/Models**: PascalCase (e.g., `Category.ts`, `User.ts`)
- **Services/Utils**: camelCase (e.g., `dataService.ts`, `helpers.ts`)
- **Composables**: camelCase with "use" prefix (e.g., `usePackingLists.ts`)
- **Config files**: kebab-case (e.g., `vite.config.js`, `tailwind.config.js`)

**Test Files**

- **Unit/Component tests**: Match source file + `.test.js`
  - `MyComponent.vue` → `MyComponent.test.js`
  - `helpers.ts` → `helpers.test.js`
- **E2E tests**: kebab-case + `.spec.js`
  - `app-loading.spec.js`, `user-login.spec.js`
  - Playwright official convention

**Documentation** (docs/)

- Use **kebab-case**: `code-quality.md`, `user-guide.md`
- Exception: `README.md`, `CONTRIBUTING.md` (uppercase convention)

**Data/Locale Files**

- Use **camelCase** for locale suffixes
- `recommendedListContentEn.ts`, `recommendedListContentZhTw.ts`
- Avoid underscores or mixed separators

### 3.2 Prettier Formatting

- Quotes: single
- Semicolons: enabled
- Trailing commas: ES5 (objects/arrays; not function params)
- Print width: 100
- Vue templates: one attribute per line
- Tailwind classes: auto-sorted by plugin

Validation

- Apply formatting: `npm run format`
- Check only (no write): `npm run format:check`

### 3.3 Tailwind CSS Conventions

- Design system priority: Standard Tailwind classes → Custom config extensions → Arbitrary values (last resort)
- Spacing scale: Use 4px increments; extend `tailwind.config.js` for non-standard values
- Class organization: Group related classes (layout → spacing → colors → states); Prettier auto-sorts
- CSS Modules: Use for complex layouts (masonry, animations); kebab-case naming; prefer CSS variables
- Theme colors: Keep `THEME_COLORS`, the managed dark palette in `scripts/cssVars.js`, and generated CSS in sync with `npm run check:css-vars`; regenerate both marked regions using `npm run build:css-vars` and do not redeclare their variables elsewhere in `source/index.css`.

Theme motion uses one root palette clock with the preview-approved sRGB interpolation and smoothstep curve. Do not add component color transitions during it; preserve layout/opacity transitions and keep duration-only utilities restricted to their intended property.

Validation

- ESLint rules enforce no contradicting classes and proper shorthand usage
- Custom classes must be defined in `tailwind.config.js`
- Arbitrary values trigger warnings for review
- CSS Modules classes trigger ESLint warnings (expected behavior)

### 3.4 ESLint (Vue)

- Base: plugin-vue recommended rules
- Component attributes order: enforced for consistency
- Unused variables: allow underscore prefix for intentionally unused params (e.g., `_evt`)
- Browser globals allowed: `window`, `document`, `localStorage`, etc.
- Diagnostics: `no-console` and `no-debugger` set to warnings

Validation

- Check: `npm run lint`
- Auto-fix: `npm run lint:fix`

### 3.5 Imports/Exports Ordering

Sorted by simple-import-sort default groups:

1. Node built-ins
2. External packages
3. Internal aliases/relative modules
4. Styles and side-effect imports

Validation

- Auto-fix import order: `npm run lint:fix`

### 3.6 Vue Template Attributes Order

We follow eslint-plugin-vue's default order (vue/attributes-order):

1. DEFINITION — component definition: `is`, `v-is`
2. LIST_RENDERING — list loops: `v-for`
3. CONDITIONALS — conditionals: `v-if`, `v-else-if`, `v-else`, `v-show`, `v-cloak`
4. RENDER_MODIFIERS — render-time hints: `v-once`, `v-pre`
5. GLOBAL — global identifiers: `id`
6. UNIQUE — unique per element: `ref`, `key`
7. SLOT — slots: `v-slot`, `slot`
8. TWO_WAY_BINDING — two-way bindings: `v-model`
9. OTHER_DIRECTIVES — all other directives: custom `v-*`
10. OTHER_ATTR — normal attributes in this order:

- ATTR_DYNAMIC: `:prop="foo"`, `v-bind:prop="foo"`
- ATTR_STATIC: `prop="foo"`, `custom-prop="foo"`
- ATTR_SHORTHAND_BOOL: boolean presence-only attrs (e.g., `disabled`)

11. EVENTS — events: `@click="onClick"`, `v-on="events"`
12. CONTENT — content directives: `v-text`, `v-html`

Notes

- The rule sorts attributes within these groups; many fixes are auto-applicable.
- Keep 1 attribute per line (Prettier) for large elements to improve diffs.

Validation

- Auto-fix most ordering issues: `npm run lint:fix`

### 3.7 Vue Script Section Order

Top-to-bottom organization inside `<script setup>` or component scripts:

1. Imports (vue, libs, local) — Auto-sorted: vue → external packages → local modules
2. Internationalization (i18n) — `useI18n()` setup
3. Constants — non-reactive constants, config
4. Props & Emits — `defineProps`, `defineEmits`
5. Composables — calls like `useXxx()`
6. State — `ref`, `reactive`
7. Computed properties — `computed`
8. Functions — event handlers, helpers
9. Lifecycle hooks — `onMounted`, `onUnmounted`, etc.
10. Watchers — `watch`, `watchEffect`

This mirrors how readers scan: inputs → setup → state/derivations → behaviors → lifecycle → reactive watchers.

Validation

- Guideline only (not enforced by ESLint). Import sorting is automatically handled by `simple-import-sort`; section order relies on team practice/code review.

### 3.8 JavaScript/TypeScript File Section Order

JS/TS files should use appropriate grouping based on file type:

1. Imports (vue, libs, local) — Auto-sorted: side-effects (CSS) → vue → external packages → local modules
2. Constants — module-level constants, config
3. Service initialization — service instantiation (Composables only)
4. State — `ref`, `reactive` (Composables only)
5. Computed — `computed` (Composables only)
6. Functions — all functions, methods
7. Watchers — `watch`, `watchEffect` (Composables only)
8. Class definition — class definition (Class files)

**Composables** (e.g., `usePackingLists.ts`): Use 1 → 3 → 4 → 5 → 6 → 7

**Class Files** (e.g., `localStorageService.ts`, Models): Use 1 → 8

**Utility/Configuration Files**: Use 1 → 2 → 6

Validation

- Use `// ---` dividers (80 characters) to mark sections
- Section names use title case (e.g., `Imports`, `State`, `Functions`)
- Guideline only (not enforced by ESLint); maintained via code review

### 3.9 Comment Style

We use 4 categories of comments, each with specific purpose and format:

**File Headers**

Block comment with required metadata fields at the start of every file.

For **JavaScript files** (`.js`):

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

For **Vue files** (`.vue`):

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

**Section Dividers**

Separate logical sections within a file with a fixed total length of **80 characters** (including `//` and space):

```javascript
// -----------------------------------------------------------------------------
// Section Name
// -----------------------------------------------------------------------------
```

**Nested Sections**: For dividers inside functions or classes, maintain the same 80-character total length (including indentation):

```javascript
export function useExample() {
  // ---------------------------------------------------------------------------
  // Service initialization
  // ---------------------------------------------------------------------------

  const service = new Service();
}
```

**Section Name Rules:**

- Use title case: `Imports`, `State`, `Functions`
- Use for both major sections (Imports, Class definition, Functions, Watchers) and class internal sections (Checklist CRUD, Item CRUD)

**JSDoc Comments**

Required descriptions for exported functions, methods, and classes. JavaScript modules include:

- Brief description
- `@param {Type} name - description` for each parameter
- `@returns {Type} description` for non-void returns

TypeScript and Vue scripts retain behavioral descriptions without requiring duplicate JSDoc type tags; TypeScript annotations describe the checked contracts.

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

**Inline Comments**

Use sparingly for complex logic, workarounds, or TODOs:

```javascript
// Calculate exponential moving average (α = 0.3)
const ema = currentValue * 0.3 + previousEma * 0.7;

// WORKAROUND: Safari requires explicit focus after 300ms delay
setTimeout(() => input.focus(), 300);

// TODO: Implement pagination when list exceeds 100 items
```

Avoid comments that merely restate the code.

Validation

- JSDoc: Enforced by ESLint (`eslint-plugin-jsdoc`)
- Section dividers: Manually maintained at 80 characters
- File headers and inline comments: Code review

### 3.10 Accessibility (A11y)

Follow WCAG 2.1 Level AA standards to ensure the application is accessible to all users, including keyboard and screen reader users.

- **Keyboard Navigation**:
  - All interactive elements (buttons, links, inputs) must be focusable via the `Tab` key.
  - Non-native buttons must include `role="button"`, `tabindex="0"`, and implement `@keydown.enter` and `@keydown.space`.
- **Focus Management**:
  - Hidden interactive elements (e.g., buttons that appear on hover) must be visible when focused.
  - Closed inline action regions must be unmounted or otherwise removed from keyboard navigation; opacity alone is insufficient. Desktop hover controls remain visible on focus.
- **Semantic HTML & ARIA**:
  - Prioritize native semantic tags.
  - Add `aria-label` to icon buttons without text labels.
  - Use `aria-expanded` and `aria-controls` to indicate collapse/expand states.
- **Focus Indicators**:
  - All focusable elements must have clear visual feedback when focused.

Validation

- Static analysis: `npm run lint` (via `eslint-plugin-vuejs-accessibility`)
- Manual testing: Navigate all features using only the `Tab` key to ensure no focus traps and full operability.

### 3.11 TypeScript Contracts and Checking

- `npm run typecheck` runs the application scope guard, `vue-tsc --noEmit`, compile-only contracts, and deliberate-error diagnostic probes. Vite builds transpile without type checking.
- `strict`, `noUncheckedIndexedAccess`, and `strictTemplates` are enabled. The app project uses browser globals and `vite/client`; Node and Vitest globals are not injected.
- All application modules and Vue SFC scripts use TypeScript with `allowJs: false`; the migration manifest and temporary lint override are removed. The permanent scope guard rejects JS modules, non-TS Vue scripts, and source files missing from compiler roots, including new declarations.
- Runtime JS tests, Node configuration/scripts, locale JSON, and visual assets retain their formats outside the browser application compiler project; they are not an unchecked application migration bridge.
- TS modules retain existing naming stems with `.ts`: classes/models use PascalCase; services, utilities, composables, and type modules use camelCase. Compile-only tests use the owner's stem plus `.test.ts` under `tests/type-tests/`; Vitest excludes that directory.
- Use `import type` for type-only dependencies. Treat external JSON and caught errors as `unknown` until existing runtime checks or normalization justify narrower contracts; TS never replaces storage validation.
- Do not use `any`, `@ts-ignore`, `@ts-nocheck`, blanket module shims, or unsupported assertions to pass the gate. Document narrowly justified third-party boundaries. Described `@ts-expect-error` directives belong only in negative type tests.
- ESLint applies TypeScript recommended rules to all TS/Vue with Vue's outer parser preserved; TypeScript unused-variable rules replace overlapping core rules. lint-staged and VSCode ESLint include TS; application suppression comments and explicit any are rejected.
- Composable collections are exposed deeply readonly; the selected ID remains writable as `string | null`, and the computed selected entity may be `undefined`. Generic loaders preserve `T | null`; committed writes and failed refreshes are reported separately, and tab-scoped history records affected entities and fields with atomic conflict checks.
- `componentContracts.ts` owns shared action/event/draft contracts. Runtime prop constructors, required flags, defaults and validators remain; event tuples retain the optional second baseline. Save callbacks return Promises with nullable failure results; App's generic action runner preserves argument and result types.
- `typedDraggable.ts` describes only the vuedraggable 4.1.0 API actually used, exposing the same runtime component with entity-typed models, item slots and change payloads. This justified third-party assertion adds no wrapper and contains any leakage. `vueAttributes.d.ts` extends only data attributes, with no blanket component shim.
- `useDraggableControls` in the facade owns the vuedraggable 4.1.0 `_sortable` bridge and reapplies the hold threshold through Sortable's `option()` API after construction and before gestures. It normalizes native/fallback DPR differences and removes its listeners on unmount; recheck this version-specific boundary and touch-motion tests on dependency upgrades. It also applies the current reduced-motion sorting preference.
- Legacy dates remain unknown in component props/drafts; narrow assertions at DOM, RegExp and Date/comparison operations preserve native coercion without claiming validation. Readonly template baselines copy their snapshot records and arrays into the existing DTO service contract with the same fields and comparison content.
- Dependency declaration limitation: Rechecking with `skipLibCheck: false` after upgrading vue-i18n to 11.4.22 still reports its `GenericComponentInstance` import absent from Vue 3.5.44 (TS2724), plus Firebase Firestore declarations referencing the unavailable `Temporal` namespace (TS2503). Retain `skipLibCheck: true` from the Vue base config: it skips internal checking of all `.d.ts` files, including local declarations, rather than suppressing only these vendor errors. Application source, Vue templates, and API usage remain checked. Re-evaluate on Vue/i18n/Firebase or TypeScript library upgrades and remove the exception once these declaration mismatches are resolved.

### 3.12 Responsive Interaction Ownership

- `useDraggableControls` guards Sortable `onAdd`/`onRemove`/`onUpdate` before vuedraggable mutates models on `touchcancel`, restoring the DOM to the original parent/index while letting end cleanup run. All draggable surfaces, including the empty collapsed receiver, use the guard; normal `touchend` and mouse drops retain the original callbacks. Restore callbacks and listeners on cleanup, and recheck callback order/DOM rollback on dependency upgrades.
- `patches/sortablejs+1.14.0.patch` clears Sortable's stale click-suppression flag on `touchcancel` and in the next task after `touchend`, in both package entry points; install verifies the exact version and resolved package before `patch-package --error-on-fail` applies it. Re-evaluate and remove it when a supported upstream fix is available, checking normal drop suppression and first taps across all drag surfaces. Upstream discussion: https://github.com/SortableJS/Sortable/pull/2365.
- Sidebar owns an order-only pending checklist projection and a count of unsettled saves; App acknowledges settlement after saving or failure recovery. Keep fresh prop fields and membership, retain a committed preview while refresh is unavailable, and release it after a later read. An earlier settlement must not clear a newer pending move or active gesture.
- Drag item batches derive `expectedCategoryMembership` from complete source/target baselines, including hidden items and empty receivers. `LocalStorageService.updateMultipleItems` validates affected category coverage and exact item-ID sets inside the write lock before any write; mismatch rejects the batch atomically with `conflict`. Ordinary name/packing batches omit this drag-only option and retain field-intent merging.
- `useMasonryMotion` observes category sizes and child-list changes only; it delegates reflow to the same Sortable animation state manager and yields to native drag-over animation during category dragging. Category contents and item action regions mark their height-transition owner with `data-height-motion`. During that transition, same-column cards follow the changing layout directly; column changes still animate. Do not add a competing wrapper transform transition. Resize, reduced motion and unmount clear owned timers/transforms; floating previews remain separate.
- `useTouchLayout` owns Checklist capability subscriptions and cleanup; Sidebar width thresholds remain separate. Checklist owns one open item ID, Category forwards it, and Item keeps editing/draft state. Do not persist expansion or duplicate mutation handlers. When a pointer starts a gesture on another item, Item preserves the blurred editor until that gesture ends, while saving through the existing save/failure path, so a wrapped name cannot move the pressed row before a drag starts; after the pointer first moves following a drop, Item restores controls only for the hovered row on hover-capable devices. Category owns a separate empty receiver for collapsed drops, forwards additions to the existing move handler, and disables that Sortable whenever hidden or outside an item drag. Its MutationObserver maps the native placeholder to a transient visual snapshot below progress; the native ghost is hidden, the observer is disconnected on unmount, and the snapshot stays until retraction finishes without entering persisted data.
- Preserve the product distinction between available layout space and input capability: a wide touch view can have multiple columns, and a hybrid device must still be able to open item actions by touch. Do not use a device name or viewport width alone as a proxy for hover capability.
- Both rename entry points share the editor. When an action follows an active edit, preserve the save-before-action ordering and failed draft; opening the action region alone must not focus the input or reflow the item name. Outside activation closes the region without consuming the destination click; scrolling alone must not activate it.
- `touch-target` in `source/index.css` enlarges real controls on narrow/coarse/no-hover views; scoped `inline-action` styles belong to Item. The pending completion target contains a smaller visual icon; touch overflow commands retain 44px minimum height. Keep approved scoped class names in the ESLint whitelist.
- `OverflowMenu` renders touch item/category triggers without individual backgrounds and uses a category-aware desktop hover background; Category supplies touch visibility and Item owns the row-wide hover/open feedback for incomplete and complete categories. Name hover uses the same state-aware control colors under mouse-capable input. Preserve 44px touch targets and keyboard focus visibility.
- `Category` owns the wider-touch item spacing; `Item` and `AddItemButton` keep display/editor typography and text alignment consistent without shifting the plus or reducing touch targets. The item container uses flex gap rather than DOM-sibling margins, so an empty-list placeholder appended after the footer has the same visual spacing as the committed row.
- The touch multi-column container uses `contain: layout` to address Chromium repaint behavior when its width changes. When changing that containment, check dynamic column resizing and popup positioning together.
- Inline action regions are non-modal button groups with labelled triggers and expanded/control relationships. Close by reason: Escape returns focus, outside clicks retain their destination, and rename focuses its input.
- `focusEditingInput` owns editor scrollport geometry, temporary bottom space and cleanup; one active editor owns each scrollport. `useVisualViewport` owns modal viewport subscriptions. App owns modal background isolation and shared body scrolling: it records the pre-lock inline overflow and right padding, compensates the measured scrollbar width before hiding overflow, and restores both after the last overlay closes; a higher dialog takes precedence over the drawer. A visually departing mobile drawer is inert and hidden from assistive technology while focus returns to the appropriate active surface. Popup positioning is shared through `positionDropdownWithinViewport`; popups portal into their nearest modal ancestor, falling back to `body`, to preserve focus and inert ownership.

### 3.13 Data Source Scope and Persistence Evidence

- `usePackingLists` accepts a `DataService`; the second argument of `useTemplates` accepts a `TemplateDataService`. Defaults remain the localStorage services. Each composable owns its service instance and subscriptions; create a new scope for another source instead of sharing a mutable service across accounts.
- `ServiceEvents` publishes `external-change`, `committed`, and `persistence` events. History is attached only to a committed mutation, never replayed by a later acknowledgement. Observer failures must not turn a successful storage write into an apparent failed mutation.
- Mutations and history retain the source's baseline checks, write lock, and transaction boundary. Template reads and application use a synchronous local view; do not hide a network request behind that interface or move locked template validation into an earlier composable read.
- `SaveReceipt` identifies one write and separates local `persisted`/`unconfirmed` evidence from remote `not-applicable`/`pending`/`acknowledged`/`rejected`/`unconfirmed` state. LocalStorage writes report remote `not-applicable`; an updated view alone does not prove durable storage or cloud acknowledgement.
- A composable's readonly `lastWrite` describes only its latest observed write. It is not a complete pending-write ledger, an aggregate synchronization status, or permission to clear account data. A future cloud adapter must establish its actual acknowledgement and recovery guarantees separately.
- Source disposal releases subscriptions and observers without deleting data or cancelling writes already issued to that source. Late read/write results, errors, loading changes, and history callbacks must not update a disposed scope; disposing twice must be safe.
- Ignored `plans/` drafts and discussion prototypes are outside the production ESLint/Prettier scan. Keep their tools isolated; this exclusion does not relax rules for application source or tracked tests.

### 3.14 Firebase Development Boundary

- `firebaseClient.ts` initializes a named app lazily only when `import.meta.env.DEV` and `VITE_FIREBASE_ENABLED=true`; production builds must not enable the account preview. Missing or inconsistent configuration fails closed without exposing values in errors.
- `.env.example` documents public Firebase Web identifiers; keep actual local values in ignored `.env.local`. Never put service-account keys, CLI tokens, or admin credentials in `VITE_*` variables, which are client-visible.
- `authService.ts` delegates authentication to the SDK with `browserLocalPersistence` and auth-state subscriptions. Do not add a password store, custom token refresh engine, or fixed idle expiry. The dedicated `packingListEmailForSignIn` localStorage entry is written only after successful SDK link sending and exposed through `getPendingEmail()` for same-browser callback completion. Successful Email link completion removes only a matching pending address, preserving a newer request for another address; successful logout clears the entry, while Google login does not consume it. Catch denied storage reads/writes/removal and retain manual-entry fallback. Never persist an action code/token or derive the receiving email from URL parameters or the current user; remove consumed auth parameters after successful completion or explicit callback cancellation.
- Keep explicit login intent separate from auth-state observation: successful initiated Google/manual Email completion closes the account dialog, while a callback with cached receiving email attempts completion without opening it only when no different account is signed in. Missing cache or an automatic error opens the existing manual form. Session restoration and other-tab notifications must neither auto-open account UI nor close an explicitly opened account view; verify stale async results and failure paths without changing the existing appearance or guest source.
- Keep unresolved signed-in callbacks progressive: show the existing identity and explicit continue/use-link choices before rendering recipient input or resend controls. Continuing discards only the callback and closes the dialog; choosing the link reveals and focuses the existing recipient form and retains session-switch consent. Do not alter matching-cache automatic completion or signed-out fallback.
- Parse callback URLs defensively: malformed encoding or incomplete action fields must produce a recoverable invalid-link state, not throw during mounting. Keep the receiving email out of URLs and never infer it from the current account. If the receiving address differs from the signed-in account, require explicit session-switch consent before invoking SDK completion; cancellation removes callback parameters without signing out. Firebase still validates the action code, recipient, expiry, reuse, and provider/account linking.
- Keep the `no-referrer` meta policy in `index.html` before resource loading, and retain the all-path `Referrer-Policy: no-referrer` response header in `vercel.json`. Verify actual subsequent callback-page requests omit the Referer header; this does not conceal the initial URL from its destination server or establish that undeployed headers are live.
- Guard request feedback and pending-email cache changes against newer operations, logout, unmount, and superseded auth-state observations. Serialize observer-driven account cleanup and suppress stale continuations, while allowing the current initiated sign-in to settle after its own expected observer notification. Do not implement custom token verification or claim that client UI consent is a server authorization boundary.
- The account UI displays identity, the applicable storage or preview notice, and Sign out. Production uses guest mode.
- Publish sidebar account state from the SDK observer through explicit restoring, signed-out, signed-in, and unavailable states. Use identity/avatar without a check badge or redundant signed-in line, retaining accessible identity and state attributes; never infer sign-in from a button click or turn an observer error into a confirmed guest identity. Track send-link ready/sending/sent state separately from auth state, publish sent only after the current SDK request succeeds, and keep resend/address-change actions explicit. Disable the sent main action; changing email resets UI state/focus without clearing the accepted SDK pending-email cache. A resend failure preserves the last accepted recipient/sent state and offers retry.
- Preserve guest localStorage and drafts. In the development checklist preview, `accountSession.ts` binds the demo Auth user to a project-scoped owner in localStorage. Require Web Locks and IndexedDB. Use the same app and loopback Firestore emulator with the SDK’s persistent multi-tab cache. Block access on ambiguous ownership, including a missing owner with residual data.
- Serialize session changes across tabs. Reserve Google sign-in before the click so the click opens the popup directly. Coordinate automatic and manual Email link completion and logout. Keep a blocked callback available without logging or storing the code. If an Email callback needs the busy auth lock, it can request that sibling dialogs release idle Google reservations. An active provider operation still holds the exclusive lock until it finishes.
- Before releasing an owner, check live drafts and unresolved records, wait for SDK writes, stop readers and clients across tabs, recheck and clear Firestore persistence. A timeout or interruption never authorizes forced discard. Hide a retired account and reject stale callbacks. Cache cleanup does not guarantee secure erasure.
- `accountChecklistRepository.ts` validates document paths and payloads. Bind each write to its original UID, session generation and target. Patch only edited fields. Firestore Rules restrict access to the owner, validate document shape and editable fields, require an active checklist for ordinary child writes and a live category for item creation, and deny hard deletes. Count limits and date range ordering are editor checks.
- `guestImportSource.ts` captures saved guest data under the shared storage lock and durably reserves each pending source for one UID. After server confirmation it uses the same lock to compare the raw source and remove only the matching checklist and its children. The same source version and account resolve to a stable destination. `guestImportPublisher.ts` submits online transactions in bounded segments, creates the active root and marks the import published atomically. The owner-only Rules hide staged descendants in the reserved import namespace. A published marker makes retries harmless to later account edits. Delivery is bound to the active account session; restoring Auth cannot start a new guest capture. `guestImportAttempts.ts` retains request-time Email snapshots for up to 24 hours of use. Preview startup removes expired records. After a move, cleanup removes absent sources and their children from other requests while preserving still-local versions. Installation of a pending Email snapshot rechecks live guest data under the same storage lock.
- Track completeness independently for summaries and the selected checklist’s details. Use server-backed snapshots to establish coverage. Track write confirmation separately. Details also require every item to have a loaded category. Never infer absence from a partial query.
- Commit input to IndexedDB in `accountRecovery.ts` before SDK dispatch. Keep creations and independent fields separate. In one transaction, supersede only overlapping patch fields for the same owner and target, retaining other fields on the original token even across tabs. Firestore owns delivery. Settle only the matching token from its write promise. Neither matching values nor a drained queue prove individual success. Preserve unknown results for review and allow explicit retry only for rejected writes.
- Emulator mode requires `VITE_FIREBASE_USE_EMULATORS=true`, a `demo-*` project, and the fixed loopback Auth/Firestore endpoints. `.firebaserc` defaults to `demo-packinglist-p2`; `scripts/testFirebase.js` rejects unexpected project or endpoint settings. Tests must not silently fall back to real services. Only in this guarded demo mode, Auth uses `disableWarnings: true` to prevent the SDK footer banner from covering the bottom account control; an explicit console warning identifies emulator use. Real-cloud mode does not apply this suppression.
- `firebase.json` configures Firestore rules and local emulators only, without Firebase Hosting. Deployment remains a separate authorized action with an explicit project; running local tests never authorizes a cloud rules deployment or billing change.
- Firebase Web SDK 12.19.0 and its scoped app/compat overrides preserve Node 24.10 compatibility. `@firebase/rules-unit-testing` 5.0.2 is a development-only test dependency. Targeted cross-spawn and vue-i18n updates do not make the npm audit clean; remaining Firebase/gRPC and development-tool advisories require scoped assessment and explicit acceptance of residual risk before handoff.

### 3.15 Scoped Account UI Adoption

- The account flow uses the real `reka-ui` 2.12.0 runtime through `source/components/AppDialog.vue`. Delegate dialog focus containment, portal layering, semantic title/description, Escape, and outside dismissal to its primitives; keep the project's controlled visibility, viewport, and focus-return integration explicit.
- `AccountDialog.vue` adapts the [shadcn-vue login-03 source](https://www.shadcn-vue.com/r/styles/new-york-v4/login-03.json) and [Dialog source pattern](https://www.shadcn-vue.com/docs/components/dialog) to existing Vue, Tailwind 3, semantic colors, and localization. These are project-owned adapted source files, not a React component or a new global styling system.
- Keep upstream source references in the adapted component headers and retain `source/assets/auth/shadcn-license.txt` with copied or adapted substantial source; shadcn-vue uses the [MIT license](https://github.com/unovue/shadcn-vue/blob/dev/LICENSE). Do not label independently owned Google brand artwork as part of that license; its source and replacement rules belong in `assets.md`.
- Only the account UI uses this wrapper. Checklist and template controls retain their existing dialog implementations. Reusing the wrapper elsewhere requires a separately assessed behavior change and relevant regression evidence.
- Preserve the bottom Sidebar account placement and divider, align its icon and label slots with existing utility controls, and keep the collapsed rail and mobile drawer operable. Do not reorder existing Tailwind class strings during edits.
- `AccountAvatar.vue` renders runtime profile data supplied by the existing Firebase auth observer, not a curated bundled asset or a new profile API. Prefer the Firebase user photo, use the Google provider photo when absent, and propagate the selected URL through the existing account/App/Sidebar event path without another observer or extra scopes. Permit only HTTPS image URLs; keep empty decorative alt text, `referrerpolicy="no-referrer"`, fixed geometry, an image-error account-icon fallback, and fallback reset when the source changes. Clear the photo in restoring/signed-out/unavailable states and retain the adjacent accessible identity text; no dependency or asset-library migration is needed.
- UI primitives do not own authentication, email delivery, session persistence, Firestore access, or account-data cleanup. Keep those contracts in Firebase services and account state, and verify modal integration and actual auth/data flows separately; installing Reka does not prove the integrated flow passes.

## 4. Git Hooks (Husky)

- Purpose: Enforce quality checks before commit.
- How: A pre-commit hook runs lint-staged to lint/format staged files only.
- Where: `.husky/pre-commit`, `.lintstagedrc.json`, `package.json` ("prepare": "husky").
- Test: Stage a file and run `npx lint-staged`, or make a commit.

## 5. Development Workflow

- Format all files: `npm run format`
- Lint check: `npm run lint`
- Lint with fixes: `npm run lint:fix`
- Validate (lint + format check): `npm run validate`
- Check application types and checker contracts: `npm run typecheck`
- Pre-commit: lint-staged runs automatically on staged files
- GitHub Actions runs `npm run verify:feature` on macOS and Windows and the core smoke in the Linux test container on pull requests and pushes to `main`; see `.github/workflows/test.yml`.
- Maintain the pinned image digest in `docker/Dockerfile` and the matching Playwright version in `docker/test-entrypoint.sh` together with the lockfile; verify both supported architectures and rerun the container checks when upgrading.

## 6. Editor Integration (VS Code)

- Format on Save with Prettier as the default formatter
- ESLint code actions on save (explicit)
- Tailwind class regex support for better IntelliSense
- Source: `.vscode/settings.json`

## 7. Exceptions and Overrides

- Prefer adjusting configuration over inline disables
- If a one-off exception is necessary, keep scope minimal and include rationale, e.g.:
  `// eslint-disable-next-line <rule> -- reason`

## 8. Maintenance

- Update this document’s summaries when configuration changes
- Configuration files are the source of truth; this document emphasizes principles and usage

## 9. Future Considerations

- Evaluate optional tools against demonstrated gaps, maintenance cost, and compatibility rather than fixed size thresholds:
  - `eslint-plugin-unicorn`: select rules that prevent recurring issues without excessive noise.
  - `stylelint`: consider it when CSS or Vue style defects warrant dedicated checks.
  - `eslint-plugin-i18n-json`: consider it for uncovered localization risks; existing tests already check locale key parity.
