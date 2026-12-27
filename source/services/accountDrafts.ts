import { shallowReactive } from 'vue';

export interface Draft {
  value: string;
  newId?: string;
  saving?: boolean;
  error?: 'invalidDetails' | 'storageFailed';
}

// Volatile edits belong to their original tab. Keep protecting them even if
// the current snapshot no longer includes the list, or its editor unmounts.
export const retained = shallowReactive(new Map<string, Map<string, Draft>>());
// An editor may disappear when another tab processes the same receipt.
export const corrections = shallowReactive(
  new Map<
    string,
    {
      owner: string;
      label: string;
      values: Record<string, string>;
    }
  >()
);
export const draftKey = (owner: string, list: string) => JSON.stringify([owner, list]);

/** Return only drafts whose original account has been readmitted. */
export function displacedAccountDrafts(owner: string, visibleId?: string) {
  return Array.from(retained, ([key, fields]) => {
    const [selectionKey, id] = JSON.parse(key) as [string, string];
    if (selectionKey !== owner || id === visibleId) return [];
    const inputs = Array.from(fields.values());
    return [{ key, id, inputs, saving: inputs.some((input) => input.saving) }];
  }).flat();
}
