/*
================================================================================
File: source/composables/useTemplates.ts
Description: Composable to manage personal checklist templates state and CRUD
             operations using the TemplateService.
Author: Sheng-Wei Chang
License: MIT (SPDX: MIT)
Created: 2026-10-13
================================================================================
*/

// -----------------------------------------------------------------------------
// Imports
// -----------------------------------------------------------------------------

import { getCurrentInstance, onMounted, onUnmounted, readonly, ref } from 'vue';

import type { TemplateDTO, TemplateInput } from '../models/contracts';
import type { SaveReceipt } from '../services/serviceEvents';
import type { StorageErrorCode } from '../services/storageTypes';
import type { TemplateDataService } from '../services/templateDataService';
import { TemplateService } from '../services/templateService';
import { describeOperationError } from '../utils/operationErrors';

/**
 * Composable for managing personal checklist templates
 * @returns {object} Templates management API with state and CRUD operations
 */
export function useTemplates(
  onTemplatesCommitted?: () => void,
  templateService: TemplateDataService = new TemplateService()
) {
  // ---------------------------------------------------------------------------
  // Service initialization
  // ---------------------------------------------------------------------------

  let disposed = false;
  let mounted = false;
  const lastWrite = ref<SaveReceipt | null>(null);

  // ---------------------------------------------------------------------------
  // State
  // ---------------------------------------------------------------------------

  const templates = ref<TemplateDTO[]>([]);
  const isLoading = ref(false);
  const error = ref<string | null>(null);
  const storageHealth = ref<StorageErrorCode | null>(null);
  const operationError = ref<StorageErrorCode | null>(null);
  const refreshAfterSaveFailed = ref(false);

  const unsubscribe = templateService.subscribe((event) => {
    if (disposed) return;
    if (event.type === 'external-change') {
      if (mounted) loadTemplates();
    } else if (event.type === 'committed') {
      lastWrite.value = event.receipt;
      onTemplatesCommitted?.();
    } else if (lastWrite.value?.id === event.receipt.id) {
      lastWrite.value = event.receipt;
    }
  });

  if (getCurrentInstance()) {
    onMounted(() => {
      mounted = true;
    });
    onUnmounted(dispose);
  }

  // ---------------------------------------------------------------------------
  // Functions
  // ---------------------------------------------------------------------------

  /**
   * Load all templates from storage
   * @returns {boolean} Whether the data was read successfully.
   */
  function loadTemplates(): boolean {
    if (disposed) return false;
    try {
      templates.value = templateService.getTemplates();
      storageHealth.value = null;
      refreshAfterSaveFailed.value = false;
      return true;
    } catch (caught) {
      const e = describeOperationError(caught);
      storageHealth.value = e.code;
      error.value = `Error loading templates: ${e.message}`;
      return false;
    }
  }

  /**
   * Create a template from an existing checklist snapshot
   * @param {string} checklistId - Source checklist ID
   * @param {string} templateName - Name for the new template
   * @returns {Promise<object|null>} Created template or null on error
   */
  async function saveAsTemplate(
    checklistId: string,
    templateName: string
  ): Promise<TemplateDTO | null> {
    if (disposed) return null;
    try {
      const result = await templateService.createFromChecklist(checklistId, templateName);
      if (disposed) return null;
      operationError.value = null;
      refreshAfterSaveFailed.value = !loadTemplates();
      return result;
    } catch (caught) {
      if (disposed) return null;
      const e = describeOperationError(caught);
      operationError.value = e.code;
      error.value = `Error saving template: ${e.message}`;
      return null;
    }
  }

  /**
   * Delete a template by ID
   * @param {string} templateId - Template ID to delete
   * @returns {Promise<boolean>} Whether the template was deleted
   */
  async function deleteTemplate(templateId: string): Promise<boolean> {
    if (disposed) return false;
    try {
      await templateService.deleteTemplate(templateId);
      if (disposed) return false;
      operationError.value = null;
      refreshAfterSaveFailed.value = !loadTemplates();
      return true;
    } catch (caught) {
      if (disposed) return false;
      const e = describeOperationError(caught);
      operationError.value = e.code;
      error.value = `Error deleting template: ${e.message}`;
      return false;
    }
  }

  /**
   * Rename a template
   * @param {string} templateId - Template ID
   * @param {string} newName - New template name
   * @returns {Promise<object|null>} Updated template or null on error
   */
  async function renameTemplate(templateId: string, newName: string): Promise<TemplateDTO | null> {
    if (disposed) return null;
    try {
      const existing = templateService.getTemplateById(templateId);
      if (!existing) return null;
      const result = await templateService.updateTemplate({ ...existing, name: newName }, existing);
      if (disposed) return null;
      operationError.value = null;
      refreshAfterSaveFailed.value = !loadTemplates();
      return result;
    } catch (caught) {
      if (disposed) return null;
      const e = describeOperationError(caught);
      operationError.value = e.code;
      error.value = `Error renaming template: ${e.message}`;
      return null;
    }
  }

  /**
   * Apply a template to a new checklist, generating categories and items
   * @param {string} templateId - Template ID to apply
   * @param {string} checklistId - Target checklist ID
   * @returns {object|null} Object with categories and items, or null on error
   */
  function applyTemplate(templateId: string, checklistId: string) {
    if (disposed) return null;
    try {
      return templateService.applyToNewChecklist(templateId, checklistId);
    } catch (caught) {
      const e = describeOperationError(caught);
      operationError.value = e.code;
      error.value = `Error applying template: ${e.message}`;
      return null;
    }
  }

  /**
   * Save an edited template snapshot.
   * @param {object} templateData - Complete edited template data
   * @param {object} [expectedTemplate] - Template state at the start of editing
   * @returns {Promise<object|null>} Updated template or null on error
   */
  async function updateTemplate(
    templateData: TemplateInput & { id: string },
    expectedTemplate?: TemplateInput
  ): Promise<TemplateDTO | null> {
    if (disposed) return null;
    try {
      const result = await templateService.updateTemplate(templateData, expectedTemplate);
      if (disposed) return null;
      operationError.value = null;
      refreshAfterSaveFailed.value = !loadTemplates();
      return result;
    } catch (caught) {
      if (disposed) return null;
      const e = describeOperationError(caught);
      operationError.value = e.code;
      error.value = `Error updating template: ${e.message}`;
      return null;
    }
  }

  /**
   * Get the TemplateService instance (for direct access when needed)
   * @returns {TemplateService} The template service instance
   */
  function getService() {
    return templateService;
  }

  /** Release the owning source scope without removing saved data. */
  function dispose(): void {
    if (disposed) return;
    disposed = true;
    mounted = false;
    unsubscribe();
    templateService.dispose();
    templates.value = [];
    lastWrite.value = null;
    error.value = null;
    storageHealth.value = null;
    operationError.value = null;
    refreshAfterSaveFailed.value = false;
  }

  return {
    // State
    templates: readonly(templates),
    isLoading: readonly(isLoading),
    error: readonly(error),
    storageHealth: readonly(storageHealth),
    operationError: readonly(operationError),
    refreshAfterSaveFailed: readonly(refreshAfterSaveFailed),

    lastWrite: readonly(lastWrite),

    // Operations
    dispose,
    loadTemplates,
    saveAsTemplate,
    deleteTemplate,
    renameTemplate,
    applyTemplate,
    updateTemplate,
    getService,
  };
}
