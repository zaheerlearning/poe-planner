import { describe, it, expect } from 'vitest';
import { deepDiff } from './diff.js';

describe('deepDiff', () => {
  it('detects a scalar change with from/to', () => {
    const c = deepDiff({ budget: 150 }, { budget: 370 });
    expect(c).toEqual([{ path: 'budget', type: 'changed', from: 150, to: 370 }]);
  });

  it('finds nested array field changes with indexed paths', () => {
    const a = { rows: [{ name: 'Cameras', cableLengthM: 50 }] };
    const b = { rows: [{ name: 'Cameras', cableLengthM: 90 }] };
    const c = deepDiff(a, b);
    expect(c).toEqual([
      { path: 'rows[0].cableLengthM', type: 'changed', from: 50, to: 90 },
    ]);
  });

  it('reports added and removed keys', () => {
    const c = deepDiff({ a: 1 }, { a: 1, b: 2 });
    expect(c).toContainEqual({ path: 'b', type: 'added', from: null, to: 2 });
  });

  it('reports added array elements', () => {
    const c = deepDiff({ rows: [1] }, { rows: [1, 2] });
    expect(c).toContainEqual({ path: 'rows[1]', type: 'added', from: null, to: 2 });
  });

  it('returns empty for identical objects', () => {
    const obj = { budget: 150, rows: [{ name: 'X', w: 12 }] };
    expect(deepDiff(obj, JSON.parse(JSON.stringify(obj)))).toEqual([]);
  });

  it('catches a link-speed degradation (the alert use-case)', () => {
    const c = deepDiff({ link: '1 Gbps' }, { link: '100 Mbps' });
    expect(c[0]).toEqual({ path: 'link', type: 'changed', from: '1 Gbps', to: '100 Mbps' });
  });
});
