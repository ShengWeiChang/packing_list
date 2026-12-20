/*
================================================================================
File: source/services/serviceEvents.ts
Description: Source-scoped change notifications and write acknowledgement contracts.
License: MIT (SPDX: MIT)
================================================================================
*/

import type { HistoryPatch } from './historyPatch';

/** One write's evidence, never an aggregate claim that all changes are synchronized. */
export interface SaveReceipt {
  id: string;
  local: 'persisted' | 'unconfirmed';
  remote: 'not-applicable' | 'pending' | 'acknowledged' | 'rejected' | 'unconfirmed';
  error?: { code: string; message: string };
}

export type ServiceEvent =
  | { type: 'external-change' }
  | { type: 'committed'; receipt: SaveReceipt; history?: HistoryPatch }
  | { type: 'persistence'; receipt: SaveReceipt };

/** A service instance belongs to one source scope; disposal only releases observers. */
export class ServiceEvents {
  private listeners = new Set<(event: ServiceEvent) => void>();

  /** Subscribe until explicitly released or the owning service is disposed. */
  subscribe(listener: (event: ServiceEvent) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Notify observers without turning a successful write into a failed mutation. */
  protected publish(event: ServiceEvent): void {
    for (const listener of this.listeners) {
      try {
        listener(event);
      } catch (error) {
        console.warn('Data source observer failed', error);
      }
    }
  }

  /** Release observers; this does not delete data or cancel in-flight writes. */
  dispose(): void {
    this.listeners.clear();
  }
}
