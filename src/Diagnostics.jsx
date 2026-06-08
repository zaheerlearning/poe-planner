import { useEffect, useState } from 'react';
import { speed, agent, browserConnection, speedConfigured } from './lib/diagClient.js';
import { summarizeLatency, classifyLink, latencyTone } from './lib/diagnostics.js';

const toneColor = { safe: 'var(--safe)', warning: 'var(--warn)', danger: 'var(--danger)', neutral: 'var(--text-faint)' };

function parseSpeedMbps(str) {
  if (!str) return 0;
  const m = String(str).match(/([\d.]+)\s*(g|m)bps/i);
  if (!m) return 0;
  const n = parseFloat(m[1]);
  return /g/i.test(m[2]) ? n * 1000 : n;
}

function Gauge({ value, max, label, unit, color }) {
  const R = 34, C = 2 * Math.PI * R;
  const frac = Math.max(0, Math.min(1, max ? value / max : 0));
  return (
    <div className="diag-gauge">
      <svg width="88" height="88" viewBox="0 0 88 88">
        <circle cx="44" cy="44" r={R} fill="none" stroke="var(--surface-3)" strokeWidth="8" />
        <circle cx="44" cy="44" r={R} fill="none" stroke={color} strokeWidth="8" strokeLinecap="round"
          strokeDasharray={`${C * frac} ${C}`} transform="rotate(-90 44 44)"
          style={{ transition: 'stroke-dasharray .5s ease' }} />
        <text x="44" y="42" textAnchor="middle" className="diag-gauge-val">{value != null ? value : '—'}</text>
        <text x="44" y="56" textAnchor="middle" className="diag-gauge-unit">{unit}</text>
      </svg>
      <div className="diag-gauge-label">{label}</div>
    </div>
  );
}

export default function Diagnostics() {
  const [conn] = useState(() => browserConnection());
  const [ip, setIp] = useState(null);
  const [agentInfo, setAgentInfo] = useState(null);
  const [checkingAgent, setCheckingAgent] = useState(true);

  const [spd, setSpd] = useState({ down: null, up: null });
  const [lat, setLat] = useState(null);
  const [running, setRunning] = useState(false);
  const [speedErr, setSpeedErr] = useState('');

  const [target, setTarget] = useState('8.8.8.8');
  const [ping, setPing] = useState(null);
  const [hops, setHops] = useState(null);
  const [link, setLink] = useState(null);
  const [busy, setBusy] = useState('');
  const [agentErr, setAgentErr] = useState('');

  useEffect(() => {
    let active = true;
    (async () => {
      const info = await agent.detect();
      if (!active) return;
      setAgentInfo(info);
      setCheckingAgent(false);
      if (info) {
        try {
          const l = await agent.linkinfo();
          if (active) setLink(l.adapters && l.adapters[0] ? l.adapters[0] : null);
        } catch { /* ignore */ }
      }
      if (speedConfigured) {
        try { const r = await speed.ip(); if (active) setIp(r.ip); } catch { /* ignore */ }
      }
    })();
    return () => { active = false; };
  }, []);

  const runSpeed = async () => {
    setRunning(true); setSpeedErr(''); setSpd({ down: null, up: null }); setLat(null);
    try {
      const samples = await speed.latency(6);
      setLat(summarizeLatency(samples));
      const down = await speed.download();
      setSpd((s) => ({ ...s, down }));
      const up = await speed.upload();
      setSpd((s) => ({ ...s, up }));
    } catch (e) {
      setSpeedErr(`Speed test failed: ${e.message}. Is the speed server deployed and VITE_API_BASE set?`);
    } finally {
      setRunning(false);
    }
  };

  const runPing = async () => {
    setBusy('ping'); setAgentErr('');
    try { setPing(await agent.ping(target, 5)); }
    catch (e) { setAgentErr(e.message); }
    finally { setBusy(''); }
  };
  const runHops = async () => {
    setBusy('hops'); setAgentErr('');
    try { const r = await agent.traceroute(target); setHops(r.hops || []); }
    catch (e) { setAgentErr(e.message); }
    finally { setBusy(''); }
  };

  const linkClass = link ? classifyLink(parseSpeedMbps(link.linkSpeed), link.fullDuplex) : null;

  return (
    <div className="diag">
      <div className="diag-chips">
        <span className={`chip-status ${speedConfigured ? 'on' : 'off'}`}>
          <span className="dot" style={{ background: speedConfigured ? 'var(--safe)' : 'var(--text-faint)' }} />
          Speed server · {speedConfigured ? 'configured' : 'not set'}
        </span>
        <span className={`chip-status ${agentInfo ? 'on' : 'off'}`}>
          <span className="dot" style={{ background: agentInfo ? 'var(--safe)' : 'var(--text-faint)' }} />
          Local agent · {checkingAgent ? 'checking…' : agentInfo ? 'connected' : 'not detected'}
        </span>
      </div>

      <div className="diag-grid">
        {/* Connection (browser estimate) */}
        <section className="panel">
          <div className="panel-head"><h2><span className="dot" />Connection</h2><span className="badge-est">estimate</span></div>
          <div className="panel-body diag-kv">
            <div><span>Public IP</span><strong>{ip || (speedConfigured ? '—' : 'needs speed server')}</strong></div>
            <div><span>Browser downlink</span><strong>{conn?.downlink != null ? `~${conn.downlink} Mbps` : 'n/a'}</strong></div>
            <div><span>Browser RTT</span><strong>{conn?.rtt != null ? `~${conn.rtt} ms` : 'n/a'}</strong></div>
            <div><span>Effective type</span><strong>{conn?.effectiveType || 'n/a'}</strong></div>
          </div>
        </section>

        {/* Speed test (measured) */}
        <section className="panel">
          <div className="panel-head"><h2><span className="dot" />Speed test</h2><span className="badge-meas">measured</span></div>
          <div className="panel-body">
            {!speedConfigured && <p className="hint">Set <code>VITE_API_BASE</code> to your deployed speed server to enable this.</p>}
            <div className="diag-gauges">
              <Gauge value={spd.down} max={1000} label="↓ Download" unit="Mbps" color="var(--signal)" />
              <Gauge value={spd.up} max={1000} label="↑ Upload" unit="Mbps" color="var(--safe)" />
            </div>
            {lat && (
              <div className="diag-latline">to server · {lat.avg} ms · ±{lat.jitter} ms jitter</div>
            )}
            {speedErr && <div className="auth-error" role="alert">{speedErr}</div>}
            <button className="btn-primary" onClick={runSpeed} disabled={running || !speedConfigured}>
              {running ? 'Testing…' : 'Run speed test'}
            </button>
          </div>
        </section>
      </div>

      {/* Latency / jitter */}
      <section className="panel">
        <div className="panel-head"><h2><span className="dot" />Latency · jitter</h2><span className="badge-meas">measured</span></div>
        <div className="panel-body">
          {!lat ? (
            <p className="hint">Run the speed test to measure round-trip latency and jitter to the server.</p>
          ) : (
            <div className="diag-latgrid">
              <div><span className="lab">min</span><strong>{lat.min} ms</strong></div>
              <div><span className="lab">avg</span><strong style={{ color: toneColor[latencyTone(lat.avg)] }}>{lat.avg} ms</strong></div>
              <div><span className="lab">max</span><strong>{lat.max} ms</strong></div>
              <div><span className="lab">jitter</span><strong>{lat.jitter} ms</strong></div>
            </div>
          )}
        </div>
      </section>

      {/* Advanced — local agent */}
      <section className="panel">
        <div className="panel-head">
          <h2><span className="dot" />Advanced — local agent</h2>
          <span className={agentInfo ? 'badge-meas' : 'badge-locked'}>{agentInfo ? 'measured' : 'locked'}</span>
        </div>
        <div className="panel-body">
          {!agentInfo ? (
            <div className="agent-locked">
              <p>Real ping, packet loss, traceroute hops, and NIC link speed need the local agent running on the machine you’re testing from. Start it, then open the app at <code>http://localhost:8799</code>:</p>
              <pre className="agent-cmd">python agent/agent.py --open</pre>
              <p className="hint">These can’t run from the hosted site (a browser can’t reach <code>localhost</code> from an https page) — that’s expected.</p>
            </div>
          ) : (
            <div className="agent-grid">
              {linkClass && (
                <div className="link-health">
                  <div className="diag-kv">
                    <div><span>Adapter</span><strong>{link.name}</strong></div>
                    <div><span>Link speed</span><strong>{link.linkSpeed}</strong></div>
                    <div><span>Duplex</span><strong>{link.fullDuplex ? 'full' : 'half'}</strong></div>
                  </div>
                  <div className="link-banner" style={{ borderColor: toneColor[linkClass.tone], color: toneColor[linkClass.tone], background: `color-mix(in srgb, ${toneColor[linkClass.tone]} 10%, transparent)` }}>
                    {linkClass.label}
                  </div>
                </div>
              )}
              <div className="agent-target">
                <input value={target} onChange={(e) => setTarget(e.target.value)} aria-label="Target host or IP" />
                <button className="gbtn" onClick={runPing} disabled={!!busy}>{busy === 'ping' ? 'Pinging…' : 'Ping'}</button>
                <button className="gbtn" onClick={runHops} disabled={!!busy}>{busy === 'hops' ? 'Tracing…' : 'Trace hops'}</button>
              </div>
              {agentErr && <div className="auth-error">{agentErr}</div>}
              {ping && (
                <div className="diag-latgrid">
                  <div><span className="lab">min</span><strong>{ping.minMs} ms</strong></div>
                  <div><span className="lab">avg</span><strong>{ping.avgMs} ms</strong></div>
                  <div><span className="lab">max</span><strong>{ping.maxMs} ms</strong></div>
                  <div><span className="lab">loss</span><strong style={{ color: ping.lossPct > 0 ? 'var(--danger)' : 'var(--safe)' }}>{ping.lossPct}%</strong></div>
                </div>
              )}
              {hops && (
                <div className="hop-ladder">
                  {hops.map((h, i) => (
                    <div key={i} className="hop-row" style={{ borderLeftColor: h.host === '*' ? 'var(--warn)' : 'var(--signal)' }}>
                      <span className="hop-no">{h.hop}</span>
                      <span className="hop-host">{h.host || '*'}</span>
                      <span className="hop-ms">{h.ms != null ? `${h.ms} ms` : 'timeout'}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
