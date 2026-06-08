/**
 * Structural diff between two plan snapshots — the version-compare feature.
 * Returns a flat list of { path, type, from, to } where type is
 * 'added' | 'removed' | 'changed'. Mirrors the original backend deep_diff so
 * the UI behaviour is identical now that comparison runs in the browser.
 */
function isObj(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

export function deepDiff(oldVal, newVal, path = '') {
  const changes = [];

  if (isObj(oldVal) && isObj(newVal)) {
    const keys = Array.from(new Set([...Object.keys(oldVal), ...Object.keys(newVal)])).sort();
    for (const key of keys) {
      const sub = path ? `${path}.${key}` : key;
      if (!(key in oldVal)) {
        changes.push({ path: sub, type: 'added', from: null, to: newVal[key] });
      } else if (!(key in newVal)) {
        changes.push({ path: sub, type: 'removed', from: oldVal[key], to: null });
      } else {
        changes.push(...deepDiff(oldVal[key], newVal[key], sub));
      }
    }
    return changes;
  }

  if (Array.isArray(oldVal) && Array.isArray(newVal)) {
    const len = Math.max(oldVal.length, newVal.length);
    for (let i = 0; i < len; i++) {
      const sub = `${path}[${i}]`;
      if (i >= oldVal.length) {
        changes.push({ path: sub, type: 'added', from: null, to: newVal[i] });
      } else if (i >= newVal.length) {
        changes.push({ path: sub, type: 'removed', from: oldVal[i], to: null });
      } else {
        changes.push(...deepDiff(oldVal[i], newVal[i], sub));
      }
    }
    return changes;
  }

  if (oldVal !== newVal) {
    changes.push({ path, type: 'changed', from: oldVal, to: newVal });
  }
  return changes;
}
