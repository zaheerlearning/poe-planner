# PoE Power Budget Planner

A frontend-only PoE (Power over Ethernet) power-budget calculator for networking /
CTTC infrastructure planning. Enter a switch PoE budget and your planned endpoints
(IP cameras, wireless APs, VoIP phones, plus any custom device groups) and the tool
estimates switch-side draw, remaining headroom, utilization, warning bands, and a
plain-English recommendation. It also projects operating energy, electricity cost, and
heat output, and lets you export/import a plan as JSON or print a clean report.

Built with Vite + React. No backend, no storage — all state is in memory; nothing is
written to localStorage, sessionStorage, or cookies, and no data leaves the browser.
(Export uses an in-memory Blob download; import reads a file you choose — neither uses
browser storage.)

## Run / build

```bash
npm install        # install dependencies
npm run dev        # local dev server (Vite)
npm run build      # production static build -> dist/
npm run preview    # preview the production build
npm test           # unit tests (Vitest) - calculation engine
node qa/playwright-qa.mjs   # interaction QA against the built dist/
```

The production build is a static bundle in `dist/` (built with `base: './'`, so it works
at any deploy sub-path). Deploy `dist/` to any static host.

## Calculation assumptions

These are planning estimates, surfaced in the app's "How These Numbers Work" panel.

### IEEE class presets are budgets, not measurements

| Standard          | PSE budget | PD max  |
| ----------------- | ---------- | ------- |
| 802.3af (Type 1)  | 15.4 W     | 12.95 W |
| 802.3at (Type 2)  | 30 W       | 25.5 W  |
| 802.3bt Type 3    | 60 W       | 51 W    |
| 802.3bt Type 4    | 90 W       | 71.3 W  |

The class preset only pre-fills a sane default wattage and flags when the entered
**actual** wattage exceeds the class's PD ceiling. Real planning uses datasheet watts.

### Cable loss (practical estimate, not a standards guarantee)

PoE wastes some sourced power as heat in the copper, so the switch (PSE) must source
more than the endpoint (PD) consumes:

```
lossFraction    = clamp( (lengthM / 100) * 0.15 , 0 , 0.30 )
switchSideWatts = endpointWatts / (1 - lossFraction)
```

Loss scales linearly with run length and reaches ~15% at a full 100 m channel — roughly
what IEEE reserves between PSE and PD budgets. It is capped at 30% for very long runs,
and runs over 100 m are flagged as out of IEEE spec. Real loss varies with gauge
(23 vs 24 AWG), build quality, temperature, 2-pair vs 4-pair powering, and actual current.

### Warning bands (utilization = totalSwitchSideDraw / budget)

| Band              | Utilization | Tone    |
| ----------------- | ----------- | ------- |
| Safe              | < 70%       | green   |
| Approaching limit | 70-<90%     | amber   |
| At limit          | 90-100%     | red     |
| Over budget       | > 100%      | red     |

Recommendation text maps to these bands and, when over/at limit, suggests a
higher-wattage switch, splitting load across switches, or adding a midspan PoE injector.
Guidance is to keep steady-state draw under ~80% to absorb inrush and thermal de-rating.

### Energy, cost & heat

Projected from the estimated switch-side draw, assumed to run continuously (PoE
endpoints are typically powered 24/7 — hours/day, days/year, and $/kWh are all editable):

```
kWh/year   = (switchSideW / 1000) * hoursPerDay * daysPerYear
cost/year  = kWh/year * ratePerKwh          (cost/month = cost/year / 12)
BTU/hr     = switchSideW * 3.412142
```

The headline BTU/hr treats the full sourced power as local thermal load — conservative
for sizing wiring-closet cooling. The endpoint share is actually dissipated at each
remote device; the cable/conversion loss (switch-side minus endpoint) is what stays near
the rack, and is shown separately. Switch system/fan power is not modeled — add it from
the switch datasheet.

### Export / import / print

Export serializes the plan (budget, energy settings, device rows) to a JSON file via an
in-memory Blob download. Import reads a chosen JSON file and restores state (device-row
ids are regenerated; unknown standards fall back to "none"). Print uses the browser print
dialog with a dedicated print stylesheet (light background, chrome hidden, single column).
None of these use browser storage.

## Project layout

```
src/lib/poe.js        # pure calculation engine + presets (documented assumptions)
src/lib/poe.test.js   # 27 Vitest unit tests for the engine
src/App.jsx           # UI: budget, device groups, energy panel, summary, notes, actions
src/Icons.jsx         # custom inline SVG logo + device icons
src/index.css         # design system (dark-first + light theme, responsive, print)
qa/playwright-qa.mjs  # 31-check interaction QA (serves dist/, drives the UI)
```

## Conventions / follow-ups

- All numeric readouts use a monospace face; display type is Chakra Petch, body is Saira
  (loaded from Google Fonts in `index.html`, with system fallbacks).
- Add new device defaults in `DEVICE_PRESETS` and new standards in `POE_STANDARDS`
  (src/lib/poe.js) — the UI and tests read from these maps.
- Energy/cost/heat live in `computeEnergy()` (src/lib/poe.js); defaults in `ENERGY_DEFAULTS`.
  The BTU conversion constant is `BTU_PER_WATT_HR`.
- If the cable-loss model needs to be gauge-aware, extend `cableLossFraction()` and add
  a gauge field to the row; the rest of the pipeline already keys off the returned fraction.
- Plan file format is versioned (`kind: 'poe-budget-plan', version: 1`); bump `version`
  and handle older shapes in `importConfig` if the schema changes.
