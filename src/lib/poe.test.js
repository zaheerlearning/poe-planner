import { describe, it, expect } from 'vitest';
import {
  cableLossFraction,
  computeRow,
  computeBudget,
  computeEnergy,
  getStatus,
  LOSS_AT_100M,
  LOSS_CAP,
  BTU_PER_WATT_HR,
} from './poe.js';

describe('cableLossFraction', () => {
  it('is 0 at 0 m', () => {
    expect(cableLossFraction(0)).toBe(0);
  });
  it('is ~15% at 100 m', () => {
    expect(cableLossFraction(100)).toBeCloseTo(LOSS_AT_100M, 5);
  });
  it('scales linearly with length', () => {
    expect(cableLossFraction(50)).toBeCloseTo(LOSS_AT_100M / 2, 5);
  });
  it('caps for very long runs', () => {
    expect(cableLossFraction(100000)).toBe(LOSS_CAP);
  });
  it('treats negative/invalid as 0', () => {
    expect(cableLossFraction(-20)).toBe(0);
    expect(cableLossFraction(NaN)).toBe(0);
  });
});

describe('computeRow', () => {
  it('switch-side draw exceeds endpoint load due to cable loss', () => {
    const r = computeRow({ quantity: 1, actualWatts: 12, cableLengthM: 100, standard: 'at' });
    expect(r.endpointLoad).toBe(12);
    // 12 / (1 - 0.15) = 14.117...
    expect(r.switchSideDraw).toBeCloseTo(14.1, 1);
    expect(r.switchSideDraw).toBeGreaterThan(r.endpointLoad);
  });

  it('zero-length run means switch-side equals endpoint', () => {
    const r = computeRow({ quantity: 4, actualWatts: 10, cableLengthM: 0, standard: 'af' });
    expect(r.endpointLoad).toBe(40);
    expect(r.switchSideDraw).toBe(40);
  });

  it('flags when actual watts exceed the class PD max', () => {
    const r = computeRow({ quantity: 1, actualWatts: 20, cableLengthM: 10, standard: 'af' });
    expect(r.exceedsPdMax).toBe(true); // af PD max 12.95
  });

  it('does not flag within class PD max', () => {
    const r = computeRow({ quantity: 1, actualWatts: 10, cableLengthM: 10, standard: 'af' });
    expect(r.exceedsPdMax).toBe(false);
  });

  it('flags out-of-spec cable runs over 100 m', () => {
    const r = computeRow({ quantity: 1, actualWatts: 10, cableLengthM: 130, standard: 'at' });
    expect(r.exceedsChannel).toBe(true);
  });

  it('floors fractional quantities and clamps negatives', () => {
    const r = computeRow({ quantity: 3.9, actualWatts: -5, cableLengthM: 10, standard: 'none' });
    expect(r.qty).toBe(3);
    expect(r.watts).toBe(0);
  });
});

describe('computeBudget aggregation + status bands', () => {
  const rows = [
    { quantity: 8, actualWatts: 12, cableLengthM: 60, standard: 'at' }, // cameras
    { quantity: 6, actualWatts: 18, cableLengthM: 40, standard: 'at' }, // waps
    { quantity: 12, actualWatts: 7, cableLengthM: 30, standard: 'af' }, // voip
  ];

  it('sums endpoint load correctly', () => {
    const res = computeBudget(300, rows);
    // 96 + 108 + 84 = 288 endpoint
    expect(res.totalEndpointLoad).toBe(288);
    expect(res.totalDevices).toBe(26);
  });

  it('switch-side draw is higher than endpoint load', () => {
    const res = computeBudget(300, rows);
    expect(res.totalSwitchSideDraw).toBeGreaterThan(res.totalEndpointLoad);
  });

  it('safe band under 70%', () => {
    const res = computeBudget(1000, rows);
    expect(res.status.id).toBe('safe');
    expect(res.utilization).toBeLessThan(70);
  });

  it('approaching band 70-90%', () => {
    const res = computeBudget(440, rows);
    expect(res.status.id).toBe('approaching');
  });

  it('over budget when draw exceeds budget', () => {
    const res = computeBudget(150, rows);
    expect(res.status.id).toBe('over');
    expect(res.remaining).toBeLessThan(0);
    expect(res.recommendation.headline).toMatch(/over budget/i);
  });

  it('handles empty / no budget', () => {
    const res = computeBudget(0, rows);
    expect(res.status.id).toBe('nobudget');
  });
});

describe('getStatus thresholds', () => {
  it('exact 70 is approaching', () => {
    expect(getStatus(70, 100).id).toBe('approaching');
  });
  it('exact 90 is critical', () => {
    expect(getStatus(90, 100).id).toBe('critical');
  });
  it('exactly 100 is critical not over', () => {
    expect(getStatus(100, 100).id).toBe('critical');
  });
  it('100.1 is over', () => {
    expect(getStatus(100.1, 100).id).toBe('over');
  });
});

describe('computeEnergy', () => {
  it('annualizes kWh for continuous 24/365 draw', () => {
    // 1000 W continuous for a year = 8760 kWh
    const e = computeEnergy(1000, { ratePerKwh: 0.1, hoursPerDay: 24, daysPerYear: 365 });
    expect(e.kwhPerYear).toBeCloseTo(8760, 0);
    expect(e.costPerYear).toBeCloseTo(876, 0);
  });

  it('derives monthly cost as a twelfth of annual', () => {
    const e = computeEnergy(500, { ratePerKwh: 0.2 });
    expect(e.costPerMonth).toBeCloseTo(e.costPerYear / 12, 2);
  });

  it('scales with operating hours', () => {
    const full = computeEnergy(300, { hoursPerDay: 24 });
    const half = computeEnergy(300, { hoursPerDay: 12 });
    expect(half.kwhPerYear).toBeCloseTo(full.kwhPerYear / 2, 1);
  });

  it('converts watts to BTU/hr with the standard factor', () => {
    const e = computeEnergy(100);
    expect(e.btuPerHr).toBeCloseTo(100 * BTU_PER_WATT_HR, 1);
  });

  it('splits cable-loss heat from total when endpoint load is given', () => {
    const e = computeEnergy(120, { endpointWatts: 100 });
    expect(e.cableLossWatts).toBe(20);
    expect(e.btuPerHrLossOnly).toBeCloseTo(20 * BTU_PER_WATT_HR, 1);
    expect(e.btuPerHrLossOnly).toBeLessThan(e.btuPerHr);
  });

  it('treats invalid inputs as zero and never goes negative', () => {
    const e = computeEnergy(NaN, { ratePerKwh: -5, endpointWatts: 999 });
    expect(e.kwhPerYear).toBe(0);
    expect(e.costPerYear).toBe(0);
    expect(e.cableLossWatts).toBe(0);
  });
});
