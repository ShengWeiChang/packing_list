import { usePackingLists } from '../../source/composables/usePackingLists';
import { useTemplates } from '../../source/composables/useTemplates';
import type { DataService } from '../../source/services/dataService';
import type { SaveReceipt, ServiceEvent } from '../../source/services/serviceEvents';
import type { TemplateDataService } from '../../source/services/templateDataService';

/** Compile the real injectable service, readonly receipt and local-view contracts. */
export function checkDataSourceContracts(data: DataService, templates: TemplateDataService) {
  const packing = usePackingLists(data);
  const template = useTemplates(undefined, templates);
  const synchronousRead: boolean = template.loadTemplates();
  const unsubscribe: () => void = data.subscribe((event: ServiceEvent) => {
    if (event.type === 'committed') {
      const receipt: SaveReceipt = event.receipt;
      // @ts-expect-error -- Guest persistence must not masquerade as a remote success boolean.
      const acknowledged: boolean = receipt.remote;
      void acknowledged;
    }
  });
  if (packing.lastWrite.value) {
    // @ts-expect-error -- Consumers cannot claim a write is acknowledged by mutating evidence.
    packing.lastWrite.value.remote = 'acknowledged';
  }
  // @ts-expect-error -- A network Promise cannot implement the synchronous local-view read contract.
  const networkRead: TemplateDataService['getTemplates'] = async () => [];
  packing.dispose();
  template.dispose();
  unsubscribe();
  return { synchronousRead, networkRead };
}
