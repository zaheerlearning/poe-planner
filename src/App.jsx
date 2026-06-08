import { useMemo, useState, useEffect, useRef } from 'react';
import {
  POE_STANDARDS,
  DEVICE_PRESETS,
  ENERGY_DEFAULTS,
  computeBudget,
  computeEnergy,
  round1,
} from './lib/poe.js';
import { BrandLogo, CameraIcon, WapIcon, VoipIcon, DeviceIcon } from './Icons.jsx';
import AuthPanel from './AuthPanel.jsx';
import PlansPanel from './PlansPanel.jsx';
import AdminPanel from './AdminPanel.jsx';
import PendingScreen from './PendingScreen.jsx';
import Diagnostics from './Diagnostics.jsx';
import { auth, getProfile } from './lib/data.js';

const APP_VERSION = '1.0.0';

const ICONS = { camera: CameraIcon, wap: WapIcon, voip: VoipIcon, device: DeviceIcon };

const BUDGET_PRESETS = [
  { label: '150 W', value: 150 },
  { label: '370 W', value: 370 },
  { label: '740 W', value: 740 },
  { label: '1440 W', value: 1440 },
];

let _idSeq = 100;
const nextId = () => `dev-${_idSeq++}`;

function makeRow(presetKey) {
  const p = DEVICE_PRESETS[presetKey];
  return {
    id: nextId(),
    iconKey: presetKey,
    name: p.label,
    quantity: p.defaultQty,
    standard: p.standard,
    actualWatts: p.actualWatts,
    cableLengthM: 50,
  };
}

function makeCustomRow() {
  return {
    id: nextId(),
    iconKey: 'device',
    name: 'Custom device',
    quantity: 1,
    standard: 'at',
    actualWatts: 15,
    cableLengthM: 50,
  };
}

const initialRows = () => [makeRow('camera'), makeRow('wap'), makeRow('voip')];

const toneFill = {
  safe: 'var(--safe)',
  warning: 'var(--warn)',
  danger: 'var(--danger)',
  neutral: 'var(--text-faint)',
};

export default function App() {
  const [theme, setTheme] = useState('dark');
  const [tab, setTab] = useState('planner');
  const [budget, setBudget] = useState(150);
  const [rows, setRows] = useState(initialRows);
  const [energyCfg, setEnergyCfg] = useState({ ...ENERGY_DEFAULTS });
  const fileInputRef = useRef(null);

  const [user, setUser] = useState(null);
  const [profile, setProfile] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [plansOpen, setPlansOpen] = useState(false);
  const [adminOpen, setAdminOpen] = useState(false);
  const [currentPlan, setCurrentPlan] = useState(null);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  // Track the Supabase session and load the user's profile (status / role).
  useEffect(() => {
    let active = true;
    const apply = async (session) => {
      if (!active) return;
      const u = session?.user || null;
      setUser(u);
      if (u) {
        const p = await getProfile();
        if (active) setProfile(p);
      } else {
        setProfile(null);
        setCurrentPlan(null);
        setPlansOpen(false);
        setAdminOpen(false);
      }
      if (active) setAuthLoading(false);
    };
    auth.getSession().then(({ data }) => apply(data.session)).catch(() => active && setAuthLoading(false));
    const sub = auth.onChange(apply);
    return () => {
      active = false;
      sub?.data?.subscription?.unsubscribe?.();
    };
  }, []);

  const approved = profile?.status === 'approved';
  const isAdmin = approved && profile?.role === 'admin';

  const signOut = async () => {
    try { await auth.signOut(); } catch { /* ignore */ }
    setUser(null);
    setProfile(null);
    setCurrentPlan(null);
    setPlansOpen(false);
    setAdminOpen(false);
  };

  // The serializable planner state, shared by save and JSON export.
  const getPlanData = () => ({
    budget,
    energy: energyCfg,
    rows: rows.map((r) => ({
      iconKey: r.iconKey,
      name: r.name,
      quantity: r.quantity,
      standard: r.standard,
      actualWatts: r.actualWatts,
      cableLengthM: r.cableLengthM,
    })),
  });

  const applyPlanData = (data) => {
    if (!data) return;
    if (typeof data.budget === 'number') setBudget(data.budget);
    if (data.energy && typeof data.energy === 'object') {
      setEnergyCfg({ ...ENERGY_DEFAULTS, ...data.energy });
    }
    if (Array.isArray(data.rows)) {
      setRows(
        data.rows.map((r) => ({
          id: nextId(),
          iconKey: r.iconKey || 'device',
          name: r.name || 'Device',
          quantity: Number(r.quantity) || 0,
          standard: POE_STANDARDS[r.standard] ? r.standard : 'none',
          actualWatts: Number(r.actualWatts) || 0,
          cableLengthM: Number(r.cableLengthM) || 0,
        }))
      );
    }
  };

  const result = useMemo(() => computeBudget(budget, rows), [budget, rows]);
  const energy = useMemo(
    () =>
      computeEnergy(result.totalSwitchSideDraw, {
        ...energyCfg,
        endpointWatts: result.totalEndpointLoad,
      }),
    [result.totalSwitchSideDraw, result.totalEndpointLoad, energyCfg]
  );

  const updateRow = (id, patch) =>
    setRows((rs) => rs.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  const removeRow = (id) => setRows((rs) => rs.filter((r) => r.id !== id));
  const addRow = () => setRows((rs) => [...rs, makeCustomRow()]);

  const exportConfig = () => {
    const payload = {
      kind: 'poe-budget-plan',
      version: 1,
      exportedAt: new Date().toISOString(),
      budget,
      energy: energyCfg,
      rows: rows.map((r) => ({
        iconKey: r.iconKey,
        name: r.name,
        quantity: r.quantity,
        standard: r.standard,
        actualWatts: r.actualWatts,
        cableLengthM: r.cableLengthM,
      })),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `poe-budget-plan-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const importConfig = (file) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const data = JSON.parse(String(reader.result));
        if (data.kind !== 'poe-budget-plan' || !Array.isArray(data.rows)) {
          throw new Error('Unrecognized plan file');
        }
        if (typeof data.budget === 'number') setBudget(data.budget);
        if (data.energy && typeof data.energy === 'object') {
          setEnergyCfg({ ...ENERGY_DEFAULTS, ...data.energy });
        }
        setRows(
          data.rows.map((r) => ({
            id: nextId(),
            iconKey: r.iconKey || 'device',
            name: r.name || 'Device',
            quantity: Number(r.quantity) || 0,
            standard: POE_STANDARDS[r.standard] ? r.standard : 'none',
            actualWatts: Number(r.actualWatts) || 0,
            cableLengthM: Number(r.cableLengthM) || 0,
          }))
        );
      } catch (err) {
        alert(`Could not import plan: ${err.message}`);
      }
    };
    reader.readAsText(file);
  };

  const fillPct = Math.min(result.utilization, 100);

  if (authLoading) {
    return (
      <div className="splash">
        <BrandLogo className="brand-logo" />
        <div className="splash-text">Loading…</div>
      </div>
    );
  }
  if (!user) {
    return <AuthPanel gate onClose={() => {}} />;
  }
  if (!approved) {
    return <PendingScreen profile={profile} onSignOut={signOut} />;
  }

  return (
    <div className="app-bg">
      <div className="shell">
        <header className="topbar">
          <div className="brand">
            <BrandLogo className="brand-logo" />
            <div className="brand-text">
              <h1>PoE Power Budget Planner</h1>
              <div className="sub">Switch capacity &middot; endpoint load &middot; cable headroom</div>
            </div>
          </div>
          <div className="topbar-actions">
            <button className="action-btn" onClick={() => setPlansOpen(true)}>
              ⤓ Plans{currentPlan ? ` · ${currentPlan.name} v${currentPlan.versionNo}` : ''}
            </button>
            {isAdmin && (
              <button className="action-btn" onClick={() => setAdminOpen(true)}>★ Admin</button>
            )}
            <span className="user-chip" title={profile?.email}>
              {profile?.display_name || profile?.email}
            </span>
            <button className="action-btn" onClick={signOut} aria-label="Sign out">Sign out</button>
            <button className="action-btn" onClick={exportConfig} aria-label="Export plan as JSON">
              ↧ Export
            </button>
            <button
              className="action-btn"
              onClick={() => fileInputRef.current && fileInputRef.current.click()}
              aria-label="Import plan from JSON"
            >
              ↥ Import
            </button>
            <button className="action-btn" onClick={() => window.print()} aria-label="Print report">
              ⎙ Print
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              className="visually-hidden"
              onChange={(e) => {
                importConfig(e.target.files && e.target.files[0]);
                e.target.value = '';
              }}
            />
            <button
              className="theme-toggle"
              onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
              aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
            >
              {theme === 'dark' ? '☀ Light' : '☾ Dark'}
            </button>
          </div>
        </header>

        <nav className="tabs">
          <button className={`tab ${tab === 'planner' ? 'active' : ''}`} onClick={() => setTab('planner')}>Planner</button>
          <button className={`tab ${tab === 'diagnostics' ? 'active' : ''}`} onClick={() => setTab('diagnostics')}>Diagnostics</button>
        </nav>

        {tab === 'diagnostics' ? <Diagnostics /> : (
        <div className="layout">
          <div>
            <section className="panel">
              <div className="panel-head">
                <h2>
                  <span className="dot" />
                  Switch PoE Budget
                </h2>
              </div>
              <div className="panel-body">
                <div className="budget-row">
                  <div className="field">
                    <label htmlFor="budget">Total switch PoE wattage</label>
                    <div className="budget-input">
                      <input
                        id="budget"
                        type="number"
                        min="0"
                        step="1"
                        inputMode="decimal"
                        value={budget}
                        onChange={(e) => setBudget(e.target.value === '' ? '' : Number(e.target.value))}
                        aria-describedby="budget-hint"
                      />
                      <span className="unit">W</span>
                    </div>
                    <span className="hint" id="budget-hint">
                      The aggregate PoE power your switch (PSE) can source across all ports.
                    </span>
                  </div>
                  <div className="field">
                    <label>Common switch budgets</label>
                    <div className="budget-presets">
                      {BUDGET_PRESETS.map((p) => (
                        <button
                          key={p.value}
                          className="chip"
                          onClick={() => setBudget(p.value)}
                          aria-label={`Set budget to ${p.label}`}
                        >
                          {p.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </section>

            <section className="panel">
              <div className="panel-head">
                <h2>
                  <span className="dot" />
                  Planned Endpoints
                </h2>
                <span className="device-row-meta">{result.totalDevices} devices</span>
              </div>
              <div className="panel-body">
                {rows.map((row, i) => (
                  <DeviceGroup
                    key={row.id}
                    row={row}
                    computed={result.computedRows[i]}
                    onChange={(patch) => updateRow(row.id, patch)}
                    onRemove={rows.length > 1 ? () => removeRow(row.id) : null}
                  />
                ))}
                <button className="btn-add" onClick={addRow}>
                  + Add device group
                </button>
              </div>
            </section>

            <EnergyPanel energy={energy} cfg={energyCfg} onChange={setEnergyCfg} />

            <EducationalNotes />
          </div>

          <aside className="summary">
            <SummaryPanel result={result} fillPct={fillPct} energy={energy} />
          </aside>
        </div>
        )}

        <footer className="footer">
          Estimates only &middot; verify against device datasheets &amp; switch specifications &middot; v{APP_VERSION}
        </footer>
      </div>

      {plansOpen && approved && (
        <PlansPanel
          onClose={() => setPlansOpen(false)}
          getPlanData={getPlanData}
          applyPlanData={applyPlanData}
          currentPlan={currentPlan}
          setCurrentPlan={setCurrentPlan}
        />
      )}
      {adminOpen && isAdmin && (
        <AdminPanel onClose={() => setAdminOpen(false)} meId={user?.id} />
      )}
    </div>
  );
}

function DeviceGroup({ row, computed, onChange, onRemove }) {
  const Icon = ICONS[row.iconKey] || ICONS.device;
  const num = (v) => (v === '' ? '' : Number(v));

  return (
    <div className="device-group">
      <div className="device-group-head">
        <Icon className="device-icon" />
        <input
          className="device-name-input"
          value={row.name}
          onChange={(e) => onChange({ name: e.target.value })}
          aria-label="Device group name"
        />
        <span className="device-row-meta">{computed.switchSideDraw} W draw</span>
        {onRemove && (
          <button className="btn-remove" onClick={onRemove} aria-label={`Remove ${row.name}`}>
            ×
          </button>
        )}
      </div>

      <div className="device-grid">
        <div className="field">
          <label htmlFor={`${row.id}-qty`}>Quantity</label>
          <input
            id={`${row.id}-qty`}
            type="number"
            min="0"
            step="1"
            inputMode="numeric"
            value={row.quantity}
            onChange={(e) => onChange({ quantity: num(e.target.value) })}
          />
        </div>

        <div className="field">
          <label htmlFor={`${row.id}-std`}>PoE class preset</label>
          <select
            id={`${row.id}-std`}
            value={row.standard}
            onChange={(e) => {
              const std = e.target.value;
              const preset = POE_STANDARDS[std];
              onChange({ standard: std, actualWatts: preset.typicalDefault });
            }}
          >
            {Object.values(POE_STANDARDS).map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
                {s.pdMax != null ? ` — ≤${s.pdMax}W PD` : ''}
              </option>
            ))}
          </select>
        </div>

        <div className="field">
          <label htmlFor={`${row.id}-watts`}>Actual watts / device</label>
          <input
            id={`${row.id}-watts`}
            type="number"
            min="0"
            step="0.1"
            inputMode="decimal"
            value={row.actualWatts}
            onChange={(e) => onChange({ actualWatts: num(e.target.value) })}
          />
        </div>

        <div className="field">
          <label htmlFor={`${row.id}-len`}>Cable run (m)</label>
          <input
            id={`${row.id}-len`}
            type="number"
            min="0"
            step="1"
            inputMode="decimal"
            value={row.cableLengthM}
            onChange={(e) => onChange({ cableLengthM: num(e.target.value) })}
          />
        </div>

        <div className="row-readout">
          <div className="metric">
            <span>Endpoint load</span>
            <strong>{computed.endpointLoad} W</strong>
          </div>
          <div className="metric">
            <span>Cable loss est.</span>
            <strong>{computed.lossPct}%</strong>
          </div>
          <div className="metric">
            <span>Switch-side draw</span>
            <strong>{computed.switchSideDraw} W</strong>
          </div>
          <div className="metric">
            <span>Per device (PSE)</span>
            <strong>{computed.perDeviceSwitchSide} W</strong>
          </div>
        </div>
      </div>

      {(computed.exceedsPdMax || computed.exceedsChannel) && (
        <div className="device-flags">
          {computed.exceedsPdMax && (
            <span className="flag warn">
              ▲ {row.actualWatts}W exceeds class PD max ({computed.pdMax}W)
            </span>
          )}
          {computed.exceedsChannel && (
            <span className="flag warn">▲ Run &gt; 100 m — out of IEEE spec</span>
          )}
        </div>
      )}
    </div>
  );
}

function SummaryPanel({ result, fillPct, energy }) {
  const { status, recommendation } = result;
  const fill = toneFill[status.tone] || 'var(--signal)';

  const R = 80;
  const C = 2 * Math.PI * R;
  const gaugePct = Math.min(result.utilization, 100) / 100;
  const dash = `${C * gaugePct} ${C}`;

  return (
    <section className="panel">
      <div className="panel-head">
        <h2>
          <span className="dot" />
          Budget Status
        </h2>
      </div>
      <div className="panel-body">
        <div className="gauge-wrap">
          <div className="gauge">
            <svg width="190" height="190" viewBox="0 0 190 190">
              <circle cx="95" cy="95" r={R} fill="none" stroke="var(--surface-3)" strokeWidth="13" />
              <circle
                cx="95"
                cy="95"
                r={R}
                fill="none"
                stroke={fill}
                strokeWidth="13"
                strokeLinecap="round"
                strokeDasharray={dash}
                style={{ transition: 'stroke-dasharray 0.4s ease, stroke 0.3s' }}
              />
            </svg>
            <div className="gauge-center">
              <div className="gauge-pct" style={{ color: fill }}>
                {result.utilization}%
              </div>
              <div className="gauge-label">Utilization</div>
            </div>
          </div>
          <div className={`status-badge tone-${status.tone}`}>{status.label}</div>
        </div>

        <div className="metrics-list">
          <div className="metric-row">
            <span className="k">Switch budget</span>
            <span className="v">{round1(result.budget)} W</span>
          </div>
          <div className="metric-row">
            <span className="k">Total endpoint load</span>
            <span className="v">{result.totalEndpointLoad} W</span>
          </div>
          <div className="metric-row">
            <span className="k">Total switch-side draw</span>
            <span className="v">{result.totalSwitchSideDraw} W</span>
          </div>
          <div className="metric-row">
            <span className="k">Remaining budget</span>
            <span className={`v ${result.remaining < 0 ? 'neg' : 'pos'}`}>{result.remaining} W</span>
          </div>
        </div>

        <div className="util-bar">
          <div className="track">
            <div className="fill" style={{ width: `${fillPct}%`, background: fill }} />
          </div>
          <div className="marks">
            <span>0%</span>
            <span>70%</span>
            <span>90%</span>
            <span>100%</span>
          </div>
        </div>

        {energy && (
          <div className="mini-stats">
            <div className="mini-stat">
              <span className="mini-k">Est. annual cost</span>
              <span className="mini-v">${energy.costPerYear.toLocaleString()}</span>
            </div>
            <div className="mini-stat">
              <span className="mini-k">Heat output</span>
              <span className="mini-v">{energy.btuPerHr.toLocaleString()} BTU/hr</span>
            </div>
          </div>
        )}

        <div
          className="reco"
          style={{
            borderColor: `color-mix(in srgb, ${fill} 45%, transparent)`,
            background: `color-mix(in srgb, ${fill} 8%, transparent)`,
          }}
        >
          <h3 style={{ color: fill }}>{recommendation.headline}</h3>
          <p>{recommendation.detail}</p>
          {recommendation.notes.length > 0 && (
            <ul className="notes">
              {recommendation.notes.map((n, i) => (
                <li key={i}>{n}</li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
}

function EnergyPanel({ energy, cfg, onChange }) {
  const num = (v) => (v === '' ? '' : Number(v));
  const set = (patch) => onChange((c) => ({ ...c, ...patch }));

  return (
    <section className="panel">
      <div className="panel-head">
        <h2>
          <span className="dot" />
          Energy, Cost &amp; Heat
        </h2>
        <span className="device-row-meta">projected from switch-side draw</span>
      </div>
      <div className="panel-body">
        <div className="energy-inputs">
          <div className="field">
            <label htmlFor="rate">Electricity rate</label>
            <div className="budget-input">
              <span className="unit pre">$</span>
              <input
                id="rate"
                type="number"
                min="0"
                step="0.01"
                inputMode="decimal"
                value={cfg.ratePerKwh}
                onChange={(e) => set({ ratePerKwh: num(e.target.value) })}
              />
              <span className="unit">/kWh</span>
            </div>
          </div>
          <div className="field">
            <label htmlFor="hpd">Hours / day</label>
            <input
              id="hpd"
              type="number"
              min="0"
              max="24"
              step="1"
              inputMode="numeric"
              value={cfg.hoursPerDay}
              onChange={(e) => set({ hoursPerDay: num(e.target.value) })}
            />
          </div>
          <div className="field">
            <label htmlFor="dpy">Days / year</label>
            <input
              id="dpy"
              type="number"
              min="0"
              max="366"
              step="1"
              inputMode="numeric"
              value={cfg.daysPerYear}
              onChange={(e) => set({ daysPerYear: num(e.target.value) })}
            />
          </div>
        </div>

        <div className="energy-readout">
          <div className="energy-stat">
            <span className="es-k">Energy / year</span>
            <strong className="es-v">{energy.kwhPerYear.toLocaleString()} kWh</strong>
            <span className="es-sub">{energy.kwhPerDay.toLocaleString()} kWh/day</span>
          </div>
          <div className="energy-stat">
            <span className="es-k">Operating cost / year</span>
            <strong className="es-v accent">${energy.costPerYear.toLocaleString()}</strong>
            <span className="es-sub">≈ ${energy.costPerMonth.toLocaleString()}/mo</span>
          </div>
          <div className="energy-stat">
            <span className="es-k">Heat output</span>
            <strong className="es-v">{energy.btuPerHr.toLocaleString()} BTU/hr</strong>
            <span className="es-sub">{energy.btuPerHrLossOnly.toLocaleString()} BTU/hr cable loss</span>
          </div>
        </div>

        <p className="energy-note">
          Cost assumes the estimated switch-side draw runs {cfg.hoursPerDay} h/day,{' '}
          {cfg.daysPerYear} days/year. The headline BTU/hr is the full sourced power — a conservative
          figure for sizing closet cooling. The endpoint share is actually dissipated at each remote
          device; the cable/conversion loss ({energy.cableLossWatts} W) is what stays near the rack.
          Switch system/fan power is not included — add it from the switch datasheet.
        </p>
      </div>
    </section>
  );
}

function EducationalNotes() {
  return (
    <section className="panel edu">
      <div className="panel-head">
        <h2>
          <span className="dot" />
          How These Numbers Work
        </h2>
      </div>
      <div className="panel-body">
        <h3>IEEE classes are maximum budgets, not real draw</h3>
        <p>
          A PoE class defines the <em>most</em> power a port will negotiate — it is a ceiling, not a
          measurement. A camera rated 802.3at can negotiate up to 25.5 W at the device, but may only
          ever draw 8&ndash;12 W. Always plan from the manufacturer&rsquo;s datasheet watts (the
          &ldquo;Actual watts / device&rdquo; field), and use the class preset only to pre-fill a
          starting estimate and to flag devices configured above their class ceiling.
        </p>

        <table className="class-table">
          <thead>
            <tr>
              <th>Standard</th>
              <th>PSE budget</th>
              <th>PD max</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>802.3af (Type 1)</td>
              <td>15.4 W</td>
              <td>12.95 W</td>
            </tr>
            <tr>
              <td>802.3at (Type 2)</td>
              <td>30 W</td>
              <td>25.5 W</td>
            </tr>
            <tr>
              <td>802.3bt Type 3</td>
              <td>60 W</td>
              <td>51 W</td>
            </tr>
            <tr>
              <td>802.3bt Type 4</td>
              <td>90 W</td>
              <td>71.3 W</td>
            </tr>
          </tbody>
        </table>

        <h3>Why switch-side draw is higher than endpoint load</h3>
        <p>
          Copper resistance turns some sourced power into heat before it reaches the device, so the
          switch (PSE) must source more than the endpoint (PD) consumes. This tool estimates that
          loss as <code>endpointW / (1 - lossFraction)</code>, where the loss fraction scales with
          run length and reaches roughly 15% at a full 100 m channel &mdash; close to what IEEE
          itself reserves between the PSE and PD budgets.
        </p>

        <h3>Cable loss is a practical estimate, not a guarantee</h3>
        <p>
          Real loss depends on cable gauge (24 vs 23 AWG), build quality, bundle temperature,
          conductor count (2-pair for af/at vs 4-pair for bt), and the actual current drawn. Thinner
          or cheaper cable loses more; shorter runs lose less. Treat the loss figure as planning
          guidance and confirm with your switch&rsquo;s real-time PoE telemetry once deployed.
        </p>

        <div className="disclaimer">
          Headroom guidance: aim to keep steady-state draw under ~80% of the switch budget. PoE
          devices draw inrush current at power-up, switches de-rate PoE under heat, and you want
          room for future endpoints. &ldquo;Approaching&rdquo; begins at 70% and &ldquo;at
          limit&rdquo; at 90% for this reason.
        </div>
      </div>
    </section>
  );
}
