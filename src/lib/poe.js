/**
 * PoE Power Budget calculation engine.
 *
 * ── ASSUMPTIONS (documented & surfaced in the UI educational notes) ──────────
 *
 * 1. IEEE class presets describe the MAXIMUM negotiated budget for a class, not
 *    what a real device draws. Planning should use datasheet watts. The class
 *    preset only pre-fills a sane default and flags when an entered actual watt
 *    figure exceeds the class's PD ceiling.
 *
 *      Standard          PSE budget (W)   PD max (W)
 *      802.3af (Type 1)      15.4           12.95
 *      802.3at (Type 2)      30.0           25.5
 *      802.3bt Type 3        60.0           51.0
 *      802.3bt Type 4        90.0           71.3
 *
 * 2. Cable loss is a PRACTICAL ESTIMATE, not a standards guarantee. PoE wastes
 *    some sourced power as heat in the copper, so the switch (PSE) must source
 *    MORE than the endpoint (PD) consumes. We model the loss as a fraction that
 *    scales linearly with run length, reaching ~15% at a full 100 m channel —
 *    which is roughly what IEEE itself reserves between PSE and PD budgets.
 *
 *      lossFraction = clamp( (lengthM / 100) * LOSS_AT_100M , 0 , LOSS_CAP )
 *      switchSideWatts = endpointWatts / (1 - lossFraction)
 *
 *    Real loss depends on cable gauge/quality, conductor count (2-pair vs
 *    4-pair), temperature, and actual current. Thinner or cheaper cable loses
 *    more. Runs beyond 100 m are out of spec and flagged.
 *
 * 3. Energy & cost are projected from the estimated switch-side draw, assumed
 *    to run continuously (PoE endpoints are typically powered 24/7). Annual
 *    kWh = (W / 1000) x hours/day x days/year; cost = kWh x $/kWh. Hours, days
 *    and rate are all user-editable. This projects the PoE delivery cost, not
 *    the switch's own system/fan power (which a datasheet would add on top).
 *
 * 4. Heat output uses the standard conversion 1 W = 3.412 BTU/hr. The headline
 *    BTU/hr treats the full switch-side draw as local thermal load — a
 *    conservative figure for sizing wiring-closet cooling. In reality the
 *    endpoint share is dissipated at the remote device; the cable/conversion
 *    loss is what stays near the rack. Both figures are surfaced.
 */

export const LOSS_AT_100M = 0.15; // practical estimate; ~what IEEE reserves
export const LOSS_CAP = 0.3; // don't model absurd loss for very long runs
export const MAX_CHANNEL_M = 100; // IEEE max channel length

export const BTU_PER_WATT_HR = 3.412142; // standard W → BTU/hr conversion

export const ENERGY_DEFAULTS = {
  ratePerKwh: 0.15, // $/kWh — editable; typical US blended commercial rate
  hoursPerDay: 24, // PoE endpoints usually run continuously
  daysPerYear: 365,
};

export const POE_STANDARDS = {
  none: {
    id: 'none',
    label: 'No standard / custom',
    pseBudget: null,
    pdMax: null,
    typicalDefault: 10,
  },
  af: {
    id: 'af',
    label: '802.3af (Type 1)',
    pseBudget: 15.4,
    pdMax: 12.95,
    typicalDefault: 7,
  },
  at: {
    id: 'at',
    label: '802.3at (Type 2)',
    pseBudget: 30,
    pdMax: 25.5,
    typicalDefault: 15,
  },
  bt3: {
    id: 'bt3',
    label: '802.3bt Type 3',
    pseBudget: 60,
    pdMax: 51,
    typicalDefault: 30,
  },
  bt4: {
    id: 'bt4',
    label: '802.3bt Type 4',
    pseBudget: 90,
    pdMax: 71.3,
    typicalDefault: 55,
  },
};

export const DEVICE_PRESETS = {
  camera: { label: 'IP Cameras', standard: 'at', actualWatts: 12, defaultQty: 8 },
  wap: { label: 'Wireless APs', standard: 'at', actualWatts: 18, defaultQty: 6 },
  voip: { label: 'VoIP Phones', standard: 'af', actualWatts: 7, defaultQty: 12 },
};

/** Clamp helper. */
export const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), hi);

/** Round to 1 decimal for display-friendly wattage. */
export const round1 = (v) => Math.round(v * 10) / 10;

/** Round to 2 decimals for currency / kWh display. */
export const round2 = (v) => Math.round(v * 100) / 100;

/**
 * Estimated fractional power lost in the cable run for a given length.
 * @param {number} lengthM cable run length in meters
 * @returns {number} fraction between 0 and LOSS_CAP
 */
export function cableLossFraction(lengthM) {
  const len = Number.isFinite(lengthM) && lengthM > 0 ? lengthM : 0;
  return clamp((len / 100) * LOSS_AT_100M, 0, LOSS_CAP);
}

/**
 * Compute per-row figures for one device group.
 * @param {object} row {quantity, actualWatts, cableLengthM, standard}
 * @returns {object} computed metrics + flags
 */
export function computeRow(row) {
  const qty = Math.max(0, Math.floor(Number(row.quantity) || 0));
  const watts = Math.max(0, Number(row.actualWatts) || 0);
  const lengthM = Math.max(0, Number(row.cableLengthM) || 0);
  const std = POE_STANDARDS[row.standard] || POE_STANDARDS.none;

  const lossFraction = cableLossFraction(lengthM);
  const perDeviceSwitchSide = lossFraction < 1 ? watts / (1 - lossFraction) : watts;

  const endpointLoad = qty * watts;
  const switchSideDraw = qty * perDeviceSwitchSide;

  const exceedsPdMax = std.pdMax != null && watts > std.pdMax + 1e-9;
  const exceedsChannel = lengthM > MAX_CHANNEL_M;

  return {
    qty,
    watts,
    lengthM,
    lossFraction,
    lossPct: round1(lossFraction * 100),
    perDeviceSwitchSide: round1(perDeviceSwitchSide),
    endpointLoad: round1(endpointLoad),
    switchSideDraw: round1(switchSideDraw),
    exceedsPdMax,
    exceedsChannel,
    pdMax: std.pdMax,
  };
}

/**
 * Aggregate all rows against a switch PoE budget.
 * @param {number} switchBudgetW total switch PoE budget in watts
 * @param {Array} rows
 */
export function computeBudget(switchBudgetW, rows) {
  const budget = Math.max(0, Number(switchBudgetW) || 0);
  const computedRows = rows.map(computeRow);

  const totalEndpointLoad = computedRows.reduce((s, r) => s + r.endpointLoad, 0);
  const totalSwitchSideDraw = computedRows.reduce((s, r) => s + r.switchSideDraw, 0);
  const totalDevices = computedRows.reduce((s, r) => s + r.qty, 0);

  const remaining = budget - totalSwitchSideDraw;
  const utilization = budget > 0 ? (totalSwitchSideDraw / budget) * 100 : 0;

  const anyExceedsPd = computedRows.some((r) => r.exceedsPdMax);
  const anyExceedsChannel = computedRows.some((r) => r.exceedsChannel);

  const status = getStatus(utilization, budget);
  const recommendation = getRecommendation({
    status,
    utilization,
    remaining,
    budget,
    totalSwitchSideDraw,
    rowCount: rows.filter((r) => (Number(r.quantity) || 0) > 0).length,
    anyExceedsPd,
    anyExceedsChannel,
  });

  return {
    budget,
    computedRows,
    totalEndpointLoad: round1(totalEndpointLoad),
    totalSwitchSideDraw: round1(totalSwitchSideDraw),
    totalDevices,
    remaining: round1(remaining),
    utilization: round1(utilization),
    status,
    recommendation,
    anyExceedsPd,
    anyExceedsChannel,
  };
}

/**
 * Banded status from utilization %.
 * @returns {{id, label, tone}}
 */
export function getStatus(utilization, budget) {
  if (budget <= 0) return { id: 'nobudget', label: 'No switch budget set', tone: 'neutral' };
  if (utilization > 100) return { id: 'over', label: 'Over budget', tone: 'danger' };
  if (utilization >= 90) return { id: 'critical', label: 'At limit', tone: 'danger' };
  if (utilization >= 70) return { id: 'approaching', label: 'Approaching limit', tone: 'warning' };
  return { id: 'safe', label: 'Safe', tone: 'safe' };
}

/**
 * Plain-English recommendation based on the computed state.
 */
export function getRecommendation(ctx) {
  const {
    status,
    utilization,
    remaining,
    budget,
    totalSwitchSideDraw,
    anyExceedsPd,
    anyExceedsChannel,
  } = ctx;

  const notes = [];

  if (anyExceedsPd) {
    notes.push(
      'One or more devices draw more than their selected PoE class allows. Either pick a higher class (e.g. 802.3at → bt Type 3) or verify the datasheet wattage.'
    );
  }
  if (anyExceedsChannel) {
    notes.push(
      'A cable run exceeds the 100 m IEEE channel limit. Beyond 100 m PoE is out of spec — use a PoE extender, fiber + remote switch, or relocate the device.'
    );
  }

  let headline;
  let detail;

  switch (status.id) {
    case 'nobudget':
      headline = 'Enter a switch PoE budget to begin';
      detail = 'Set the switch total PoE wattage above to see how your planned load compares.';
      break;
    case 'safe':
      headline = 'Safe — comfortable headroom';
      detail = `Estimated switch-side draw is ${round1(totalSwitchSideDraw)} W of ${round1(
        budget
      )} W (${round1(utilization)}%). You have ~${round1(
        remaining
      )} W spare for growth. Healthy designs keep steady-state load under ~80% to absorb inrush and future endpoints.`;
      break;
    case 'approaching':
      headline = 'Approaching limit — plan ahead';
      detail = `Draw is ${round1(utilization)}% of budget with ~${round1(
        remaining
      )} W left. This still fits, but there is little room for added devices, PoE inrush, or simultaneous max draw. Consider reserving the remaining headroom and planning a second switch or midspan before you grow further.`;
      break;
    case 'critical':
      headline = 'At limit — little or no headroom';
      detail = `Draw is ${round1(
        utilization
      )}% of budget (~${round1(
        remaining
      )} W spare). Switches de-rate under heat and a fully loaded PoE budget leaves nothing for inrush. Options: move some endpoints to a second switch (split the load), or add a midspan PoE injector for the highest-draw devices.`;
      break;
    case 'over':
      headline = 'Over budget — action required';
      detail = `Planned switch-side draw is ${round1(
        totalSwitchSideDraw
      )} W against a ${round1(budget)} W budget — over by ${round1(
        Math.abs(remaining)
      )} W. Choose one: (1) step up to a higher-wattage PoE switch, (2) split the load across two switches, or (3) add a secondary midspan PoE injector to offload the heaviest devices.`;
      break;
    default:
      headline = '';
      detail = '';
  }

  return { headline, detail, notes };
}

/**
 * Project operating energy, cost, and heat output from the estimated draw.
 *
 * @param {number} switchSideWatts total estimated switch-side draw (W)
 * @param {object} opts {ratePerKwh, hoursPerDay, daysPerYear, endpointWatts}
 *   endpointWatts (optional) lets us split heat into the portion dissipated at
 *   remote endpoints vs. the cable/conversion loss that stays near the rack.
 * @returns {object} energy/cost/heat metrics
 */
export function computeEnergy(switchSideWatts, opts = {}) {
  const watts = Math.max(0, Number(switchSideWatts) || 0);
  const endpointWatts = Math.max(0, Number(opts.endpointWatts) || 0);
  const rate = Math.max(0, Number(opts.ratePerKwh ?? ENERGY_DEFAULTS.ratePerKwh) || 0);
  const hoursPerDay = clamp(Number(opts.hoursPerDay ?? ENERGY_DEFAULTS.hoursPerDay) || 0, 0, 24);
  const daysPerYear = clamp(Number(opts.daysPerYear ?? ENERGY_DEFAULTS.daysPerYear) || 0, 0, 366);

  const hoursPerYear = hoursPerDay * daysPerYear;
  const kwhPerDay = (watts / 1000) * hoursPerDay;
  const kwhPerYear = (watts / 1000) * hoursPerYear;
  const costPerYear = kwhPerYear * rate;
  const costPerMonth = costPerYear / 12;

  // Heat: full sourced power is the conservative local thermal load. The cable/
  // conversion loss (switch-side minus endpoint) is what truly stays near the rack.
  const cableLossWatts = Math.max(0, watts - endpointWatts);
  const btuPerHr = watts * BTU_PER_WATT_HR;
  const btuPerHrLossOnly = cableLossWatts * BTU_PER_WATT_HR;

  return {
    watts: round1(watts),
    hoursPerDay,
    daysPerYear,
    hoursPerYear,
    ratePerKwh: rate,
    kwhPerDay: round2(kwhPerDay),
    kwhPerYear: round1(kwhPerYear),
    costPerMonth: round2(costPerMonth),
    costPerYear: round2(costPerYear),
    cableLossWatts: round1(cableLossWatts),
    btuPerHr: round1(btuPerHr),
    btuPerHrLossOnly: round1(btuPerHrLossOnly),
  };
}
