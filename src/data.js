// Race Room: static race knowledge (standards, benchmarks, phases). No personal data here.
const NAMES = ['Josh', 'Anthony'];

// Men's Open Doubles standards. Source: HYROX Doubles Rulebook, season 26/27 (Doubles Men column).
// To update for 2028: change STANDARDS_SEASON and the spec strings below once the 2028 rulebook is published.
const STANDARDS_SEASON = '26/27';
const RULEBOOK_URL = 'https://maintain.hyrox.com/rulebooks/HYROX_RulebookDoubles_EN.pdf';
const STATIONS = [
  {k: 'ski', name: 'SkiErg', spec: '1,000 m', unit: 'm', total: 1000, step: 10, turns: [100, 125, 200, 250, 500], turn: 250},
  {k: 'push', name: 'Sled push', spec: '4 × 12.5 m · 152 kg incl. sled', unit: 'length', total: 4, step: 1, turns: [1, 2], turn: 1, lenM: 12.5},
  {k: 'pull', name: 'Sled pull', spec: '4 × 12.5 m · 103 kg incl. sled', unit: 'length', total: 4, step: 1, turns: [1, 2], turn: 1, lenM: 12.5},
  {k: 'bbj', name: 'Burpee broad jumps', spec: '80 m', unit: 'm', total: 80, step: 1, turns: [5, 10, 20, 40], turn: 10},
  {k: 'row', name: 'Row', spec: '1,000 m', unit: 'm', total: 1000, step: 10, turns: [100, 125, 200, 250, 500], turn: 250},
  {k: 'farm', name: 'Farmers carry', spec: '200 m · 2 × 24 kg', unit: 'm', total: 200, step: 5, turns: [25, 50, 100], turn: 50},
  {k: 'lunge', name: 'Sandbag lunges', spec: '100 m · 20 kg', unit: 'm', total: 100, step: 5, turns: [10, 20, 25, 50], turn: 25},
  {k: 'wb', name: 'Wall balls', spec: '100 reps · 6 kg · 3.00 m target', unit: 'reps', total: 100, step: 1, turns: [5, 10, 15, 20, 25], turn: 10},
];
const RUN_SPEC = '1 km (8 × 1 km = 8 km)';

// Individual benchmarks (keys kept from Race Room v1 so existing records load unchanged).
const METRICS = [
  {k: 'five', name: '5 km run', how: 'Flat route or track, rested legs, after a 10 min easy warm-up. Same route and shoes each time. Record elapsed time.', solo: true},
  {k: 'loaded', name: '1 km after a station', how: '3 rounds of 500 m row + 1 km run at a controlled, repeatable effort. Record the third kilometre only.', solo: true},
  {k: 'ski', name: '500 m SkiErg', how: 'Damper 5–6 (note it). 5 min easy warm-up. One all-out 500 m. Record the monitor time.', solo: true},
  {k: 'row', name: '500 m row', how: 'Damper 5–6 (note it), feet strapped. 5 min easy warm-up. One all-out 500 m.', solo: true},
  {k: 'wall', name: '25 wall balls', how: '6 kg ball to the 3.00 m men’s target. Time 25 valid reps including breaks.', solo: true},
];

const LEVELS = [
  ['', 'Not sure yet'],
  ['new', 'Building up: can’t yet run 5 km non-stop'],
  ['steady', 'Steady: 5 km in about 28–35 min'],
  ['trained', 'Trained: 5 km in about 22–28 min'],
  ['fast', 'Fast: 5 km under 22 min'],
];
const EQUIP = [
  ['ski', 'SkiErg'], ['row', 'Rower'], ['sled', 'Sled + turf'], ['wb', 'Wall ball + target'],
  ['sandbag', 'Sandbag (20 kg)'], ['farm', 'Farmers handles / heavy KBs'],
];
const AGE_GROUPS = ['16-24', '25-29', '30-34', '35-39', '40-44', '45-49', '50-54', '55-59', '60-64', '65-69'];

const DOSE = {
  new: {easy: '20–30 min run/walk (3 min run, 1 min walk)', int: '6 × 2 min steady running, 2 min walk', long: '35–45 min run/walk', km: 'easy run/walk'},
  steady: {easy: '30–40 min conversational', int: '5 × 3 min at 5 km effort, 2 min jog', long: '45–60 min easy', km: '1 km steady'},
  trained: {easy: '40–50 min conversational', int: '5 × 1 km at goal race-km pace, 90 s jog', long: '60–75 min easy', km: '1 km at goal pace'},
  fast: {easy: '45–60 min conversational', int: '6 × 1 km 5–10 s faster than goal race-km pace, 75 s jog', long: '70–90 min easy', km: '1 km at goal pace'},
};
const SUBS = {
  ski: 'No SkiErg: 3 × 2 min banded pull-downs + 2 min run instead.',
  row: 'No rower: swap for bike or 3 min run intervals.',
  sled: 'No sled: weighted backward drags or hill sprints, 4 × 25 m.',
  wb: 'No wall ball: dumbbell thrusters, sets of 10.',
  sandbag: 'No sandbag: front-rack or goblet lunges with a kettlebell.',
  farm: 'No handles: two heavy dumbbells or loaded bags.',
};

// Each phase: solo sessions in priority order, partner session(s), retest, checkpoint (checked against your records).
const PHASES = [
  {k: 'base', name: 'Baseline', window: 'First 2 weeks', aim: 'Find both starting lines with repeatable tests.',
    solo: [
      {id: 'b-5k', t: '5 km test', min: 40, eq: [], bench: 'five', d: () => '10 min easy, then the 5 km benchmark. Same route next retest.'},
      {id: 'b-erg', t: 'Erg tests', min: 35, eq: ['ski', 'row'], bench: 'ski', d: () => '500 m SkiErg, 8 min easy, then 500 m row. Note damper settings.'},
      {id: 'b-easy', t: 'Easy run', min: 35, eq: [], d: l => DOSE[l].easy + '.'},
      {id: 'b-wb', t: 'Wall-ball + loaded km test', min: 40, eq: ['wb', 'row'], bench: 'wall', d: () => '25 wall-ball test; rest 10 min; then the 1 km-after-a-station test.'},
    ],
    partner: [{id: 'b-p', t: 'Partner practice', min: 40, eq: ['wb', 'row'], d: () => 'Practise wall-ball and row handovers (2 easy rounds), then run 10 min together at the slower partner’s pace.'}],
    retest: 'Both weeks are tests. Record every result in Athletes.',
    check: {t: 'Each athlete has a 5 km result and at least one station benchmark.', f: s => NAMES.every(n => hasBench(s, n, 'five') && ['ski', 'row', 'wall', 'loaded'].some(k => hasBench(s, n, k)))}},
  {k: 'found', name: 'Foundation', window: 'Until 24 weeks out', aim: 'Build an aerobic base you both own; learn every station.',
    solo: [
      {id: 'f-easy', t: 'Easy aerobic run', min: 40, eq: [], d: l => DOSE[l].easy + '.'},
      {id: 'f-str', t: 'Strength + carries', min: 45, eq: ['farm'], d: () => 'Squat, hinge, split squat 3 × 8 controlled, then 4 × 50 m farmers carry.'},
      {id: 'f-int', t: 'Aerobic intervals', min: 45, eq: [], d: l => DOSE[l].int + '.'},
      {id: 'f-erg', t: 'Erg technique', min: 35, eq: ['ski', 'row'], d: () => '4 × 4 min alternating SkiErg and row at conversational effort, focus on stroke rhythm.'},
      {id: 'f-long', t: 'Long easy run', min: 60, eq: [], d: l => DOSE[l].long + '.'},
    ],
    partner: [{id: 'f-p', t: 'Partner endurance', min: 50, eq: ['row', 'wb'], d: l => `Run together at the slower partner’s easy pace (${DOSE[l].easy}), then 2 easy rounds: 250 m row turns + 10-rep wall-ball sets.`}],
    retest: 'Every 4th week: lighter week, retest the 5 km and the loaded km.',
    check: {t: 'Each athlete has retested the 5 km at least 4 weeks after their first test.', f: s => NAMES.every(n => { const a = benchOf(s, n, 'five'); return a.length > 1 && days(a[0].date, a.at(-1).date) >= 28 })}},
  {k: 'build', name: 'Build', window: '24 – 9 weeks out', aim: 'Carry run speed through the stations.',
    solo: [
      {id: 'u-thr', t: 'Threshold intervals', min: 50, eq: [], d: l => DOSE[l].int + ', then 10 min easy.'},
      {id: 'u-sled', t: 'Sled + lunge strength', min: 50, eq: ['sled', 'sandbag'], d: () => '6 × 12.5 m sled push and 6 × 12.5 m pull at race load, then 4 × 25 m sandbag lunges.'},
      {id: 'u-easy', t: 'Easy run', min: 40, eq: [], d: l => DOSE[l].easy + '.'},
      {id: 'u-comp', t: 'Compromised running', min: 50, eq: ['ski', 'wb'], d: l => `3 rounds: ${DOSE[l].km} + 500 m SkiErg or 30 wall balls. Keep the last km within 10 s of the first.`},
      {id: 'u-long', t: 'Long easy run', min: 70, eq: [], d: l => DOSE[l].long + '.'},
    ],
    partner: [{id: 'u-p', t: 'Run under fatigue', min: 55, eq: ['sled', 'wb', 'row'], d: () => '3 rounds: 1 km together + 1 full station (rotate stations). Log the station split and the next km.'},
      {id: 'u-p2', t: 'Station circuit', min: 45, eq: ['ski', 'row', 'farm'], extra: true, d: () => 'Second partner day (only when both train 5+ days): 2 rounds of ski, row and farmers with planned handovers.'}],
    retest: 'Every 4th week: 5 km or loaded km, plus one full station team split.',
    check: {t: 'Every station has at least one logged team split and you have one rehearsal.', f: s => STATIONS.every((x, i) => s.team.some(t => t.key === String(i))) && (s.sims || []).length > 0}},
  {k: 'prep', name: 'Race prep', window: '8 – 3 weeks out', aim: 'Rehearse the race as a pair; lock the handovers.',
    solo: [
      {id: 'p-race', t: 'Race-pace kilometres', min: 50, eq: [], d: l => `${DOSE[l].km === 'easy run/walk' ? '6 × 3 min steady' : '6 × 1 km at planned run pace'}, 90 s jog.`},
      {id: 'p-easy', t: 'Easy run + strides', min: 40, eq: [], d: l => DOSE[l].easy + ', then 6 × 20 s relaxed strides.'},
      {id: 'p-str', t: 'Short strength', min: 35, eq: ['sled'], d: () => 'Lighter sled push/pull at race load, 3 × 12.5 m each, crisp not heavy.'},
      {id: 'p-long', t: 'Easy long run', min: 60, eq: [], d: l => DOSE[l].long + '.'},
    ],
    partner: [{id: 'p-sim', t: 'Doubles simulation', min: 65, eq: ['ski', 'sled', 'row', 'wb'], sim: true, d: () => 'Alternate weeks: runs 1–4 + stations 1–4, then 5–8. Every 3rd week a full rehearsal. Log it as a rehearsal.'}],
    retest: 'Full rehearsal 4 and 2 weeks before taper; compare with the race budget.',
    check: {t: 'A full rehearsal within 3% of the team goal.', f: s => { const r = latestFull(s); return !!r && r.total <= s.goal * 1.03 }}},
  {k: 'taper', name: 'Taper', window: 'Final 2 weeks', aim: 'Arrive fresh with a clear plan.',
    solo: [
      {id: 't-easy', t: 'Short easy run', min: 25, eq: [], d: () => '20–30 min conversational, finish with 4 short accelerations.'},
      {id: 't-rhy', t: 'Race rhythm', min: 25, eq: [], d: () => '3 × 1 km at planned race pace, full recovery. Stop feeling fresh.'},
    ],
    partner: [{id: 't-p', t: 'Handover walkthrough', min: 25, eq: ['wb'], d: () => 'Walk through all 8 openers and switch cues; 2 short wall-ball sets at race rhythm.'}],
    retest: 'No new tests. Race.',
    check: {t: 'Race date set and an opener chosen for all 8 stations.', f: s => !!s.race.date && s.hand.every(h => NAMES.includes(h.opener))}},
];

// One specific workout for each measurable opportunity.
const WORKOUT = {
  runs: p => `Compromised-run test: 4 × (1 km at ${p} per km + 15 wall balls), 2 min rest. Log each km; aim to hold the first.`,
  rox: () => 'Roxzone drill: on a 30 m lane, 8 × (run in, both touch the station mark, run out together). Time the total and repeat in 2 weeks.',
  st: [
    () => 'SkiErg handover test: 2 × 1,000 m with 4 min rest — first 250 m turns, then 125 m turns. Log each and the 1 km after.',
    () => 'Sled push test: 2 × 50 m at 152 kg — first single lengths, then 2-length turns. Log each and the 1 km after.',
    () => 'Sled pull test: 2 × 50 m at 103 kg — practise rope reset between turns. Log each and the 1 km after.',
    () => 'Burpee broad jump test: 2 × 80 m, first 10 m turns then 20 m turns. Log each and the 1 km after.',
    () => 'Row handover test: 2 × 1,000 m, 250 m vs 125 m turns; time the seat change. Log each and the 1 km after.',
    () => 'Farmers carry test: 2 × 200 m at 2 × 24 kg, 50 m vs 100 m turns with a fixed set-down mark.',
    () => 'Lunge test: 2 × 100 m at 20 kg, 25 m vs 50 m turns. Log each and the 1 km after.',
    () => 'Wall-ball test: 2 × 100 reps, sets of 10 vs 15 with called switches. Log each total.',
  ],
};
