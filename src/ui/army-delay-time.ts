const minuteMs = 60_000;
const pad = (value: number) => String(value).padStart(2, '0');
const arrivalFormatter = new Intl.DateTimeFormat(undefined, {
  weekday: 'short', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit',
  hourCycle: 'h23', timeZoneName: 'short',
});
const compactArrivalFormatter = new Intl.DateTimeFormat(undefined, {
  weekday: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});

export function formatLocalArrival(epochMs: number, compact = false): string {
  return Number.isFinite(epochMs) ? (compact ? compactArrivalFormatter : arrivalFormatter).format(epochMs) : '—';
}

export function localArrivalFields(epochMs: number) {
  const date = new Date(epochMs);
  return {
    day: `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`,
    time: `${pad(date.getHours())}:${pad(date.getMinutes())}`,
  };
}

/** A local clock reading can occur twice when daylight saving time ends. */
export function localArrivalCandidates(day: string, time: string): number[] {
  const dateParts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  const timeParts = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(time);
  if (!dateParts || !timeParts) return [];
  const [, year, month, date] = dateParts.map(Number);
  const [, hour, minute] = timeParts.map(Number);
  const encoded = Date.UTC(year, month - 1, date, hour, minute);
  const offsets = new Set([-1, 0, 1].map(days => new Date(encoded + days * 86_400_000).getTimezoneOffset()));
  return [...offsets].map(offset => encoded + offset * minuteMs).filter(epoch => {
    const fields = localArrivalFields(epoch);
    return fields.day === day && fields.time === time;
  }).sort((a, b) => a - b);
}

export function formatWaitingTime(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return '—';
  if (ms === 0) return '0m';
  if (ms < minuteMs) return `${Math.ceil(ms / 1_000)}s`;
  const minutes = Math.ceil(ms / minuteMs);
  const hours = Math.floor(minutes / 60);
  return hours ? `${hours}h ${minutes % 60}m` : `${minutes}m`;
}
