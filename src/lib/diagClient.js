/**
 * Network calls for the Diagnostics tab.
 *
 * Two backends, by design:
 *  - SPEED SERVER (hosted, e.g. Render): download/upload/latency/ip. Set its
 *    URL via VITE_API_BASE. Works from anywhere, including a phone.
 *  - LOCAL AGENT (on the tested LAN): ping/traceroute/link speed. Reachable
 *    only same-origin (i.e. when the page is served by the agent on localhost),
 *    because an HTTPS site can't call http://localhost (mixed content).
 */
import { calcMbps } from './diagnostics.js';

const SPEED_BASE = (import.meta.env && import.meta.env.VITE_API_BASE) || '';
export const speedConfigured = Boolean(SPEED_BASE);

async function getJSON(url, opts) {
  const res = await fetch(url, opts);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

// ── speed server ─────────────────────────────────────────────────────────────
export const speed = {
  ip: () => getJSON(`${SPEED_BASE}/api/speed/ip`),

  async latency(samples = 6) {
    const out = [];
    for (let i = 0; i < samples; i++) {
      const t0 = performance.now();
      await fetch(`${SPEED_BASE}/api/speed/ping?t=${Date.now()}`, { cache: 'no-store' });
      out.push(performance.now() - t0);
    }
    return out;
  },

  async download(bytes = 8_000_000) {
    const t0 = performance.now();
    const res = await fetch(`${SPEED_BASE}/api/speed/download?bytes=${bytes}&t=${Date.now()}`, { cache: 'no-store' });
    const buf = await res.arrayBuffer();
    const secs = (performance.now() - t0) / 1000;
    return calcMbps(buf.byteLength, secs);
  },

  async upload(bytes = 4_000_000) {
    const payload = new Uint8Array(bytes);
    const t0 = performance.now();
    await getJSON(`${SPEED_BASE}/api/speed/upload`, {
      method: 'POST',
      body: payload,
      headers: { 'Content-Type': 'application/octet-stream' },
    });
    const secs = (performance.now() - t0) / 1000;
    return calcMbps(bytes, secs);
  },
};

// ── local agent (same-origin only) ───────────────────────────────────────────
export const agent = {
  async detect() {
    try {
      const r = await fetch('/api/health', { cache: 'no-store' });
      if (!r.ok) return null;
      const j = await r.json();
      return j && j.agent === 'poe-agent' ? j : null;
    } catch {
      return null; // unreachable / mixed-content blocked / not the agent
    }
  },
  ping: (target, count = 5) =>
    getJSON(`/api/ping?target=${encodeURIComponent(target)}&count=${count}`),
  traceroute: (target) =>
    getJSON(`/api/traceroute?target=${encodeURIComponent(target)}`),
  linkinfo: () => getJSON('/api/linkinfo'),
};

/** Browser's own coarse estimate (no network needed). */
export function browserConnection() {
  const c = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
  if (!c) return null;
  return {
    downlink: c.downlink ?? null, // Mbps estimate
    rtt: c.rtt ?? null, // ms estimate
    effectiveType: c.effectiveType ?? null,
  };
}
