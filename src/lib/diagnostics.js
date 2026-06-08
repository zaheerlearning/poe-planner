/**
 * Pure diagnostics helpers — no network, fully unit-testable.
 * The network calls live in diagClient.js; the React UI in Diagnostics.jsx.
 */

/** Megabits per second from bytes transferred over a duration. */
export function calcMbps(bytes, seconds) {
  const b = Number(bytes) || 0;
  const s = Number(seconds) || 0;
  if (b <= 0 || s <= 0) return 0;
  return Math.round(((b * 8) / s / 1e6) * 10) / 10;
}

/** Summarize round-trip samples (ms) into min/avg/max/jitter. */
export function summarizeLatency(samples) {
  const xs = (samples || []).filter((n) => Number.isFinite(n) && n >= 0);
  if (xs.length === 0) return { min: null, avg: null, max: null, jitter: null, count: 0 };
  const min = Math.min(...xs);
  const max = Math.max(...xs);
  const avg = xs.reduce((a, b) => a + b, 0) / xs.length;
  // Jitter = mean absolute difference between consecutive samples.
  let jit = 0;
  for (let i = 1; i < xs.length; i++) jit += Math.abs(xs[i] - xs[i - 1]);
  const jitter = xs.length > 1 ? jit / (xs.length - 1) : 0;
  const r1 = (n) => Math.round(n * 10) / 10;
  return { min: r1(min), avg: r1(avg), max: r1(max), jitter: r1(jitter), count: xs.length };
}

/** Reliability % = received / sent. */
export function reliabilityPct(received, sent) {
  const s = Number(sent) || 0;
  if (s <= 0) return 0;
  const r = Math.max(0, Math.min(Number(received) || 0, s));
  return Math.round((r / s) * 1000) / 10;
}

/**
 * Classify a NIC link for cabling diagnosis — the gem that ties diagnostics
 * back to the PoE planner. A run that negotiates down to 100 Mbps or half
 * duplex usually means a damaged pair, which also threatens high-wattage PoE.
 * @returns {{tone:'safe'|'warning'|'danger'|'neutral', label:string}}
 */
export function classifyLink(speedMbps, fullDuplex) {
  const s = Number(speedMbps);
  if (!Number.isFinite(s) || s <= 0) {
    return { tone: 'neutral', label: 'Link speed unknown' };
  }
  if (fullDuplex === false) {
    return { tone: 'danger', label: `${s} Mbps · half duplex — likely duplex mismatch or cable fault` };
  }
  if (s >= 1000) return { tone: 'safe', label: 'Gigabit · full duplex — healthy' };
  if (s >= 100 && s < 1000) {
    return { tone: 'warning', label: `${s} Mbps — verify expected; a drop from gigabit often means a damaged pair` };
  }
  return { tone: 'danger', label: `${s} Mbps — very low; likely a cable or port fault` };
}

/** Bucket utilization-style latency into a tone for the reliability bar. */
export function latencyTone(avgMs) {
  const a = Number(avgMs);
  if (!Number.isFinite(a)) return 'neutral';
  if (a < 50) return 'safe';
  if (a < 150) return 'warning';
  return 'danger';
}
