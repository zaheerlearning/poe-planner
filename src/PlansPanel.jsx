import { useEffect, useState } from 'react';
import { data as api } from './lib/data.js';

const fmtDate = (iso) => {
  try {
    return new Date(iso).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
  } catch {
    return iso;
  }
};

const fmtVal = (v) => {
  if (v === null || v === undefined) return '—';
  if (typeof v === 'object') return JSON.stringify(v);
  return String(v);
};

export default function PlansPanel({ onClose, getPlanData, applyPlanData, currentPlan, setCurrentPlan }) {
  const [plans, setPlans] = useState([]);
  const [plan, setPlan] = useState(null); // full open plan {id,name,site,versions:[],latest}
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');

  const [newName, setNewName] = useState('');
  const [newSite, setNewSite] = useState('');
  const [note, setNote] = useState('');

  const [frm, setFrm] = useState(null);
  const [to, setTo] = useState(null);
  const [diff, setDiff] = useState(null);

  const refreshList = async () => {
    try {
      setPlans(await api.listPlans());
    } catch (e) {
      setError(e.message);
    }
  };

  const flash = (m) => {
    setMsg(m);
    setError('');
    setTimeout(() => setMsg(''), 2500);
  };

  const openPlan = async (id) => {
    setBusy(true);
    setError('');
    setDiff(null);
    try {
      const p = await api.getPlan(id);
      setPlan(p);
      if (p.latest) {
        applyPlanData(p.latest.data);
        setCurrentPlan({ id: p.id, name: p.name, site: p.site, versionNo: p.latest.version_no });
      }
      const last = p.versions[p.versions.length - 1]?.version_no || null;
      const prev = p.versions[p.versions.length - 2]?.version_no || last;
      setFrm(prev);
      setTo(last);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const saveNewPlan = async () => {
    if (!newName.trim()) {
      setError('Give the plan a name.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const res = await api.createPlan(newName.trim(), newSite.trim(), getPlanData(), note.trim());
      setCurrentPlan({ id: res.id, name: res.name, site: res.site, versionNo: 1 });
      setNewName('');
      setNewSite('');
      setNote('');
      await refreshList();
      await openPlan(res.id);
      flash('Saved as new plan (v1).');
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const saveVersion = async () => {
    if (!currentPlan?.id) return;
    setBusy(true);
    setError('');
    try {
      const res = await api.saveVersion(currentPlan.id, getPlanData(), note.trim());
      setNote('');
      await refreshList();
      await openPlan(currentPlan.id);
      flash(`Saved v${res.version_no}.`);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const loadVersion = async (n) => {
    if (!plan) return;
    setBusy(true);
    try {
      const v = await api.getVersion(plan.id, n);
      applyPlanData(v.data);
      setCurrentPlan({ id: plan.id, name: plan.name, site: plan.site, versionNo: n });
      flash(`Loaded v${n} into the planner.`);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const restore = async (n) => {
    if (!plan) return;
    setBusy(true);
    try {
      const res = await api.restore(plan.id, n);
      await openPlan(plan.id);
      flash(`Restored v${n} as new v${res.version_no}.`);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const compare = async () => {
    if (!plan || frm == null || to == null) return;
    setBusy(true);
    setDiff(null);
    try {
      setDiff(await api.diff(plan.id, frm, to));
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const list = await api.listPlans();
        if (!cancelled) setPlans(list);
      } catch (e) {
        if (!cancelled) setError(e.message);
      }
      if (!cancelled && currentPlan?.id) openPlan(currentPlan.id);
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="drawer-overlay" onClick={onClose}>
      <aside className="drawer" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
        <div className="modal-head">
          <h2>Plans &amp; versions</h2>
          <button className="btn-remove" onClick={onClose} aria-label="Close">×</button>
        </div>

        <div className="drawer-body">
          {error && <div className="auth-error" role="alert">{error}</div>}
          {msg && <div className="auth-ok" role="status">{msg}</div>}

          <section className="drawer-section">
            <h3>{currentPlan?.id ? `Save — ${currentPlan.name}` : 'Save current as new plan'}</h3>
            {currentPlan?.id ? (
              <>
                <div className="field">
                  <label htmlFor="note">Version note</label>
                  <input id="note" value={note} onChange={(e) => setNote(e.target.value)}
                         placeholder="e.g. bumped switch to 370W" />
                </div>
                <div className="drawer-actions">
                  <button className="btn-primary" onClick={saveVersion} disabled={busy}>
                    Save new version
                  </button>
                  <button className="gbtn" onClick={() => setCurrentPlan(null)} disabled={busy}>
                    Save as new plan…
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="field">
                  <label htmlFor="pname">Plan name</label>
                  <input id="pname" value={newName} onChange={(e) => setNewName(e.target.value)}
                         placeholder="e.g. Lorain MDF closet" />
                </div>
                <div className="field">
                  <label htmlFor="psite">Site (optional)</label>
                  <input id="psite" value={newSite} onChange={(e) => setNewSite(e.target.value)}
                         placeholder="e.g. Lorain OH" />
                </div>
                <button className="btn-primary" onClick={saveNewPlan} disabled={busy}>
                  Save as new plan
                </button>
              </>
            )}
          </section>

          <section className="drawer-section">
            <h3>Your plans</h3>
            {plans.length === 0 && <p className="hint">No saved plans yet.</p>}
            <div className="plan-list">
              {plans.map((p) => (
                <button
                  key={p.id}
                  className={`plan-row ${currentPlan?.id === p.id ? 'active' : ''}`}
                  onClick={() => openPlan(p.id)}
                >
                  <span className="plan-name">{p.name}</span>
                  <span className="plan-meta">
                    {p.site ? `${p.site} · ` : ''}v{p.latest_version} · {p.versions} saved
                  </span>
                </button>
              ))}
            </div>
          </section>

          {plan && (
            <section className="drawer-section">
              <h3>Version history — {plan.name}</h3>
              <div className="version-list">
                {plan.versions.slice().reverse().map((v) => (
                  <div key={v.version_no} className="version-row">
                    <div className="version-info">
                      <span className="version-no">v{v.version_no}</span>
                      <span className="version-note">{v.note || '—'}</span>
                      <span className="version-date">{fmtDate(v.created_at)}</span>
                    </div>
                    <div className="version-acts">
                      <button className="gbtn" onClick={() => loadVersion(v.version_no)} disabled={busy}>Load</button>
                      <button className="gbtn" onClick={() => restore(v.version_no)} disabled={busy}>Restore</button>
                    </div>
                  </div>
                ))}
              </div>

              {plan.versions.length > 1 && (
                <div className="diff-controls">
                  <label>Compare</label>
                  <select value={frm ?? ''} onChange={(e) => setFrm(Number(e.target.value))}>
                    {plan.versions.map((v) => <option key={v.version_no} value={v.version_no}>v{v.version_no}</option>)}
                  </select>
                  <span>→</span>
                  <select value={to ?? ''} onChange={(e) => setTo(Number(e.target.value))}>
                    {plan.versions.map((v) => <option key={v.version_no} value={v.version_no}>v{v.version_no}</option>)}
                  </select>
                  <button className="gbtn" onClick={compare} disabled={busy}>Compare</button>
                </div>
              )}

              {diff && (
                <div className="diff-result">
                  {diff.changes.length === 0 ? (
                    <p className="hint">No differences between v{diff.from} and v{diff.to}.</p>
                  ) : (
                    diff.changes.map((c, i) => (
                      <div key={i} className={`diff-row ${c.type}`}>
                        <span className="diff-path">{c.path}</span>
                        <span className="diff-change">
                          <span className="diff-from">{fmtVal(c.from)}</span>
                          <span className="diff-arrow">→</span>
                          <span className="diff-to">{fmtVal(c.to)}</span>
                        </span>
                      </div>
                    ))
                  )}
                </div>
              )}
            </section>
          )}
        </div>
      </aside>
    </div>
  );
}
