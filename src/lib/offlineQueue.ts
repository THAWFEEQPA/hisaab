import type { MoneyEntry } from '../types/hisaab';

const QUEUE_KEY = 'hisaab_offline_queue_v1';

export interface QueuedMutation {
  clientId: string;
  entry: MoneyEntry;
  queuedAt: string;
}

export function loadOfflineQueue(): QueuedMutation[] {
  try {
    const raw = localStorage.getItem(QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as QueuedMutation[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveOfflineQueue(queue: QueuedMutation[]): void {
  try {
    localStorage.setItem(QUEUE_KEY, JSON.stringify(queue));
  } catch {
    // Ignore storage quota errors in restricted environments
  }
}

/**
 * Enqueues an entry idempotently by clientId so retries never create duplicates.
 */
export function enqueueOfflineEntry(entry: MoneyEntry): QueuedMutation[] {
  const queue = loadOfflineQueue();
  const exists = queue.some((item) => item.clientId === entry.clientId);
  if (exists) return queue;

  const updated: QueuedMutation[] = [
    ...queue,
    {
      clientId: entry.clientId,
      entry,
      queuedAt: new Date().toISOString(),
    },
  ];
  saveOfflineQueue(updated);
  return updated;
}

export function removeQueuedEntries(clientIds: string[]): QueuedMutation[] {
  const idSet = new Set(clientIds);
  const updated = loadOfflineQueue().filter((item) => !idSet.has(item.clientId));
  saveOfflineQueue(updated);
  return updated;
}
