// RepVision analysis engine — pure JavaScript, no DOM. Unit-tested in tests/core.test.mjs.
// Coordinates are normalized image coordinates: origin top-left, x right, y down, 0..1.
// A frame is { t: seconds, pts: [{x, y, v}] } using MediaPipe's 33 pose landmarks (v = visibility).

export const L = { nose: 0, lSh: 11, rSh: 12, lEl: 13, rEl: 14, lWr: 15, rWr: 16, lHip: 23, rHip: 24, lKn: 25, rKn: 26, lAn: 27, rAn: 28 };
export const SIDES = {
  left: { sh: 11, el: 13, wr: 15, hip: 23, kn: 25, an: 27 },
  right: { sh: 12, el: 14, wr: 16, hip: 24, kn: 26, an: 28 },
};
export const MIN_VIS = 0.5;
export const BONES = [[11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24], [23, 24], [23, 25], [25, 27], [24, 26], [26, 28], [27, 31], [28, 32]];
export const SKELETON_POINTS = [0, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28, 31, 32];

// ---------- Geometry ----------
export function pt(f, i) { const p = f.pts[i]; return p && (p.v ?? 1) >= MIN_VIS ? p : null; }
const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y });
const len = (v) => Math.hypot(v.x, v.y);
export const dist = (a, b) => len(sub(a, b));
const midpoint = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

/** Interior angle ABC at B in degrees (0..180). */
export function angle(a, b, c) {
  const v1 = sub(a, b), v2 = sub(c, b), d = len(v1) * len(v2);
  if (d < 1e-9) return 180;
  return Math.acos(Math.max(-1, Math.min(1, (v1.x * v2.x + v1.y * v2.y) / d))) * 180 / Math.PI;
}
/** Angle of the vector lower→upper away from straight up, degrees. */
export function fromVertical(lower, upper) {
  const v = sub(upper, lower), l = len(v);
  if (l < 1e-9) return 0;
  return Math.acos(Math.max(-1, Math.min(1, -v.y / l))) * 180 / Math.PI;
}
/** Signed distance of p from the line a→b; positive = below the line (y-down). */
export function signedOffset(p, a, b) {
  const d = sub(b, a), l = len(d);
  if (l < 1e-9) return 0;
  const cross = d.x * (p.y - a.y) - d.y * (p.x - a.x);
  return (d.x >= 0 ? 1 : -1) * cross / l;
}
export const avg = (a, b) => (a != null && b != null) ? (a + b) / 2 : (a ?? b ?? null);

function tri(f, side, k1, k2, k3) {
  const s = SIDES[side], a = pt(f, s[k1]), b = pt(f, s[k2]), c = pt(f, s[k3]);
  return a && b && c ? angle(a, b, c) : null;
}
export const kneeAngle = (f, side) => tri(f, side, 'hip', 'kn', 'an');
export const elbowAngle = (f, side) => tri(f, side, 'sh', 'el', 'wr');
export const hipAngle = (f, side) => tri(f, side, 'sh', 'hip', 'kn');

function midOf(f, i, j) { const a = pt(f, i), b = pt(f, j); return a && b ? midpoint(a, b) : (a || b); }
export const midShoulder = (f) => midOf(f, L.lSh, L.rSh);
export const midHip = (f) => midOf(f, L.lHip, L.rHip);
export function torsoLean(f) { const s = midShoulder(f), h = midHip(f); return s && h ? fromVertical(h, s) : null; }
export function torsoLength(f) { const s = midShoulder(f), h = midHip(f); return s && h ? dist(s, h) : null; }
export function isFrontal(f) {
  const l = pt(f, L.lSh), r = pt(f, L.rSh), t = torsoLength(f);
  return !!(l && r && t) && Math.abs(l.x - r.x) / t > 0.45;
}
export function visibleSide(f) {
  const sum = (s) => Object.values(SIDES[s]).reduce((acc, i) => acc + (f.pts[i]?.v ?? 0), 0);
  return sum('left') >= sum('right') ? 'left' : 'right';
}
export function hasPerson(f) {
  return !!f && [L.lSh, L.rSh, L.lHip, L.rHip].filter((i) => pt(f, i)).length >= 2;
}

// ---------- Exercises ----------
// Grouped by the station they use (built around an all-in-one rack like the MAXUM SX2:
// counterbalanced Smith machine, squat rack for a free barbell, dual-stack cables, pull-up bar and dip handles).
// motion: the tracked value leaves the start zone, passes the turn threshold, and returns.
// load: 'plates' = plates + bar weight; 'stack' = cable stack setting; 'added' = extra weight on a bodyweight move.
// checks: [name, param] pairs run by FormAnalyzer. miss: the issue logged for a partial rep.
export const GROUPS = { smith: 'Smith machine', barbell: 'Barbell & rack', cable: 'Cables', body: 'Bodyweight' };

const knees = (f) => avg(kneeAngle(f, 'left'), kneeAngle(f, 'right'));
const elbows = (f) => avg(elbowAngle(f, 'left'), elbowAngle(f, 'right'));
const hips = (f) => avg(hipAngle(f, 'left'), hipAngle(f, 'right'));
const frontKnee = (f) => { const v = [kneeAngle(f, 'left'), kneeAngle(f, 'right')].filter((x) => x != null); return v.length ? Math.min(...v) : null; };
export function shoulderAbduction(f, side) {
  const s = SIDES[side], h = pt(f, s.hip), sh = pt(f, s.sh), e = pt(f, s.el);
  return h && sh && e ? angle(h, sh, e) : null;
}
const abduction = (f) => avg(shoulderAbduction(f, 'left'), shoulderAbduction(f, 'right'));
/** Hand separation as a percentage of shoulder width (cable fly). */
export function handSpread(f) {
  const lw = pt(f, L.lWr), rw = pt(f, L.rWr), ls = pt(f, L.lSh), rs = pt(f, L.rSh);
  if (!(lw && rw && ls && rs)) return null;
  const sw = dist(ls, rs); return sw > 0.01 ? dist(lw, rw) / sw * 100 : null;
}

const LEGS = [[23, 24], [25, 26], [27, 28]];
const ARMS = [[11, 12], [13, 14], [15, 16]];
const BODY = [[11, 12], [23, 24], [25, 26]];

const HEAVY = {
  smith: 'Heavy set. Set the Smith safety stops just below your lowest point. You can bail at any height by rotating the bar onto the hooks.',
  barbell: 'Heavy set. Set the rack safety arms just below your lowest point, or use a spotter.',
};
const STUCK = {
  smith: 'Stuck? Rotate the bar onto the nearest hooks, or lower it onto the safety stops.',
  barbell: 'Stuck? Lower the bar onto the safety arms. Don\'t fight it.',
  cable: 'Stalled. Let the stack back down slowly. Don\'t let it slam.',
  body: 'Stalled. Lower yourself down with control.',
};

const X = (o) => ({ lower: false, view: 'side', load: 'plates', checks: [], needs: BODY, ...o });
export const EXERCISES = {
  // ----- Smith machine -----
  smithSquat: X({ name: 'Smith squat', group: 'smith', lower: true, icon: 'squat',
    tip: 'Phone side-on at hip height, 2–3 m from the Smith, whole body in frame. Set the safety stops just below your depth.',
    motion: { start: 160, turn: 100, dec: true, eccFirst: true }, angle: knees, needs: LEGS, miss: 'shallowDepth',
    checks: [['forwardLean', 45], ['kneesCaving'], ['weightShift']] }),
  smithBench: X({ name: 'Smith bench press', group: 'smith', icon: 'bench',
    tip: 'Phone side-on at bench height, about 2 m away, so your arm, shoulder and hips are visible. Set the safety stops just above your chest.',
    motion: { start: 150, turn: 95, dec: true, eccFirst: true }, angle: elbows, needs: [[11, 12], [13, 14], [15, 16], [23, 24]], miss: 'barNotToChest',
    checks: [['buttLift']], stuckMsg: 'Stuck? Rotate the bar onto the hooks, or lower it onto the safety stops above your chest.' }),
  smithIncline: X({ name: 'Smith incline press', group: 'smith', icon: 'bench',
    tip: 'Phone side-on at bench height, so your arm, shoulder and hips are visible. Set the safety stops just above your chest.',
    motion: { start: 150, turn: 95, dec: true, eccFirst: true }, angle: elbows, needs: [[11, 12], [13, 14], [15, 16], [23, 24]], miss: 'barNotToChest',
    checks: [['buttLift']], stuckMsg: 'Stuck? Rotate the bar onto the hooks, or lower it onto the safety stops.' }),
  smithPress: X({ name: 'Smith shoulder press', group: 'smith', icon: 'press', view: 'front',
    tip: 'Face the phone at chest height with your arms fully in frame at lockout. Seated or standing.',
    motion: { start: 105, turn: 155, dec: false, eccFirst: false }, angle: elbows, needs: ARMS, miss: 'incompleteLockout',
    checks: [['uneven'], ['leanBack', [20, 'leaningBack']]] }),
  smithRDL: X({ name: 'Smith Romanian deadlift', group: 'smith', lower: true, icon: 'hinge',
    tip: 'Phone side-on at knee height so your hips and back are visible.',
    motion: { start: 160, turn: 115, dec: true, eccFirst: true }, angle: hips, needs: [[11, 12], [23, 24], [25, 26]], miss: 'shortHinge',
    checks: [['kneesBentHinge'], ['barDrift']], heavyMsg: 'Heavy hinge. Set the safety stops just below your lowest point and keep your back flat.' }),
  smithRow: X({ name: 'Smith bent-over row', group: 'smith', icon: 'row',
    tip: 'Phone side-on at hip height so your arms and back are visible.',
    motion: { start: 145, turn: 95, dec: true, eccFirst: false }, angle: elbows, needs: [[11, 12], [13, 14], [15, 16], [23, 24]], miss: 'shortPull',
    checks: [['swing', [15, 'torsoRising']]] }),
  smithSplitSquat: X({ name: 'Smith split squat', group: 'smith', lower: true, icon: 'lunge',
    tip: 'Phone side-on at hip height. Stagger your feet under the bar.',
    motion: { start: 160, turn: 105, dec: true, eccFirst: true }, angle: frontKnee, needs: LEGS, miss: 'shallowDepth',
    checks: [['forwardLean', 30], ['kneeOverToes']] }),
  smithHipThrust: X({ name: 'Smith hip thrust', group: 'smith', lower: true, icon: 'thrust',
    tip: 'Phone side-on at floor level, about 2 m away, so your shoulders, hips and knees are in frame. Pad the bar.',
    motion: { start: 130, turn: 165, dec: false, eccFirst: false }, angle: hips, needs: BODY, miss: 'noLockout', checks: [] }),

  // ----- Barbell & rack ----- (keys squat/deadlift/press kept from v1 so saved history still matches)
  squat: X({ name: 'Back squat', group: 'barbell', lower: true, icon: 'squat',
    tip: 'Phone side-on at hip height, 2–3 m away, whole body in frame. Set the safety arms just below depth.',
    motion: { start: 160, turn: 100, dec: true, eccFirst: true }, angle: knees, needs: LEGS, miss: 'shallowDepth',
    checks: [['forwardLean', 55], ['kneesCaving'], ['weightShift']],
    heavyMsg: 'Heavy squat (90%+ of your estimated max). Set the safety arms just below depth or use a spotter.' }),
  frontSquat: X({ name: 'Front squat', group: 'barbell', lower: true, icon: 'squat',
    tip: 'Phone side-on at hip height, whole body in frame. Set the safety arms just below depth.',
    motion: { start: 160, turn: 100, dec: true, eccFirst: true }, angle: knees, needs: LEGS, miss: 'shallowDepth',
    checks: [['forwardLean', 40], ['kneesCaving'], ['weightShift']] }),
  deadlift: X({ name: 'Deadlift', group: 'barbell', lower: true, icon: 'hinge',
    tip: 'Phone side-on at knee height so the bar path and hips are visible.',
    motion: { start: 125, turn: 165, dec: false, eccFirst: false }, angle: hips, needs: [[11, 12], [23, 24], [25, 26], [27, 28]],
    checks: [['barDrift'], ['hyperextend'], ['hipsFirst']], fastLowerOk: true,
    heavyMsg: 'Heavy pull. Brace hard, and lower the bar rather than grinding with a rounded back.',
    stuckMsg: "Can't finish the lockout? Lower the bar with control. Don't round your back to finish." }),
  benchPress: X({ name: 'Bench press', group: 'barbell', icon: 'bench',
    tip: 'Phone side-on at bench height, about 2 m away. Set the rack safety arms just below chest height.',
    motion: { start: 150, turn: 95, dec: true, eccFirst: true }, angle: elbows, needs: [[11, 12], [13, 14], [15, 16], [23, 24]], miss: 'barNotToChest',
    checks: [['buttLift']], heavyMsg: 'Heavy bench. Set the safety arms just below chest height, or use a spotter. Never bench heavy alone without safeties.',
    stuckMsg: 'Stuck? Lower the bar onto the safety arms. Don\'t try to grind it out alone.' }),
  press: X({ name: 'Overhead press', group: 'barbell', icon: 'press', view: 'front',
    tip: 'Face the phone at chest height so your arms stay in frame at lockout.',
    motion: { start: 105, turn: 155, dec: false, eccFirst: false }, angle: elbows, needs: ARMS, miss: 'incompleteLockout',
    checks: [['uneven'], ['leanBack', [20, 'leaningBack']]], heavyMsg: 'Heavy press. Take it from the J-hooks and keep your core locked.' }),
  barbellRow: X({ name: 'Barbell row', group: 'barbell', icon: 'row',
    tip: 'Phone side-on at hip height so your arms and back are visible.',
    motion: { start: 145, turn: 95, dec: true, eccFirst: false }, angle: elbows, needs: [[11, 12], [13, 14], [15, 16], [23, 24]], miss: 'shortPull',
    checks: [['swing', [15, 'torsoRising']]] }),

  // ----- Cables (functional trainer) -----
  curl: X({ name: 'Bicep curl', group: 'cable', icon: 'curl', view: 'front', load: 'stack',
    tip: 'Low pulley. Face the phone at chest height with your upper body and hips in frame. Works with dumbbells too.',
    motion: { start: 145, turn: 60, dec: true, eccFirst: false }, angle: elbows, needs: ARMS, miss: 'incompleteCurl',
    checks: [['elbowDrift', 35], ['swing', [14, 'swinging']]] }),
  pushdown: X({ name: 'Tricep pushdown', group: 'cable', icon: 'pushdown', view: 'side', load: 'stack',
    tip: 'High pulley. Phone side-on at chest height so your elbow stays in view.',
    motion: { start: 105, turn: 155, dec: false, eccFirst: false }, angle: elbows, needs: ARMS, miss: 'incompleteExtension',
    checks: [['elbowDrift', 30], ['swing', [14, 'swinging']]] }),
  cableRow: X({ name: 'Cable row', group: 'cable', icon: 'row', load: 'stack',
    tip: 'Mid or low pulley. Phone side-on at chest height so your arm and torso are visible.',
    motion: { start: 145, turn: 100, dec: true, eccFirst: false }, angle: elbows, needs: [[11, 12], [13, 14], [15, 16], [23, 24]], miss: 'shortPull',
    checks: [['swing', [20, 'torsoRising']]] }),
  pulldown: X({ name: 'Lat pulldown', group: 'cable', icon: 'pull', view: 'front', load: 'stack',
    tip: 'High pulley, kneeling or seated. Face the phone so your hands are still in frame at the top.',
    motion: { start: 145, turn: 85, dec: true, eccFirst: false }, angle: elbows, needs: ARMS, miss: 'shortPull',
    checks: [['leanBack', [30, 'leaningBackPull']], ['swing', [20, 'swinging']]] }),
  cableFly: X({ name: 'Cable fly', group: 'cable', icon: 'fly', view: 'front', load: 'stack',
    tip: 'Both arms at shoulder height. Face the phone with both hands in frame when your arms are open.',
    motion: { start: 200, turn: 90, dec: true, eccFirst: false }, angle: handSpread, needs: ARMS, miss: 'shortSqueeze',
    checks: [['swing', [14, 'swinging']]] }),
  lateralRaise: X({ name: 'Lateral raise', group: 'cable', icon: 'raise', view: 'front', load: 'stack',
    tip: 'Low pulley (or dumbbells). Face the phone with your arms in frame at shoulder height.',
    motion: { start: 35, turn: 75, dec: false, eccFirst: false }, angle: abduction, needs: [[11, 12], [13, 14], [23, 24]], miss: 'lowRaise',
    checks: [['swing', [12, 'swinging']]] }),

  // ----- Bodyweight (pull-up bar, dip handles, floor) -----
  pullup: X({ name: 'Pull-up', group: 'body', icon: 'pull', view: 'front', load: 'added',
    tip: 'Face the phone from behind or in front, far enough back that your hands on the bar and your hips are in frame.',
    motion: { start: 145, turn: 80, dec: true, eccFirst: false }, angle: elbows, needs: ARMS, miss: 'chinNotOverBar',
    checks: [['swing', [18, 'kipping']]] }),
  dip: X({ name: 'Dip', group: 'body', icon: 'dip', load: 'added',
    tip: 'Phone side-on at chest height on the dip handles, whole upper body in frame.',
    motion: { start: 150, turn: 95, dec: true, eccFirst: true }, angle: elbows, needs: ARMS, miss: 'shallowDip',
    checks: [['dipDepth']] }),
  pushup: X({ name: 'Push-up', group: 'body', icon: 'pushup', load: 'added',
    tip: 'Phone side-on at floor level, about 2 m away, head to feet in frame.',
    motion: { start: 150, turn: 95, dec: true, eccFirst: true }, angle: elbows, needs: [[11, 12], [13, 14], [15, 16], [23, 24]], miss: 'shallowPushup',
    checks: [['hipLine']] }),
  lunge: X({ name: 'Lunge', group: 'body', lower: true, icon: 'lunge', load: 'added',
    tip: 'Phone side-on at hip height with room to step forward.',
    motion: { start: 160, turn: 105, dec: true, eccFirst: true }, angle: frontKnee, needs: LEGS, miss: 'shallowDepth',
    checks: [['forwardLean', 30], ['kneeOverToes']] }),
};
for (const e of Object.values(EXERCISES)) {
  e.bodyweight = e.load === 'added';
  e.heavyMsg ??= HEAVY[e.group] ?? null;
  e.stuckMsg ??= STUCK[e.group];
}

/** True when, for each joint pair the exercise needs, at least one side is visible and inside the frame. */
export function inFrame(f, exKey) {
  if (!f) return false;
  return EXERCISES[exKey].needs.every((pair) => pair.some((i) => {
    const p = pt(f, i); return p && p.x > 0.02 && p.x < 0.98 && p.y > 0.02 && p.y < 0.98;
  }));
}

/** Weight step for the +/- buttons and for next-set advice. */
export function increment(unit, lower, load = 'plates') {
  if (load === 'stack' || load === 'added') return unit === 'kg' ? 2.5 : 5;
  return unit === 'kg' ? (lower ? 5 : 2.5) : (lower ? 10 : 5);
}
export const toUnit = (v, from, to) => from === to ? v : (from === 'kg' ? v * 2.20462 : v / 2.20462);

// ---------- Rep counter ----------
export class RepCounter {
  constructor(motion, hysteresis = 12) {
    Object.assign(this, { m: motion, h: hysteresis, phase: 'waiting', full: 0, partial: 0, a: null });
  }
  atStart(a) { return this.m.dec ? a >= this.m.start : a <= this.m.start; }
  left(a) { return this.m.dec ? a < this.m.start - this.h : a > this.m.start + this.h; }
  turned(a) { return this.m.dec ? a <= this.m.turn : a >= this.m.turn; }
  beyond(a, b) { return this.m.dec ? a < b : a > b; }
  get progress() {
    if (this.a == null) return 0;
    return Math.max(0, Math.min(1, (this.a - this.m.start) / (this.m.turn - this.m.start)));
  }
  timeInRep(now) { return this.phase === 'first' || this.phase === 'second' ? now - this.rs : 0; }
  timeSinceTurn(now) { return this.phase === 'second' ? now - this.tt : 0; }

  /** Feed one angle sample; returns a rep object when a rep (full or partial) finishes. */
  update(raw, t) {
    const a = this.a == null ? raw : this.a + 0.45 * (raw - this.a);
    this.a = a;
    switch (this.phase) {
      case 'waiting': if (this.atStart(a)) this.phase = 'ready'; return null;
      case 'ready': if (this.left(a)) { this.phase = 'first'; this.rs = t; this.peak = a; } return null;
      case 'first':
        if (this.beyond(a, this.peak)) this.peak = a;
        if (this.turned(a)) { this.phase = 'second'; this.tt = t; }
        else if (this.atStart(a)) { this.phase = 'ready'; this.partial++; return this.result(false, t, t); }
        return null;
      case 'second':
        if (this.beyond(a, this.peak)) { this.peak = a; this.tt = t; }
        if (this.atStart(a)) { this.phase = 'ready'; this.full++; return this.result(true, t, this.tt); }
        return null;
    }
    return null;
  }
  result(full, end, turn) {
    const first = Math.max(0, turn - this.rs), second = Math.max(0, end - turn);
    return {
      index: full ? this.full : this.full + 1, full, start: this.rs, end,
      peak: this.peak, rom: Math.abs(this.m.start - this.peak),
      conc: this.m.eccFirst ? second : first, ecc: this.m.eccFirst ? first : second,
      issues: [], quality: 1,
    };
  }
}

// ---------- Form ----------
// [title, spoken cue, severity 0 info / 1 warning / 2 danger, optional safety note]
export const ISSUES = {
  shallowDepth: ['Shallow depth', 'Sit deeper. Hips to knee level.', 0],
  kneesCaving: ['Knees caving in', 'Push your knees out over your toes.', 2, 'Knees caving in strains the knee ligaments.'],
  forwardLean: ['Too much forward lean', 'Chest up. Stay tall.', 1],
  weightShift: ['Shifting to one side', 'Even weight on both legs.', 1],
  kneeOverToes: ['Knee drifting far forward', 'Sit back a little more into your hips.', 0],
  hipsSagging: ['Hips sagging', 'Squeeze your glutes. Hips up in line.', 2, 'A sagging midline compresses the lower back.'],
  hipsPiking: ['Hips piking up', 'Lower your hips. Straight line head to heels.', 0],
  shallowPushup: ['Not going low enough', 'Chest closer to the floor.', 0],
  elbowsDrifting: ['Elbows drifting forward', 'Pin your elbows to your sides.', 0],
  swinging: ['Swinging the body', 'No swinging. Keep your torso still.', 1],
  incompleteCurl: ['Incomplete curl', 'Squeeze all the way to the top.', 0],
  leaningBack: ['Leaning back', "Brace your core. Ribs down, don't lean back.", 2, 'Leaning back under load stresses the lower back.'],
  unevenPress: ['Uneven press', 'Press both arms evenly.', 1],
  incompleteLockout: ['Incomplete lockout', 'Lock it out overhead.', 0],
  barDrifting: ['Bar drifting away', 'Keep the bar close. Drag it up your legs.', 2, 'A bar away from your body multiplies lower-back load.'],
  hyperextending: ['Over-extending at lockout', "Stand tall at the top. Don't lean back.", 2, 'Leaning back at lockout compresses the lower back.'],
  hipsRiseFirst: ['Hips shooting up first', 'Push the floor away. Hips and chest rise together.', 2, 'Hips rising first turns the pull into a lower-back lift.'],
  droppingFast: ['Dropping too fast', 'Control the way down.', 1, 'Uncontrolled lowering raises injury risk at the bottom.'],
  buttLift: ['Hips lifting off the bench', 'Keep your glutes on the bench. Drive through your feet.', 2, 'Lifting your hips arches the lower back under load.'],
  barNotToChest: ['Bar not reaching your chest', 'Lower the bar all the way to your chest.', 0],
  squattingHinge: ['Bending the knees too much', 'Soft knees only. Push your hips back.', 0],
  shortHinge: ['Short hinge', 'Hinge further. Bar to mid-shin with a flat back.', 0],
  torsoRising: ['Using momentum', 'Hold your torso still. Pull with your back.', 1],
  kipping: ['Swinging between reps', 'Stay tight. No swinging.', 1],
  chinNotOverBar: ['Not pulling high enough', 'Pull higher. Chin over the bar.', 0],
  shallowDip: ['Shallow dip', 'Lower until your upper arms are level with the floor.', 0],
  dipTooDeep: ['Dipping too deep', "Stop at upper arms level with the floor. Don't sink lower.", 2, 'Very deep dips put heavy strain on the front of the shoulder.'],
  incompleteExtension: ['Arms not straightening', 'Fully straighten your arms at the bottom.', 0],
  shortPull: ['Short pull', 'Pull all the way in and squeeze your shoulder blades.', 0],
  lowRaise: ['Not raising high enough', 'Raise to shoulder height.', 0],
  shortSqueeze: ['Hands not meeting', 'Bring your hands all the way together.', 0],
  noLockout: ['No hip lockout', 'Squeeze your glutes to full lockout.', 0],
  leaningBackPull: ['Leaning back too far', 'Stay more upright. Pull with your lats, not your bodyweight.', 1],
};
export const issueInfo = (k) => { const [title, cue, sev, note] = ISSUES[k]; return { key: k, title, cue, sev, note }; };
export const SEV = { info: 0, warning: 1, danger: 2 };

/** Per-frame form checks. c = { f, phase, mid, near, progress, frontal, lean, t, j, a (the analyzer) }. Return an issue key or nothing. */
const CHECKS = {
  forwardLean: (c, max) => c.mid && !c.frontal && c.lean > max && 'forwardLean',
  kneesCaving: (c) => {
    if (!(c.mid && c.near && c.frontal)) return;
    const lk = pt(c.f, L.lKn), rk = pt(c.f, L.rKn), la = pt(c.f, L.lAn), ra = pt(c.f, L.rAn);
    if (!(lk && rk && la && ra)) return;
    const kw = Math.abs(lk.x - rk.x), aw = Math.abs(la.x - ra.x);
    return aw > 0.02 && kw < aw * 0.8 && 'kneesCaving';
  },
  weightShift: (c) => {
    if (!(c.mid && c.frontal)) return;
    const l = kneeAngle(c.f, 'left'), r = kneeAngle(c.f, 'right');
    return l != null && r != null && Math.abs(l - r) > 22 && 'weightShift';
  },
  kneeOverToes: (c) => {
    const k = pt(c.f, c.j.kn), a = pt(c.f, c.j.an), h = pt(c.f, c.j.hip);
    if (!(c.mid && c.near && !c.frontal && k && a && h && c.t)) return;
    const fwd = k.x >= h.x ? 1 : -1;
    return (k.x - a.x) * fwd / c.t > 0.45 && 'kneeOverToes';
  },
  hipLine: (c) => {
    const s = pt(c.f, c.j.sh), h = pt(c.f, c.j.hip), a = pt(c.f, c.j.an);
    if (!((c.mid || c.phase === 'ready') && s && h && a && c.t)) return;
    const off = signedOffset(h, s, a) / c.t;
    return off > 0.12 ? 'hipsSagging' : off < -0.18 ? 'hipsPiking' : null;
  },
  elbowDrift: (c, max) => {
    const s = pt(c.f, c.j.sh), e = pt(c.f, c.j.el);
    return c.mid && s && e && 180 - fromVertical(s, e) > max && 'elbowsDrifting';
  },
  swing: (c, [max, key]) => c.a.leanRange && c.a.leanRange[1] - c.a.leanRange[0] > max && key,
  leanBack: (c, [max, key]) => c.mid && !c.frontal && c.lean > max && key,
  uneven: (c) => {
    const lw = pt(c.f, L.lWr), rw = pt(c.f, L.rWr);
    return c.mid && c.frontal && lw && rw && c.t && Math.abs(lw.y - rw.y) / c.t > 0.22 && 'unevenPress';
  },
  barDrift: (c) => {
    const w = pt(c.f, c.j.wr), a = pt(c.f, c.j.an);
    return c.mid && !c.frontal && w && a && c.t && Math.abs(w.x - a.x) / c.t > 0.35 && 'barDrifting';
  },
  hyperextend: (c) => {
    const s = pt(c.f, c.j.sh), h = pt(c.f, c.j.hip), n = pt(c.f, L.nose);
    if (!((c.phase === 'second' || c.phase === 'ready') && !c.frontal && s && h && n && c.lean > 15)) return;
    const facing = n.x >= s.x ? 1 : -1; // the face points forward
    return (s.x - h.x) * facing < 0 && 'hyperextending';
  },
  hipsFirst: (c) => {
    if (!(c.phase === 'first' && c.progress < 0.5)) return;
    const hip = avg(hipAngle(c.f, 'left'), hipAngle(c.f, 'right')), knee = avg(kneeAngle(c.f, 'left'), kneeAngle(c.f, 'right'));
    if (hip == null || knee == null) return;
    const e = c.a.early; e.push([hip, knee]);
    if (e.length <= 4) return;
    const [h0, k0] = e[0], [h1, k1] = e[e.length - 1];
    return k1 - k0 > 20 && h1 - h0 < (k1 - k0) * 0.3 && 'hipsRiseFirst';
  },
  // Lying on a bench, side view: hips rising above the shoulder→knee line.
  buttLift: (c) => {
    const s = pt(c.f, c.j.sh), h = pt(c.f, c.j.hip), k = pt(c.f, c.j.kn);
    return c.mid && !c.frontal && s && h && k && c.t && signedOffset(h, s, k) / c.t < -0.15 && 'buttLift';
  },
  kneesBentHinge: (c) => {
    const k = avg(kneeAngle(c.f, 'left'), kneeAngle(c.f, 'right'));
    return c.mid && c.near && k != null && k < 130 && 'squattingHinge';
  },
  dipDepth: (c) => {
    const e = avg(elbowAngle(c.f, 'left'), elbowAngle(c.f, 'right'));
    return c.mid && e != null && e < 65 && 'dipTooDeep';
  },
};

export class FormAnalyzer {
  constructor(exKey, persistence = 5) {
    Object.assign(this, { ex: exKey, def: EXERCISES[exKey], persist: persistence, streaks: {}, repIssues: new Set(), active: [], leanRange: null, early: [] });
  }
  beginRep() { this.repIssues.clear(); this.leanRange = null; this.early = []; }

  analyse(f, phase, progress) {
    const mid = phase === 'first' || phase === 'second', lean = torsoLean(f);
    if (lean != null && mid) this.leanRange = this.leanRange ? [Math.min(this.leanRange[0], lean), Math.max(this.leanRange[1], lean)] : [lean, lean];
    const c = { f, phase, progress, mid, near: progress > 0.75, frontal: isFrontal(f), lean, t: torsoLength(f), j: SIDES[visibleSide(f)], a: this };
    const raw = new Set();
    for (const [name, param] of this.def.checks) { const k = CHECKS[name](c, param); if (k) raw.add(k); }

    for (const k of Object.keys(ISSUES)) this.streaks[k] = raw.has(k) ? (this.streaks[k] || 0) + 1 : 0;
    const confirmed = Object.keys(this.streaks).filter((k) => this.streaks[k] >= this.persist);
    for (const k of confirmed) { this.repIssues.add(k); if (!this.active.includes(k)) this.active.push(k); }
    this.active = this.active.filter((k) => raw.has(k));
    return this.active;
  }

  /** Grade a finished rep: adds range-of-motion and tempo faults and a 0..1 quality score. */
  finish(rep) {
    if (!rep.full && this.def.miss) this.repIssues.add(this.def.miss);
    if (rep.full && rep.ecc > 0 && rep.ecc < 0.35 && !this.def.fastLowerOk) this.repIssues.add('droppingFast');
    rep.issues = [...this.repIssues].sort((a, b) => ISSUES[b][2] - ISSUES[a][2]);
    rep.quality = scoreRep(rep.issues, rep.full);
    this.repIssues.clear(); this.leanRange = null;
    return rep;
  }
}
export function scoreRep(issues, full) {
  let s = full ? 1 : 0.6;
  for (const k of issues) s -= [0.08, 0.15, 0.3][ISSUES[k][2]];
  return Math.max(0, Math.min(1, s));
}

// ---------- Safety ----------
export class SafetyMonitor {
  constructor(exKey) { this.ex = exKey; this.reps = []; this.raised = new Set(); }
  fire(out, kind, sev, message, spoken) {
    if (this.raised.has(kind)) return;
    this.raised.add(kind); out.push({ kind, sev, message, spoken });
  }
  clear(kind) { this.raised.delete(kind); }

  preSet(weight, e1rm, setsToday) {
    const out = [];
    const def = EXERCISES[this.ex];
    if (e1rm > 0 && weight >= e1rm * 0.9 && def.heavyMsg)
      this.fire(out, 'heavy', 1, def.heavyMsg, 'Heavy one. Make sure your safeties are set.');
    if (setsToday === 0 && e1rm > 0 && weight >= e1rm * 0.7)
      this.fire(out, 'warmup', 0, "First set of the day and it's over 70% of your max. Do one or two lighter warm-up sets first.", 'Warm up with a lighter set first.');
    return out;
  }

  afterRep(rep) {
    this.reps.push(rep);
    const out = [], full = this.reps.filter((r) => r.full);
    if (full.length >= 3) {
      const base = Math.min(...full.slice(0, 3).map((r) => r.conc).filter((x) => x > 0));
      const ratio = full[full.length - 1].conc / base;
      if (isFinite(ratio)) {
        if (ratio > 2) this.fire(out, 'nearFailure', 2, "Bar speed has dropped by more than half. You're close to failure, so finish this rep safely and rack it.", 'That was a grinder. Rack it safely.');
        else if (ratio > 1.5) this.fire(out, 'fatigue', 1, `Rep speed is ${Math.round((ratio - 1) * 100)}% slower. Probably one to three reps left.`, 'Slowing down. A couple more, stay tight.');
      }
    }
    if (full.length >= 4) {
      const first = (full[0].rom + full[1].rom) / 2, last = (full.at(-1).rom + full.at(-2).rom) / 2;
      if (first > 0 && last < first * 0.8) this.fire(out, 'romShrinking', 1, 'Your range of motion has shrunk by over 20% since the first reps.', 'Reps are getting short. Full range or end the set.');
    }
    const danger = this.reps.slice(-2).flatMap((r) => r.issues).filter((k) => ISSUES[k][2] === 2);
    if (this.reps.length >= 2 && danger.length >= 2)
      this.fire(out, 'formBreakdown', 2, `Form is breaking down (${[...new Set(danger)].map((k) => ISSUES[k][0].toLowerCase()).join(', ')}). End the set to stay safe.`, "Form's breaking down. Rack it, that's a good set.");
    return out;
  }

  monitor(counter, visible, secondsGone, now) {
    const out = [], limit = this.ex === 'deadlift' ? 6 : 4.5;
    if (counter.timeSinceTurn(now) > limit || counter.timeInRep(now) > limit + 3) {
      const msg = EXERCISES[this.ex].stuckMsg;
      this.fire(out, 'stuck', 2, msg, "Stuck? Bail out safely. Don't fight it.");
    }
    if (!visible && secondsGone > 2.5 && counter.phase !== 'waiting')
      this.fire(out, 'lost', 1, "I've lost sight of you. Move back into frame, and if you're hurt, stop now.", "I can't see you. Are you okay?");
    return out;
  }
}

// ---------- Progression & records ----------
export const epley = (w, reps) => (w > 0 && reps > 0) ? (reps === 1 ? w : w * (1 + reps / 30)) : 0;
export const fmt = (v) => Number.isInteger(v) ? String(v) : (Math.round(v * 10) / 10).toString();
const roundTo = (v, step) => Math.round(v / step) * step;

export function summarize(set) {
  const full = set.reps.filter((r) => r.full);
  const quality = full.length ? full.reduce((a, r) => a + r.quality, 0) / full.length : 0;
  let streak = 0, best = 0;
  for (const r of set.reps) { if (r.full && r.quality >= 0.85) best = Math.max(best, ++streak); else streak = 0; }
  let vloss = 1;
  if (full.length >= 2) {
    const base = Math.min(...full.slice(0, 3).map((r) => r.conc).filter((x) => x > 0));
    if (isFinite(base) && base > 0) vloss = full.at(-1).conc / base;
  }
  return { fullReps: full.length, partials: set.reps.length - full.length, quality, e1rm: epley(set.weight, full.length), volume: set.weight * full.length, cleanStreak: best, vloss };
}

export const PR_TYPES = {
  heaviest: 'Heaviest weight', mostReps: 'Most reps in a set', e1rm: 'Estimated one-rep max', volume: 'Best set volume', clean: 'Clean reps in a row',
};
export const PR_WEIGHT = new Set(['heaviest', 'e1rm', 'volume']);

/** bests: { type: value in set.unit }. Returns new records [{type, value, previous}]. */
export function newRecords(set, sum, bests, load = 'plates') {
  const vals = { mostReps: sum.fullReps, clean: sum.cleanStreak };
  if (set.weight > 0 && sum.fullReps > 0) {
    vals.heaviest = set.weight;
    // Added weight on a pull-up or dip isn't the whole load, so a one-rep-max estimate from it would mislead.
    if (load !== 'added') Object.assign(vals, { e1rm: sum.e1rm, volume: sum.volume });
  }
  return Object.entries(vals).filter(([k, v]) => v > 0 && (bests[k] == null || v > bests[k] + 1e-9))
    .map(([type, value]) => ({ type, value, previous: bests[type] ?? null }));
}

/** Next-set suggestion: push when clean and fast, hold when it was a grind, back off when form broke. */
export function recommend(set, sum) {
  const def = EXERCISES[set.ex], inc = increment(set.unit, def.lower, def.load), hit = sum.fullReps >= set.target, q = sum.quality;
  if (set.weight === 0) {
    return hit && q >= 0.8
      ? { action: 'up', weight: 0, reps: set.target + 2, reason: `Clean set. Go for ${set.target + 2} reps next time.` }
      : { action: 'hold', weight: 0, reps: set.target, reason: `Get ${set.target} clean reps before adding more.` };
  }
  if (q < 0.6) {
    const w = roundTo(set.weight * 0.9, inc / 2);
    return { action: 'down', weight: w, reps: set.target, reason: `Form scored ${Math.round(q * 100)}%. Drop to ${fmt(w)} ${set.unit} and groove the movement.` };
  }
  if (hit && q >= 0.8 && sum.vloss < 1.4) {
    const jump = sum.fullReps - set.target >= 3 ? inc * 2 : inc;
    return { action: 'up', weight: set.weight + jump, reps: set.target, reason: `You had more in the tank. Add ${fmt(jump)} ${set.unit}: ${fmt(set.weight + jump)} next set.` };
  }
  if (hit) return { action: 'hold', weight: set.weight, reps: set.target, reason: `Target hit, but it was a grind. Stay at ${fmt(set.weight)} until it moves fast.` };
  return { action: 'hold', weight: set.weight, reps: set.target, reason: `${sum.fullReps} of ${set.target} reps. Same weight next set, and beat ${sum.fullReps}.` };
}

// ---------- Coach script ----------
const pick = (a) => a[Math.floor(Math.random() * a.length)];
export function coachAfterRep(rep, fullReps, target, vloss, style) {
  const lines = [];
  if (!rep.full) {
    if (rep.issues[0]) lines.push({ text: `Doesn't count. ${ISSUES[rep.issues[0]][1]}`, prio: 2, key: 'partial' });
    return lines;
  }
  lines.push({ text: String(fullReps), prio: 0, key: 'count' });
  const left = target - fullReps;
  const S = (calm, hype, drill) => ({ calm, hype, drill })[style] ?? hype;
  if (left === 3) lines.push({ text: 'Three more', prio: 1, key: 'cd' });
  else if (left === 2) lines.push({ text: 'Two more', prio: 1, key: 'cd' });
  else if (left === 1) lines.push({ text: S('Last one', 'Last one! Make it your best!', 'Last rep! Finish it!'), prio: 1, key: 'cd' });
  else if (left === 0) lines.push({ text: vloss < 1.3
      ? S('Target reached. You look strong, one more if it feels good.', "That's the target! Still fast, give me one more!", "Target done. You've got more. One more rep!")
      : S('Target reached. Nice work, rack it.', 'Target smashed! Rack it!', 'Done. Rack it.'), prio: 1, key: 'target' });
  else if (left < 0) lines.push({ text: vloss >= 1.5 ? 'Great set. Rack it now.' : S(`Plus ${-left}. Stop whenever form slips.`, `Plus ${-left}! You're on fire!`, `Plus ${-left}. Again!`), prio: 1, key: 'beyond' });
  else if (rep.quality >= 0.9 && fullReps % 3 === 0) lines.push({ text: pick(S(['Smooth.', 'Good rep.', 'Nice control.'], ['Beautiful rep!', 'Perfect form!', 'Strong!'], ['Acceptable.', 'Keep moving.', 'Good. Again.'])), prio: 1, key: 'praise' });
  if (rep.issues[0]) { const k = rep.issues[0]; lines.push({ text: ISSUES[k][1], prio: ISSUES[k][2] === 2 ? 3 : 2, key: k }); }
  return lines;
}
export function coachIntro(exKey, weight, unit, target, style) {
  const load = weight > 0 ? `${fmt(weight)} ${unit}, ` : '', n = EXERCISES[exKey].name;
  return { calm: `${n}. ${load}${target} reps. Get set when you're ready.`, hype: `${n}! ${load}${target} reps. Let's go!`, drill: `${n}. ${load}${target} reps. Get in position. Now!` }[style];
}
