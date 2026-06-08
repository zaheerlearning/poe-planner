import { supabase } from './supabase.js';
import { deepDiff } from './diff.js';

const fail = (error) => {
  throw new Error(error.message || 'Request failed');
};

// ── auth ────────────────────────────────────────────────────────────────────
export const auth = {
  getSession: () => supabase.auth.getSession(),
  onChange: (cb) => supabase.auth.onAuthStateChange((_e, session) => cb(session)),

  signUpEmail: async (email, password, display_name = '') => {
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: { data: { full_name: display_name } },
    });
    if (error) fail(error);
    return data;
  },
  signInEmail: async (email, password) => {
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) fail(error);
    return data;
  },
  signInGoogle: async () => {
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: window.location.origin },
    });
    if (error) fail(error);
  },
  signOut: () => supabase.auth.signOut(),
};

export async function getProfile() {
  const { data: u } = await supabase.auth.getUser();
  if (!u || !u.user) return null;
  const { data, error } = await supabase
    .from('profiles')
    .select('id,email,display_name,role,status')
    .eq('id', u.user.id)
    .single();
  if (error) return null; // profile row may lag a moment after first signup
  return data;
}

// ── plans + versioning (same shapes the UI already consumes) ──────────────────
async function currentUserId() {
  const { data } = await supabase.auth.getUser();
  return data?.user?.id;
}

async function nextVersionNo(planId) {
  const { data, error } = await supabase
    .from('plan_versions')
    .select('version_no')
    .eq('plan_id', planId)
    .order('version_no', { ascending: false })
    .limit(1);
  if (error) fail(error);
  return (data?.[0]?.version_no || 0) + 1;
}

export const data = {
  listPlans: async () => {
    const { data: rows, error } = await supabase
      .from('plans')
      .select('id,name,site,updated_at,plan_versions(version_no)')
      .order('updated_at', { ascending: false });
    if (error) fail(error);
    return (rows || []).map((p) => {
      const vs = p.plan_versions || [];
      const latest = vs.reduce((m, v) => Math.max(m, v.version_no), 0);
      return { id: p.id, name: p.name, site: p.site, updated_at: p.updated_at,
               versions: vs.length, latest_version: latest };
    });
  },

  createPlan: async (name, site, planData, note = '') => {
    const uid = await currentUserId();
    const { data: plan, error } = await supabase
      .from('plans')
      .insert({ user_id: uid, name, site })
      .select('id,name,site')
      .single();
    if (error) fail(error);
    const { error: vErr } = await supabase
      .from('plan_versions')
      .insert({ plan_id: plan.id, version_no: 1, data: planData, note: note || 'Initial version' });
    if (vErr) fail(vErr);
    return { id: plan.id, name: plan.name, site: plan.site, latest_version: 1 };
  },

  getPlan: async (id) => {
    const { data: plan, error } = await supabase
      .from('plans').select('id,name,site').eq('id', id).single();
    if (error) fail(error);
    const { data: vs, error: vErr } = await supabase
      .from('plan_versions')
      .select('version_no,note,created_at,data,diagnostics')
      .eq('plan_id', id)
      .order('version_no', { ascending: true });
    if (vErr) fail(vErr);
    const versions = (vs || []).map((v) => ({
      version_no: v.version_no, note: v.note, created_at: v.created_at,
    }));
    const last = vs && vs.length ? vs[vs.length - 1] : null;
    const latest = last
      ? { version_no: last.version_no, data: last.data, diagnostics: last.diagnostics }
      : null;
    return { id: plan.id, name: plan.name, site: plan.site, versions, latest };
  },

  getVersion: async (id, n) => {
    const { data: v, error } = await supabase
      .from('plan_versions')
      .select('version_no,data,diagnostics,note,created_at')
      .eq('plan_id', id).eq('version_no', n).single();
    if (error) fail(error);
    return v;
  },

  saveVersion: async (id, planData, note = '') => {
    const next = await nextVersionNo(id);
    const { error } = await supabase
      .from('plan_versions')
      .insert({ plan_id: id, version_no: next, data: planData, note });
    if (error) fail(error);
    return { version_no: next };
  },

  diff: async (id, frm, to) => {
    const [a, b] = await Promise.all([data.getVersion(id, frm), data.getVersion(id, to)]);
    return { from: frm, to, changes: deepDiff(a.data, b.data) };
  },

  restore: async (id, n) => {
    const src = await data.getVersion(id, n);
    const next = await nextVersionNo(id);
    const { error } = await supabase.from('plan_versions').insert({
      plan_id: id, version_no: next, data: src.data,
      diagnostics: src.diagnostics, note: `Restored from v${n}`,
    });
    if (error) fail(error);
    return { version_no: next, restored_from: n };
  },
};

// ── admin (RLS lets only admins see/update other profiles) ───────────────────
export const admin = {
  listUsers: async () => {
    const { data: rows, error } = await supabase
      .from('profiles')
      .select('id,email,display_name,role,status')
      .order('status', { ascending: true });
    if (error) fail(error);
    return rows || [];
  },
  setStatus: async (id, status) => {
    const { error } = await supabase.from('profiles').update({ status }).eq('id', id);
    if (error) fail(error);
  },
  setRole: async (id, role) => {
    const { error } = await supabase.from('profiles').update({ role }).eq('id', id);
    if (error) fail(error);
  },
};
