import type { BatchRef } from './types';

export const classLevels = Array.from({ length: 12 }, (_, i) => i + 1);

export function batchLabel(batch: BatchRef | null | undefined) {
  if (!batch) return '';
  return batch.classLevel ? `Class ${batch.classLevel} · ${batch.name}` : batch.name;
}
