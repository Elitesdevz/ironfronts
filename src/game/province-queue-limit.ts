export const PROVINCE_QUEUE_LIMIT = 8;

export function provinceQueueLimitReason(kind: 'training' | 'construction', count: number): string | undefined {
  if (count < PROVINCE_QUEUE_LIMIT) return undefined;
  const label = kind === 'training' ? 'Training' : 'Construction';
  return `${label} queue is full. Up to ${PROVINCE_QUEUE_LIMIT} orders per province.`;
}
