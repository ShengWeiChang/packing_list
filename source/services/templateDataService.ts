/*
================================================================================
File: source/services/templateDataService.ts
Description: Template local-view contract consumed by a source-scoped composable.
License: MIT (SPDX: MIT)
================================================================================
*/

import type { TemplateService } from './templateService';

/** Reads use the source's local view; mutations retain their existing result contracts. */
export type TemplateDataService = Pick<
  TemplateService,
  | 'getTemplates'
  | 'getTemplateById'
  | 'createFromChecklist'
  | 'deleteTemplate'
  | 'updateTemplate'
  | 'applyToNewChecklist'
  | 'subscribe'
  | 'dispose'
>;
