export function fmt$$(n) {
  if (n == null) return '$0.0000';
  return `$${Number(n).toFixed(4)}`;
}

export function fmtNum(n) {
  if (n == null) return '0';
  if (n >= 1000) return `${(n / 1000).toFixed(1)}k`;
  return String(n);
}

/** Parse a timestamp that may be SQLite "YYYY-MM-DD HH:MM:SS" (no tz = UTC) or ISO 8601 */
function parseTs(ts) {
  if (!ts) return new Date(NaN);
  // SQLite format: "2026-05-24 23:34:02" — JS treats space-separated as local time, so force UTC
  const normalized = typeof ts === 'string' && /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}/.test(ts)
    ? ts.replace(' ', 'T') + (ts.includes('+') || ts.endsWith('Z') ? '' : 'Z')
    : ts;
  return new Date(normalized);
}

export function relativeTime(ts) {
  const diff = Date.now() - parseTs(ts).getTime();
  const s = Math.floor(diff / 1000);
  if (s < 60) return `${s}s ago`;
  if (s < 0)  return 'just now';
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  return parseTs(ts).toLocaleDateString();
}

export function shortTime(ts) {
  return parseTs(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

export const NODE_STATUS_COLORS = {
  completed: { dot: '#34c759', label: 'text-green',     bg: 'bg-green/10' },
  failed:    { dot: '#ef4444', label: 'text-red',       bg: 'bg-red/10' },
  running:   { dot: '#007AFF', label: 'text-blue',      bg: 'bg-blue/10' },
  skipped:   { dot: '#8282a0', label: 'text-secondary', bg: 'bg-secondary/10' },
};
