/*
================================================================================
File: source/composables/usePackingLists.ts
Description: Composable to manage checklists, categories and items state and CRUD
             operations using the configured data service.
Author: Sheng-Wei Chang
License: MIT (SPDX: MIT)
Created: 2025-09-19
================================================================================
*/

// -----------------------------------------------------------------------------
// Imports
// -----------------------------------------------------------------------------

import type { Ref } from 'vue';
import { computed, getCurrentInstance, onMounted, onUnmounted, readonly, ref, watch } from 'vue';

import i18n from '../i18n';
import { Category } from '../models/Category';
import { Checklist } from '../models/Checklist';
import type {
  CategoryDTO,
  CategoryInput,
  CategoryMutation,
  ChecklistDTO,
  ChecklistInput,
  ChecklistMutation,
  ItemDTO,
  ItemInput,
  ItemMutation,
  Mutation,
} from '../models/contracts';
import { Item } from '../models/Item';
import type { DataService } from '../services/dataService';
import type { HistoryPatch } from '../services/historyPatch';
import { LocalStorageService } from '../services/localStorageService';
import type { SaveReceipt } from '../services/serviceEvents';
import { StorageError } from '../services/storageTransaction';
import type {
  ChecklistSourceOptions,
  CommittedItem,
  StorageErrorCode,
  StoredChecklist,
  StoredRecord,
} from '../services/storageTypes';
import { debounce } from '../utils/helpers';
import { describeOperationError } from '../utils/operationErrors';
import { useUndoHistory } from './useUndoHistory';

const PACKING_HISTORY_LIMIT = 50;

/** Initialization uses models; later service reads can supply plain DTOs. */
type EntityState<T> = T & { toJSON?: () => T };
type EditBaseline<T extends { id: string }> = Mutation<T> & { toJSON?: () => T };
type CollectionView<T> = Readonly<Ref<readonly Readonly<EntityState<T>>[]>>;

export interface ItemBatchOptions {
  recordHistory?: boolean;
  fields?: (keyof ItemDTO)[];
  expectedItems?: EditBaseline<ItemDTO>[];
}

/**
 * Require the user's observed state before submitting a field-level change.
 * @param {object|undefined} value - Entity observed before editing.
 * @returns {object} Detached baseline.
 */
function requireEditBaseline<T extends { id: string }>(
  value: EditBaseline<T> | null | undefined
): Mutation<T> {
  if (!value) throw new StorageError('conflict', 'The edited record no longer exists');
  return value.toJSON?.() ?? { ...value };
}

/**
 * Composable for managing packing list state and operations
 * @returns {object} Packing list management API with state, computed properties and CRUD operations
 */
export function usePackingLists(dataService: DataService = new LocalStorageService()) {
  // ---------------------------------------------------------------------------
  // Service initialization
  // ---------------------------------------------------------------------------

  let disposed = false;
  let mounted = false;
  let initializationRevision = 0;
  const lastWrite = ref<SaveReceipt | null>(null);
  const refreshFromSource = debounce(() => {
    if (!disposed) void initialize();
  }, 50);

  if (getCurrentInstance()) {
    onMounted(() => {
      mounted = true;
    });
    onUnmounted(dispose);
  }

  // ---------------------------------------------------------------------------
  // State
  // ---------------------------------------------------------------------------

  const checklists = ref<EntityState<ChecklistDTO>[]>([]);
  const categories = ref<EntityState<CategoryDTO>[]>([]);
  const items = ref<EntityState<ItemDTO>[]>([]);
  const selectedChecklistId = ref<string | null>(null);
  const isLoading = ref(false);
  const error = ref<string | null>(null);
  const storageHealth = ref<StorageErrorCode | null>(null);
  const operationError = ref<StorageErrorCode | null>(null);
  const operationErrorVersion = ref(0);
  const refreshAfterSaveFailed = ref(false);
  let postCommitRefreshes = 0;
  const packingHistory = useUndoHistory<HistoryPatch>(
    PACKING_HISTORY_LIMIT,
    (entry, undo, isCurrent, onCommitted) =>
      applyPackingHistoryEntry(entry, undo ? 'before' : 'after', isCurrent, onCommitted)
  );
  const lastPackingHistoryAction = ref<{
    checklistId: string;
    direction: 'undo' | 'redo';
    eventVersion: number;
  } | null>(null);
  const historyBarrierVersion = ref(0);
  const historyEventVersion = ref(0);
  const packingBatchVersions = new WeakMap<readonly CommittedItem[], number>();
  /** Clear existing history and expose an explanation for an unsupported mutation. */
  function invalidateHistoryForUnsupportedChange() {
    if (!packingHistory.canUndo.value && !packingHistory.canRedo.value) return;
    packingHistory.clear();
    historyBarrierVersion.value += 1;
    historyEventVersion.value += 1;
  }
  let selectionRevision = 0;
  let itemsRequestRevision = 0;
  let categoriesRequestRevision = 0;

  const unsubscribe = dataService.subscribe((event) => {
    if (disposed) return;
    if (event.type === 'external-change') {
      if (!mounted) return;
      invalidateHistoryForUnsupportedChange();
      itemsRequestRevision += 1;
      categoriesRequestRevision += 1;
      refreshFromSource();
    } else if (event.type === 'committed') {
      lastWrite.value = event.receipt;
      if (event.history) {
        packingHistory.record(event.history);
        historyEventVersion.value += 1;
      }
    } else if (lastWrite.value?.id === event.receipt.id) {
      lastWrite.value = event.receipt;
    }
  });

  // ---------------------------------------------------------------------------
  // Computed properties
  // ---------------------------------------------------------------------------

  const selectedChecklist = computed<Readonly<EntityState<ChecklistDTO>> | undefined>(() =>
    checklists.value.find((cl) => cl.id === selectedChecklistId.value)
  );
  const totalItems = computed(() => items.value.length);
  const packedItems = computed(() => items.value.filter((item) => item.isPacked).length);
  const progress = computed(() => {
    if (totalItems.value === 0) return 0;
    return Math.round((packedItems.value / totalItems.value) * 100);
  });
  const canUndoPackingChange = packingHistory.canUndo;
  const canRedoPackingChange = packingHistory.canRedo;

  // ---------------------------------------------------------------------------
  // Functions
  // ---------------------------------------------------------------------------

  /**
   * Read the checklist last opened in this browser profile.
   * @returns {string|null} Stored checklist ID, if available
   */
  function getLastOpenedChecklistId() {
    return dataService.getLastOpenedChecklistId();
  }

  /**
   * Persist or clear the last opened checklist without blocking the current UI.
   * @param {string|null} checklistId - Checklist ID to persist
   */
  function persistLastOpenedChecklistId(checklistId: string | null) {
    if (!disposed) dataService.setLastOpenedChecklistId(checklistId);
  }

  /**
   * Return the canonical ID that appears at the top of the descending Sidebar.
   * @returns {string|null} Highest-order checklist ID, if available
   */
  function getSidebarTopChecklistId() {
    return checklists.value.at(-1)?.id || null;
  }

  /**
   * Keep a valid in-memory selection, otherwise restore the saved selection or
   * recover to the checklist shown first in the Sidebar.
   */
  function resolveSelectedChecklist() {
    if (checklists.value.some((checklist) => checklist.id === selectedChecklistId.value)) {
      return;
    }

    if (!selectedChecklistId.value) {
      const lastOpenedChecklistId = getLastOpenedChecklistId();
      if (checklists.value.some((checklist) => checklist.id === lastOpenedChecklistId)) {
        selectedChecklistId.value = lastOpenedChecklistId;
        return;
      }
    }

    selectedChecklistId.value = getSidebarTopChecklistId();
    if (!selectedChecklistId.value) {
      persistLastOpenedChecklistId(null);
    }
  }

  /**
   * Generic wrapper for async data operations with error handling and loading state
   * @param {Function} loader - Async function to execute
   * @param {string} errorMessage - Error message prefix for failures
   * @param {boolean} [isRead=false] - Whether this operation reads existing data.
   * @returns {Promise<*>} Result from loader function or null on error
   */
  async function loadData<T>(
    loader: () => T | Promise<T>,
    errorMessage: string,
    isRead = false
  ): Promise<T | null> {
    if (disposed) return null;
    isLoading.value = true;
    try {
      const result = await loader();
      if (disposed) return null;
      if (!isRead) {
        operationError.value = null;
        refreshAfterSaveFailed.value = false;
      }
      return result;
    } catch (caught) {
      if (disposed) return null;
      const e = describeOperationError(caught);
      error.value = `${errorMessage}: ${e.message}`;
      if (isRead) {
        storageHealth.value = e.code;
        if (postCommitRefreshes) refreshAfterSaveFailed.value = true;
      } else {
        operationError.value = e.code;
        operationErrorVersion.value += 1;
      }
      return null;
    } finally {
      if (!disposed) isLoading.value = false;
    }
  }

  /** Refresh visible state after a successful commit without misreporting the write.
   * @param {Function} refresh - Refresh operation to run.
   */
  async function refreshAfterCommit<T>(refresh: () => T | Promise<T>): Promise<void> {
    postCommitRefreshes += 1;
    try {
      await refresh();
    } finally {
      postCommitRefreshes -= 1;
    }
  }

  /** Dismiss an error only if it still belongs to the cancelled operation.
   * @param {number} version - Error revision captured by the editor.
   */
  function clearOperationError(version: number) {
    if (operationErrorVersion.value === version) operationError.value = null;
  }

  /**
   * Clear packing-only undo and redo history.
   * History is scoped to this browser tab and can span checklists.
   */
  function clearPackingHistory() {
    packingHistory.clear();
  }

  /** Apply the recorded change without navigating away from the selected checklist. */
  async function applyPackingHistoryEntry(
    entry: HistoryPatch,
    direction: 'before' | 'after',
    isCurrent: () => boolean,
    onCommitted: () => void
  ): Promise<boolean> {
    const result = await loadData(
      () =>
        dataService.applyHistory(
          entry,
          direction === 'before',
          () => !disposed && isCurrent(),
          () => {
            if (disposed) return;
            onCommitted();
            historyEventVersion.value += 1;
            lastPackingHistoryAction.value = {
              checklistId: entry.checklistId,
              direction: direction === 'before' ? 'undo' : 'redo',
              eventVersion: historyEventVersion.value,
            };
          }
        ),
      'Error applying history'
    );
    if (!result) return false;
    await refreshAfterCommit(async () => {
      await getChecklists();
      if (selectedChecklistId.value) {
        await getCategories();
        await getItems();
      }
    });
    return true;
  }

  /** Undo the latest category-wide packing status change. */
  const undoPackingChange = packingHistory.undo;

  /** Redo the latest undone category-wide packing status change. */
  const redoPackingChange = packingHistory.redo;

  /**
   * Toggle the packed status of an item
   * @param {object} item - Item object to toggle
   * @returns {Promise<void>}
   */
  async function toggleItemPacked(item: ItemDTO): Promise<void> {
    const updatedItem = new Item({ ...item, isPacked: !item.isPacked });
    await updateItem(updatedItem);
  }

  /**
   * Initialize data by loading all checklists, categories and items from storage
   * @returns {Promise<void>}
   */
  async function initialize(): Promise<void> {
    if (disposed) return;
    const revision = ++initializationRevision;
    // Load the entire storage once to avoid multiple JSON.parse calls
    try {
      isLoading.value = true;
      error.value = null;
      const raw = await dataService.getData();
      if (disposed || revision !== initializationRevision) return;
      storageHealth.value = null;
      refreshAfterSaveFailed.value = false;

      // Normalize legacy defaults in memory without modifying stored data.
      const rawChecklists = raw.checklists || [];
      const preChecklists = rawChecklists.map((cl, index) => {
        if (typeof cl.order === 'undefined') {
          return Checklist.fromJSON({ ...cl, order: index });
        }
        return Checklist.fromJSON(cl);
      });
      const preCategories = (raw.categories || []).map((cat) => Category.fromJSON(cat));
      const preItems = (raw.items || []).map((it) => Item.fromJSON(it));

      // Sort checklists by order
      preChecklists.sort((a, b) => (a.order || 0) - (b.order || 0));

      // Load checklists and restore the user's saved context when possible.
      checklists.value = preChecklists;
      resolveSelectedChecklist();

      // Load categories and items for the currently selected checklist
      if (selectedChecklistId.value) {
        categories.value = preCategories.filter((c) => c.checklistId === selectedChecklistId.value);
        items.value = preItems.filter((i) => i.checklistId === selectedChecklistId.value);
      } else {
        categories.value = [];
        items.value = [];
      }
    } catch (caught) {
      if (disposed || revision !== initializationRevision) return;
      const e = describeOperationError(caught);
      storageHealth.value = e.code;
      error.value = `Error initializing data: ${e.message}`;
    } finally {
      if (!disposed && revision === initializationRevision) isLoading.value = false;
    }
  }

  // -----------------------------------------------------------------------------
  // CHECKLIST CRUD OPERATIONS
  // -----------------------------------------------------------------------------

  /**
   * Create a new checklist with optional data source
   * @param {object} checklistData - Checklist data to create
   * @param {object} [options] - Creation options { source: 'recommended'|'empty'|'template', seedData }
   * @returns {Promise<object|null>} Created checklist object or null on error
   */
  async function createChecklist(
    checklistData: ChecklistInput,
    options: ChecklistSourceOptions = {}
  ): Promise<ChecklistDTO | null> {
    const result = await loadData(
      () => dataService.createChecklist(checklistData, options),
      'Error creating checklist'
    );
    if (result) {
      await refreshAfterCommit(getChecklists);
      if (!disposed && !refreshAfterSaveFailed.value) selectedChecklistId.value = result.id;
      return result;
    }
    return null;
  }

  /**
   * Get all checklists from storage
   * @returns {Promise<Array>} Array of checklist objects sorted by order
   */
  async function getChecklists(): Promise<EntityState<ChecklistDTO>[]> {
    const result = await loadData(
      () => dataService.getChecklists(),
      'Error getting checklists',
      true
    );
    if (disposed || !result) return checklists.value;

    checklists.value = result.sort((a, b) => (a.order || 0) - (b.order || 0));
    resolveSelectedChecklist();
    return checklists.value;
  }

  /**
   * Update an existing checklist
   * @param {object} checklistData - Updated checklist data (must include id)
   * @param {object} [editBaseline] - Checklist before editing.
   * @returns {Promise<object|null>} Updated checklist or null on error
   */
  async function updateChecklist(
    checklistData: ChecklistMutation,
    editBaseline?: EditBaseline<ChecklistDTO>
  ): Promise<ChecklistDTO | null> {
    const expected =
      editBaseline ?? checklists.value.find((checklist) => checklist.id === checklistData.id);
    const result = await loadData(
      () => dataService.updateChecklist(checklistData, requireEditBaseline(expected)),
      'Error updating checklist'
    );
    if (result) {
      await refreshAfterCommit(getChecklists);
      return result;
    }
    return null;
  }

  /**
   * Update multiple checklists in a single transaction
   * This prevents race conditions when updating multiple checklists in parallel
   * @param {Array<object>} checklistsData - Array of checklist data to update
   * @param {Array<object>} [editBaseline] - Checklists before dragging.
   * @returns {Promise<Array<object>|null>} Array of updated checklists or null on error
   */
  async function updateMultipleChecklists(
    checklistsData: ChecklistMutation[],
    editBaseline?: EditBaseline<ChecklistDTO>[]
  ): Promise<StoredChecklist[] | null> {
    const expected = (editBaseline ?? checklists.value).map((checklist) =>
      requireEditBaseline(checklist)
    );
    const result = await loadData(
      () =>
        dataService.updateMultipleChecklists(
          checklistsData.map((checklist) => ({
            ...requireEditBaseline(expected.find((entry) => entry.id === checklist.id)),
            order: checklist.order,
          })),
          expected
        ),
      'Error updating checklists'
    );
    if (result) {
      await refreshAfterCommit(getChecklists);
      return result;
    }
    return null;
  }

  /**
   * Delete a checklist and update selection if needed
   * @param {string} checklistId - Checklist ID to delete
   * @returns {Promise<boolean>} Whether the deletion was committed.
   */
  async function deleteChecklist(checklistId: string): Promise<boolean> {
    const deleted = await loadData(async () => {
      await dataService.deleteChecklist(checklistId);
      return true;
    }, 'Error deleting checklist');
    if (!deleted) return false;
    await refreshAfterCommit(getChecklists);
    return true;
  }

  /**
   * Duplicate an existing checklist with all its categories and items
   * @param {string} checklistId - Checklist ID to duplicate
   * @returns {Promise<object|null>} Duplicated checklist or null on error
   */
  async function duplicateChecklist(checklistId: string): Promise<ChecklistDTO | null> {
    const copySuffix = i18n.global.t('common.copySuffix');
    const result = await loadData(
      () => dataService.duplicateChecklist(checklistId, copySuffix),
      'Error duplicating checklist'
    );
    if (result) {
      await refreshAfterCommit(getChecklists);
      return result;
    }
    return null;
  }

  // -----------------------------------------------------------------------------
  // CATEGORY CRUD OPERATIONS
  // -----------------------------------------------------------------------------

  /**
   * Create a new category in the current checklist
   * @param {object} categoryData - Category data to create
   * @returns {Promise<object|null>} Created category or null on error
   */
  async function createCategory(categoryData: CategoryInput): Promise<CategoryDTO | null> {
    if (!selectedChecklistId.value) return null;
    const result = await loadData(
      () => dataService.createCategory(selectedChecklistId.value!, categoryData),
      'Error creating category'
    );
    if (result) {
      await refreshAfterCommit(getCategories);
      return result;
    }
    return null;
  }

  /**
   * Get all categories for the current checklist
   * @returns {Promise<Array>} Array of category objects sorted by order
   */
  async function getCategories(): Promise<EntityState<CategoryDTO>[]> {
    const checklistId = selectedChecklistId.value;
    const selectionAtStart = selectionRevision;
    const requestRevision = ++categoriesRequestRevision;
    if (!checklistId) {
      categories.value = [];
      return [];
    }
    const result = await loadData(
      () => dataService.getCategories(checklistId),
      'Error getting categories',
      true
    );
    if (
      selectedChecklistId.value !== checklistId ||
      selectionRevision !== selectionAtStart ||
      categoriesRequestRevision !== requestRevision
    ) {
      return categories.value;
    }
    if (!result) return categories.value;
    categories.value = (result || []).sort((a, b) => (a.order || 0) - (b.order || 0));
    return categories.value;
  }

  /**
   * Update an existing category
   * @param {object} categoryData - Updated category data (must include id)
   * @param {object} [editBaseline] - Category before editing.
   * @returns {Promise<object|null>} Updated category or null on error
   */
  async function updateCategory(
    categoryData: CategoryMutation,
    editBaseline?: EditBaseline<CategoryDTO>
  ): Promise<CategoryDTO | null> {
    const expected =
      editBaseline ?? categories.value.find((category) => category.id === categoryData.id);
    const result = await loadData(
      () => dataService.updateCategory(categoryData, requireEditBaseline(expected)),
      'Error updating category'
    );
    if (!result) {
      return null;
    }
    await refreshAfterCommit(getCategories);
    return result;
  }

  /**
   * Reorder categories with one guarded storage write.
   * @param {Array<object>} categoryData - Updated categories.
   * @param {Array<object>} [editBaseline] - Categories before dragging.
   * @returns {Promise<Array<object>|null>} Committed categories or null on failure.
   */
  async function updateMultipleCategories(
    categoryData: CategoryMutation[],
    editBaseline?: EditBaseline<CategoryDTO>[]
  ): Promise<StoredRecord[] | null> {
    const expected = (editBaseline ?? categories.value).map((category) =>
      requireEditBaseline(category)
    );
    const result = await loadData(
      () =>
        dataService.updateMultipleCategories(
          categoryData.map((category) => ({
            ...requireEditBaseline(expected.find((entry) => entry.id === category.id)),
            order: category.order,
          })),
          expected
        ),
      'Error updating categories'
    );
    if (result) await refreshAfterCommit(getCategories);
    return result;
  }

  /**
   * Delete a category and all its items
   * @param {string} categoryId - Category ID to delete
   * @returns {Promise<boolean>} Whether the deletion was committed.
   */
  async function deleteCategory(categoryId: string): Promise<boolean> {
    const deleted = await loadData(async () => {
      await dataService.deleteCategory(categoryId);
      return true;
    }, 'Error deleting category');
    if (!deleted) return false;
    await refreshAfterCommit(() => Promise.all([getCategories(), getItems()]));
    return true;
  }

  /**
   * Duplicate an existing category with all its items
   * @param {string} categoryId - Category ID to duplicate
   * @returns {Promise<object|null>} Duplicated category or null on error
   */
  async function duplicateCategory(categoryId: string): Promise<CategoryDTO | null> {
    const copySuffix = i18n.global.t('common.copySuffix');
    const result = await loadData(
      () => dataService.duplicateCategory(categoryId, copySuffix),
      'Error duplicating category'
    );
    if (result) {
      await refreshAfterCommit(() => Promise.all([getCategories(), getItems()]));
      return result;
    }
    return null;
  }

  // -----------------------------------------------------------------------------
  // ITEM CRUD OPERATIONS
  // -----------------------------------------------------------------------------

  /**
   * Create a new item in the current checklist
   * @param {object} itemData - Item data to create
   * @returns {Promise<object|null>} Created item or null on error
   */
  async function createItem(itemData: ItemInput): Promise<ItemDTO | null> {
    if (!selectedChecklistId.value) return null;
    const result = await loadData(
      () => dataService.createItem(selectedChecklistId.value!, itemData),
      'Error creating item'
    );
    if (result) {
      await refreshAfterCommit(getItems);
      return result;
    }
    return null;
  }

  /**
   * Get all items for the current checklist sorted by category and item order
   * @returns {Promise<Array>} Array of item objects
   */
  async function getItems(): Promise<EntityState<ItemDTO>[]> {
    const checklistId = selectedChecklistId.value;
    const selectionAtStart = selectionRevision;
    const requestRevision = ++itemsRequestRevision;
    if (!checklistId) {
      items.value = [];
      return [];
    }
    const result = await loadData(
      () => dataService.getItems(checklistId),
      'Error getting items',
      true
    );
    if (
      selectedChecklistId.value !== checklistId ||
      selectionRevision !== selectionAtStart ||
      itemsRequestRevision !== requestRevision
    ) {
      return items.value;
    }
    if (!result) return items.value;
    items.value = (result || []).sort((a, b) => {
      // First sort by category order, then by item order within category
      const catA = categories.value.find((c) => c.id === a.categoryId);
      const catB = categories.value.find((c) => c.id === b.categoryId);
      const catOrderA = catA ? catA.order || 0 : 0;
      const catOrderB = catB ? catB.order || 0 : 0;

      if (catOrderA !== catOrderB) {
        return catOrderA - catOrderB;
      }
      return (a.order || 0) - (b.order || 0);
    });
    return items.value;
  }

  /**
   * Update an existing item
   * @param {object} itemData - Updated item data (must include id)
   * @param {object} [editBaseline] - Item before editing.
   * @returns {Promise<object|null>} Updated item or null on error
   */
  async function updateItem(
    itemData: ItemMutation,
    editBaseline?: EditBaseline<ItemDTO>
  ): Promise<ItemDTO | null> {
    const checklistId = selectedChecklistId.value;
    const selectionAtStart = selectionRevision;
    if (!checklistId) return null;
    const previousItem = items.value.find((item) => item.id === itemData.id);
    const result = await loadData(
      () =>
        dataService.updateItem(
          checklistId,
          itemData,
          requireEditBaseline(editBaseline ?? previousItem)
        ),
      'Error updating item'
    );
    if (result) {
      if (selectedChecklistId.value !== checklistId || selectionRevision !== selectionAtStart) {
        return result;
      }
      await refreshAfterCommit(getItems);
      if (selectedChecklistId.value !== checklistId || selectionRevision !== selectionAtStart) {
        return result;
      }
      return result;
    }
    return null;
  }

  /**
   * Update multiple existing items as one operation.
   * @param {Array<object>} itemData - Updated items
   * @param {object} [options] - Update behavior
   * @param {boolean} [options.recordHistory=false] - Whether to record one category packing change
   * @param {Array<string>} [options.fields] - Fields intentionally changed by a reorder.
   * @param {Array<object>} [options.expectedItems] - Items observed before the reorder.
   * @returns {Promise<Array<object>|null>} Updated items or null on error
   */
  async function updateMultipleItems(
    itemData: ItemMutation[],
    { recordHistory = false, fields, expectedItems }: ItemBatchOptions = {}
  ): Promise<CommittedItem[] | null> {
    const checklistId = selectedChecklistId.value;
    const selectionAtStart = selectionRevision;
    if (!checklistId || itemData.length === 0) return [];
    const itemIds = new Set(itemData.map((item) => item.id));
    const previousItems = items.value.filter((item) => itemIds.has(item.id));
    const baseline = (expectedItems ?? previousItems).map((item) => item.toJSON?.() ?? { ...item });
    // Drag baselines cover complete source/target categories, including filtered items.
    // Check their membership inside the write lock so another tab cannot add a tied order.
    const membershipCategories = new Set(
      fields?.includes('order') && expectedItems
        ? itemData
            .flatMap((item) => [
              item.categoryId,
              baseline.find((entry) => entry.id === item.id)?.categoryId,
            ])
            .filter((id): id is string => typeof id === 'string')
        : []
    );
    const expectedCategoryMembership = [...membershipCategories].map((categoryId) => ({
      categoryId,
      itemIds: baseline.filter((item) => item.categoryId === categoryId).map((item) => item.id),
    }));
    const result = await loadData(() => {
      const intendedItems = fields
        ? itemData.map((item) => {
            const expected = requireEditBaseline(baseline.find((entry) => entry.id === item.id));
            return {
              ...expected,
              ...Object.fromEntries(fields.map((field) => [field, item[field]])),
            };
          })
        : itemData;
      return dataService.updateMultipleItems(checklistId, intendedItems, baseline, {
        ...(expectedCategoryMembership.length ? { expectedCategoryMembership } : {}),
        ...(recordHistory
          ? {
              onCommitted: (before: ItemDTO[], after: CommittedItem[]) => {
                if (disposed) return;
                if (
                  before.some(
                    (item, index) =>
                      item.isPacked !== after[index]?.isPacked ||
                      item.isPending !== after[index]?.isPending
                  )
                ) {
                  packingBatchVersions.set(after, historyEventVersion.value);
                }
              },
            }
          : {}),
      });
    }, 'Error updating items');
    if (result) {
      if (selectedChecklistId.value !== checklistId || selectionRevision !== selectionAtStart) {
        return null;
      }
      await refreshAfterCommit(getItems);
      if (selectedChecklistId.value !== checklistId || selectionRevision !== selectionAtStart) {
        return null;
      }
      return result;
    }
    return null;
  }

  /**
   * Pack or unpack every item in a category as one undoable action.
   * @param {string} categoryId - Category ID
   * @param {boolean} isPacked - Target packed state
   * @returns {Promise<Array<object>|null>} Updated items or null on error
   */
  async function setCategoryPacked(
    categoryId: string,
    isPacked: boolean
  ): Promise<CommittedItem[] | null> {
    const categoryItems = items.value
      .filter((item) => item.categoryId === categoryId)
      .filter((item) => item.isPacked !== isPacked || (isPacked && item.isPending))
      .map(
        (item) =>
          new Item({
            ...item,
            isPacked,
            isPending: isPacked ? false : item.isPending,
          })
      );

    if (categoryItems.length === 0) return [];
    return updateMultipleItems(categoryItems, { recordHistory: true });
  }

  /**
   * Delete an item from the current checklist
   * @param {string} itemId - Item ID to delete
   * @returns {Promise<boolean>} Whether the deletion was committed.
   */
  async function deleteItem(itemId: string): Promise<boolean> {
    if (!selectedChecklistId.value) return false;
    const deleted = await loadData(async () => {
      await dataService.deleteItem(selectedChecklistId.value!, itemId);
      return true;
    }, 'Error deleting item');
    if (!deleted) return false;
    await refreshAfterCommit(getItems);
    return true;
  }

  /**
   * Duplicate an existing item within the same category
   * @param {string} itemId - Item ID to duplicate
   * @returns {Promise<object|null>} Duplicated item or null on error
   */
  async function duplicateItem(itemId: string): Promise<ItemDTO | null> {
    if (!selectedChecklistId.value) return null;
    const copySuffix = i18n.global.t('common.copySuffix');
    const checklistId = selectedChecklistId.value;
    const result = await loadData(
      () => dataService.duplicateItem(checklistId, itemId, copySuffix),
      'Error duplicating item'
    );
    if (result) {
      await refreshAfterCommit(getItems);
      return result;
    }
    return null;
  }

  /** Stop this immutable source scope; in-flight storage writes may still finish. */
  function dispose(): void {
    if (disposed) return;
    disposed = true;
    mounted = false;
    unsubscribe();
    refreshFromSource.cancel();
    dataService.dispose();
    packingHistory.clear();
    checklists.value = [];
    categories.value = [];
    items.value = [];
    selectedChecklistId.value = null;
    lastWrite.value = null;
    isLoading.value = false;
    error.value = null;
    storageHealth.value = null;
    operationError.value = null;
    refreshAfterSaveFailed.value = false;
  }

  // -----------------------------------------------------------------------------
  // Watchers
  // -----------------------------------------------------------------------------

  // Watch for checklist changes to load relevant items
  watch(
    selectedChecklistId,
    (newId, oldId) => {
      if (newId !== oldId) {
        // Scoped arrays belong to the previous checklist until their new reads succeed.
        categories.value = [];
        items.value = [];
        persistLastOpenedChecklistId(newId);
        selectionRevision += 1;
      }
    },
    { flush: 'sync' }
  );

  // Watch for checklist changes to load relevant items
  watch(selectedChecklistId, (newId) => {
    if (newId) {
      getItems();
    } else {
      items.value = [];
    }
  });

  // Watch for checklist changes to load relevant categories
  watch(selectedChecklistId, (newId) => {
    if (newId) {
      getCategories();
    } else {
      categories.value = [];
    }
  });

  // Keep unvalidated dates unknown: Vue's generic DeepReadonly narrows unknown to {}.
  const checklistsView: CollectionView<ChecklistDTO> = readonly(checklists);
  const categoriesView: CollectionView<CategoryDTO> = readonly(categories);
  const itemsView: CollectionView<ItemDTO> = readonly(items);

  return {
    // State (reactive data)
    checklists: checklistsView,
    categories: categoriesView,
    items: itemsView,
    selectedChecklistId,
    isLoading: readonly(isLoading),
    error: readonly(error),
    storageHealth: readonly(storageHealth),
    operationError: readonly(operationError),
    operationErrorVersion: readonly(operationErrorVersion),
    clearOperationError,
    lastWrite: readonly(lastWrite),
    refreshAfterSaveFailed: readonly(refreshAfterSaveFailed),

    // Computed
    selectedChecklist,
    totalItems,
    packedItems,
    progress,
    canUndoPackingChange,
    canRedoPackingChange,
    clearPackingHistory,
    historyBusy: packingHistory.isApplying,
    historyBarrierVersion: readonly(historyBarrierVersion),
    historyEventVersion: readonly(historyEventVersion),
    lastPackingHistoryAction: readonly(lastPackingHistoryAction),
    invalidateHistoryForUnsupportedChange,

    // System
    initialize,
    dispose,

    // CRUD Operations - Checklists
    createChecklist,
    getChecklists,
    updateChecklist,
    updateMultipleChecklists,
    deleteChecklist,
    duplicateChecklist,

    // CRUD Operations - Categories
    createCategory,
    getCategories,
    updateCategory,
    updateMultipleCategories,
    deleteCategory,
    duplicateCategory,

    // CRUD Operations - Items
    createItem,
    getItems,
    updateItem,
    updateMultipleItems,
    deleteItem,
    duplicateItem,

    // Item utilities
    toggleItemPacked,
    setCategoryPacked,
    getPackingBatchEventVersion: (result: readonly CommittedItem[]) =>
      packingBatchVersions.get(result),
    undoPackingChange,
    redoPackingChange,
  };
}
