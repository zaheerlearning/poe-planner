import { useEffect, useState } from 'react';
import { admin } from './lib/data.js';

export default function AdminPanel({ onClose, meId }) {
  const [users, setUsers] = useState([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = async () => {
    setError('');
    try {
      setUsers(await admin.listUsers());
    } catch (e) {
      setError(e.message);
    }
  };

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const list = await admin.listUsers();
        if (!cancelled) setUsers(list);
      } catch (e) {
        if (!cancelled) setError(e.message);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  const act = async (fn) => {
    setBusy(true);
    setError('');
    try {
      await fn();
      await load();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const pending = users.filter((u) => u.status === 'pending');
  const others = users.filter((u) => u.status !== 'pending');

  const Row = ({ u }) => (
    <div className="admin-row">
      <div className="admin-who">
        <span className="admin-name">{u.display_name || u.email}</span>
        <span className="admin-meta">
          {u.email} · <span className={`status-tag ${u.status}`}>{u.status}</span>
          {u.role === 'admin' ? ' · admin' : ''}
        </span>
      </div>
      <div className="admin-acts">
        {u.status !== 'approved' && (
          <button className="gbtn" disabled={busy} onClick={() => act(() => admin.setStatus(u.id, 'approved'))}>Approve</button>
        )}
        {u.status !== 'blocked' && u.id !== meId && (
          <button className="gbtn" disabled={busy} onClick={() => act(() => admin.setStatus(u.id, 'blocked'))}>Block</button>
        )}
        {u.status === 'blocked' && (
          <button className="gbtn" disabled={busy} onClick={() => act(() => admin.setStatus(u.id, 'pending'))}>Unblock</button>
        )}
        {u.status === 'approved' && u.role !== 'admin' && (
          <button className="gbtn" disabled={busy} onClick={() => act(() => admin.setRole(u.id, 'admin'))}>Make admin</button>
        )}
      </div>
    </div>
  );

  return (
    <div className="drawer-overlay" onClick={onClose}>
      <aside className="drawer" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
        <div className="modal-head">
          <h2>Admin — users</h2>
          <button className="btn-remove" onClick={onClose} aria-label="Close">×</button>
        </div>
        <div className="drawer-body">
          {error && <div className="auth-error" role="alert">{error}</div>}

          <section className="drawer-section">
            <h3>Pending approvals {pending.length > 0 && <span className="count-badge">{pending.length}</span>}</h3>
            {pending.length === 0 ? (
              <p className="hint">No one is waiting.</p>
            ) : (
              <div className="admin-list">{pending.map((u) => <Row key={u.id} u={u} />)}</div>
            )}
          </section>

          <section className="drawer-section">
            <h3>All users</h3>
            <div className="admin-list">{others.map((u) => <Row key={u.id} u={u} />)}</div>
          </section>
        </div>
      </aside>
    </div>
  );
}
