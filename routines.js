// Ritual warm-up, mobility, stretching and breathing library + routine builder. Pure JavaScript.
// Each move carries keyframes for an animated stick-figure demo (see figurePoints).

// ---------- Muscles worked by each strength exercise (drives warm-up and stretch picks) ----------
export const EXERCISE_MUSCLES = {
  smithSquat: ['quads', 'glutes', 'core'], squat: ['quads', 'glutes', 'core'], frontSquat: ['quads', 'glutes', 'core'],
  smithSplitSquat: ['quads', 'glutes', 'hips'], lunge: ['quads', 'glutes', 'hips'], smithHipThrust: ['glutes', 'hamstrings'],
  deadlift: ['hamstrings', 'glutes', 'back'], smithRDL: ['hamstrings', 'glutes', 'back'],
  smithBench: ['chest', 'triceps', 'shoulders'], smithIncline: ['chest', 'shoulders', 'triceps'], benchPress: ['chest', 'triceps', 'shoulders'],
  pushup: ['chest', 'triceps', 'core'], dip: ['chest', 'triceps', 'shoulders'], cableFly: ['chest', 'shoulders'],
  smithPress: ['shoulders', 'triceps'], press: ['shoulders', 'triceps', 'core'], lateralRaise: ['shoulders'],
  smithRow: ['back', 'biceps'], barbellRow: ['back', 'biceps'], cableRow: ['back', 'biceps'], pulldown: ['back', 'biceps'], pullup: ['back', 'biceps'],
  curl: ['biceps'], pushdown: ['triceps'],
};
export const UPPER = ['chest', 'back', 'shoulders', 'biceps', 'triceps', 'neck'];
export const LOWER = ['quads', 'glutes', 'hamstrings', 'hips', 'calves'];
export const MUSCLE_LABEL = { chest: 'Chest', back: 'Back', shoulders: 'Shoulders', biceps: 'Biceps', triceps: 'Triceps', neck: 'Neck', core: 'Core', quads: 'Quads', glutes: 'Glutes', hamstrings: 'Hamstrings', hips: 'Hips', calves: 'Calves', full: 'Full body' };

// ---------- Moves ----------
// kf: keyframes of pose parameters (see figurePoints). dose: { secs } or { reps }, perSide doubles the time.
const M = (o) => ({ perSide: false, level: 1, equipment: null, side: false, ...o });
export const MOVES = {
  // Light cardio
  march: M({ name: 'March in place', kind: 'cardio', muscles: ['full'], dose: { secs: 90 }, side: true,
    how: ['Stand tall and march, lifting your knees to hip height.', 'Swing your arms naturally. Speed up into a light jog if you feel good.'],
    safety: 'Keep it easy: you should still be able to talk.',
    kf: [{ legs: [80, 0, -5, -5], arms: [-30, 10, 30, 60] }, { legs: [-5, -5, 80, 0], arms: [30, 60, -30, 10] }] }),
  jacks: M({ name: 'Jumping jacks', kind: 'cardio', muscles: ['full'], dose: { secs: 45 }, level: 2,
    how: ['Jump your feet wide as your arms sweep overhead.', 'Jump back together as your arms come down. Land softly.'],
    safety: 'Step out instead of jumping if your knees or ankles complain.',
    kf: [{ arms: [12, 12, 12, 12], legs: [4, 4, 4, 4] }, { arms: [165, 175, 165, 175], legs: [18, 18, 18, 18], y: 0.53 }] }),
  // Upper-body mobility
  armcircles: M({ name: 'Arm circles', kind: 'dynamic', muscles: ['shoulders', 'chest'], dose: { secs: 40 },
    how: ['Hold your arms straight out to the sides.', 'Draw small circles, growing bigger. Switch direction halfway.'],
    safety: 'Keep your shoulders down, away from your ears.',
    kf: [{ arms: [80, 80, 80, 80] }, { arms: [100, 100, 100, 100] }, { arms: [80, 80, 80, 80] }] }),
  passthrough: M({ name: 'Band pass-throughs', kind: 'dynamic', muscles: ['shoulders', 'chest', 'back'], dose: { reps: 10 }, equipment: 'band', side: true,
    how: ['Hold a band (or towel) wide with straight arms in front of your hips.', 'Lift it slowly over your head and behind you, then back.'],
    safety: 'Widen your grip if your elbows bend or it pinches. Never force it.',
    kf: [{ arms: [20, 20, 20, 20] }, { arms: [180, 180, 180, 180] }, { arms: [330, 330, 330, 330] }] }),
  pullapart: M({ name: 'Band pull-aparts', kind: 'dynamic', muscles: ['back', 'shoulders'], dose: { reps: 15 }, equipment: 'band',
    how: ['Hold a band at shoulder height with straight arms.', 'Pull it apart until it touches your chest, squeezing your shoulder blades.'],
    safety: 'Keep your ribs down and do not shrug.',
    kf: [{ arms: [62, 62, 62, 62] }, { arms: [92, 92, 92, 92] }] }),
  catcow: M({ name: 'Cat–cow', kind: 'dynamic', muscles: ['back', 'core'], dose: { reps: 8 }, side: true,
    how: ['On hands and knees, hands under shoulders, knees under hips.', 'Breathe in as you drop your belly and lift your chest. Breathe out as you round your back.'],
    safety: 'Move slowly and stay in a pain-free range.',
    kf: [{ y: 0.66, lean: 96, arms: [0, 0, 0, 0], legs: [0, -90, 0, -90], head: 15 }, { y: 0.63, lean: 92, arms: [0, 0, 0, 0], legs: [0, -90, 0, -90], head: -25 }] }),
  // Lower-body mobility
  hipcircles: M({ name: 'Hip circles', kind: 'dynamic', muscles: ['hips', 'core'], dose: { secs: 40 },
    how: ['Hands on hips, feet shoulder-width apart.', 'Draw big slow circles with your hips. Switch direction halfway.'],
    kf: [{ lean: -7, x: 0.48, arms: [30, -40, 30, -40] }, { lean: 7, x: 0.52, arms: [30, -40, 30, -40] }] }),
  legswing: M({ name: 'Leg swings, front to back', kind: 'dynamic', muscles: ['hamstrings', 'hips', 'glutes'], dose: { reps: 10 }, perSide: true, side: true,
    how: ['Hold a wall or the rack for balance.', 'Swing one straight leg forward and back, a little higher each time.'],
    safety: 'Stay tall. The swing should feel loose, not forced.',
    kf: [{ legs: [-3, -3, 55, 50], arms: [90, 90, 0, 0] }, { legs: [-3, -3, -35, -35], arms: [90, 90, 0, 0] }] }),
  sideswing: M({ name: 'Leg swings, side to side', kind: 'dynamic', muscles: ['hips', 'glutes'], dose: { reps: 10 }, perSide: true,
    how: ['Face the wall or rack and hold it.', 'Swing one leg across your body and out to the side.'],
    kf: [{ legs: [2, 2, -22, -22], arms: [70, 120, 70, 120] }, { legs: [2, 2, 40, 40], arms: [70, 120, 70, 120] }] }),
  bwsquat: M({ name: 'Bodyweight squats', kind: 'dynamic', muscles: ['quads', 'glutes', 'hips'], dose: { reps: 10 }, side: true,
    how: ['Feet shoulder-width apart, toes slightly out.', 'Sit down and back as deep as is comfortable, chest up, then stand.'],
    safety: 'Knees track over your toes. Heels stay down.',
    kf: [{ arms: [0, 0, 0, 0] }, { y: 0.67, lean: 32, legs: [82, -18, 82, -18], arms: [88, 88, 88, 88] }] }),
  glutebridge: M({ name: 'Glute bridges', kind: 'dynamic', muscles: ['glutes', 'hamstrings', 'core'], dose: { reps: 12 }, side: true,
    how: ['Lie on your back, knees bent, feet flat.', 'Squeeze your glutes and lift your hips until your body is a straight line. Lower slowly.'],
    safety: 'Push through your heels and do not arch your lower back.',
    kf: [{ y: 0.8, lean: -90, legs: [132, 0, 132, 0], arms: [-90, -90, -90, -90] }, { y: 0.69, lean: -68, legs: [102, 0, 102, 0], arms: [-75, -75, -75, -75] }] }),
  lungereach: M({ name: 'Lunge with overhead reach', kind: 'dynamic', muscles: ['hips', 'quads', 'glutes', 'core'], dose: { reps: 5 }, perSide: true, level: 2, side: true,
    how: ['Step into a long lunge.', 'Reach both arms overhead and lean back slightly, then step back.'],
    safety: 'Keep your front knee over your ankle.',
    kf: [{}, { y: 0.66, legs: [82, -4, -48, -80], arms: [176, 176, 176, 176] }] }),
  // Static stretches
  doorchest: M({ name: 'Doorway chest stretch', kind: 'stretch', muscles: ['chest', 'shoulders'], dose: { secs: 30 }, perSide: true, side: true,
    how: ['Bend your elbow 90° and place your forearm on a doorframe or rack upright.', 'Step through gently until you feel a stretch across your chest.'],
    safety: 'Mild tension only. Back off if you feel tingling in your arm.',
    kf: [{ lean: 6, arms: [0, 0, -88, 180] }, { lean: 11, arms: [0, 0, -95, 178] }] }),
  crossbody: M({ name: 'Cross-body shoulder stretch', kind: 'stretch', muscles: ['shoulders', 'back'], dose: { secs: 30 }, perSide: true,
    how: ['Bring one straight arm across your chest.', 'Gently pull it closer with your other hand.'],
    safety: 'Keep the shoulder down and relaxed.',
    kf: [{ arms: [-35, -95, -85, -88] }, { arms: [-38, -98, -92, -92] }] }),
  overheadtri: M({ name: 'Overhead triceps stretch', kind: 'stretch', muscles: ['triceps', 'shoulders'], dose: { secs: 30 }, perSide: true,
    how: ['Raise one arm, bend the elbow and let your hand drop behind your head.', 'Gently press the elbow back with your other hand.'],
    kf: [{ arms: [150, -120, 172, 15] }, { arms: [152, -118, 176, 10] }] }),
  sidebend: M({ name: 'Standing side bend', kind: 'stretch', muscles: ['back', 'core'], dose: { secs: 25 }, perSide: true,
    how: ['Reach both arms overhead.', 'Lean to one side, reaching long through your fingertips.'],
    kf: [{ lean: -12, arms: [165, 170, 172, 178] }, { lean: -18, arms: [160, 165, 168, 176] }] }),
  childpose: M({ name: "Child's pose", kind: 'stretch', muscles: ['back', 'shoulders', 'hips'], dose: { secs: 45 }, side: true,
    how: ['Kneel and sit back on your heels.', 'Walk your hands forward and rest your chest toward the floor. Breathe slowly.'],
    kf: [{ y: 0.78, lean: 108, legs: [58, -92, 58, -92], arms: [84, 84, 84, 84] }, { y: 0.79, lean: 112, legs: [58, -92, 58, -92], arms: [86, 86, 86, 86] }] }),
  cobra: M({ name: 'Cobra', kind: 'stretch', muscles: ['core', 'back'], dose: { secs: 25 }, side: true,
    how: ['Lie face down, hands under your shoulders.', 'Press up gently, lifting your chest while your hips stay down.'],
    safety: 'Only go as high as is comfortable for your lower back.',
    kf: [{ y: 0.84, lean: 82, legs: [-90, -90, -90, -90], arms: [8, 0, 8, 0] }, { y: 0.84, lean: 62, legs: [-90, -90, -90, -90], arms: [0, 0, 0, 0] }] }),
  quadstretch: M({ name: 'Standing quad stretch', kind: 'stretch', muscles: ['quads', 'hips'], dose: { secs: 30 }, perSide: true, side: true,
    how: ['Stand tall and hold a wall if you need to.', 'Pull one heel toward your glute, knees together.'],
    safety: 'Do not yank the foot. Keep your hips square.',
    kf: [{ legs: [-2, -2, -8, -168], arms: [85, 85, -30, -150] }, { legs: [-2, -2, -12, -170], arms: [85, 85, -34, -152] }] }),
  hamstring: M({ name: 'Standing hamstring stretch', kind: 'stretch', muscles: ['hamstrings', 'calves'], dose: { secs: 30 }, perSide: true, side: true,
    how: ['Put one heel on a low step or bench with the leg straight.', 'Hinge forward from your hips with a flat back until you feel the stretch.'],
    kf: [{ lean: 30, legs: [-2, -2, 62, 70], arms: [55, 55, 55, 55] }, { lean: 42, legs: [-2, -2, 62, 70], arms: [62, 62, 62, 62] }] }),
  hipflexor: M({ name: 'Kneeling hip flexor stretch', kind: 'stretch', muscles: ['hips', 'quads'], dose: { secs: 30 }, perSide: true, side: true,
    how: ['Kneel on one knee, other foot in front.', 'Tuck your pelvis and shift forward until you feel it at the front of the back hip.'],
    safety: 'Pad the knee. Keep your torso upright.',
    kf: [{ y: 0.69, legs: [86, 0, -28, -90], arms: [30, -40, 30, -40] }, { y: 0.7, x: 0.53, legs: [80, -5, -36, -90], arms: [30, -40, 30, -40] }] }),
  figure4: M({ name: 'Figure-4 glute stretch', kind: 'stretch', muscles: ['glutes', 'hips'], dose: { secs: 30 }, perSide: true, side: true,
    how: ['Lie on your back and cross one ankle over the opposite knee.', 'Pull the bottom thigh toward you until you feel it in the glute.'],
    kf: [{ y: 0.8, lean: -90, legs: [140, 10, 120, 60], arms: [150, 120, 150, 120] }, { y: 0.8, lean: -90, legs: [150, 20, 128, 66], arms: [155, 125, 155, 125] }] }),
  calf: M({ name: 'Calf stretch at the wall', kind: 'stretch', muscles: ['calves'], dose: { secs: 30 }, perSide: true, side: true,
    how: ['Hands on a wall, one foot back with the heel down.', 'Lean in until you feel the stretch in the back calf.'],
    kf: [{ lean: 18, legs: [22, 18, -24, -24], arms: [72, 72, 72, 72] }, { lean: 22, x: 0.52, legs: [26, 20, -28, -28], arms: [74, 74, 74, 74] }] }),
  bicepwall: M({ name: 'Biceps wall stretch', kind: 'stretch', muscles: ['biceps', 'chest'], dose: { secs: 30 }, perSide: true, side: true,
    how: ['Put your palm on a wall behind you at shoulder height, arm straight.', 'Turn your body away slowly until you feel the front of the arm.'],
    kf: [{ lean: 4, arms: [0, 0, -92, -92] }, { lean: 7, arms: [0, 0, -98, -98] }] }),
  butterfly: M({ name: 'Butterfly stretch', kind: 'stretch', muscles: ['hips'], dose: { secs: 40 },
    how: ['Sit tall with the soles of your feet together.', 'Let your knees drop and gently press them toward the floor.'],
    kf: [{ y: 0.74, legs: [76, -62, 76, -62], arms: [14, 6, 14, 6] }, { y: 0.74, legs: [82, -58, 82, -58], arms: [16, 8, 16, 8] }] }),
  neck: M({ name: 'Neck side stretch', kind: 'stretch', muscles: ['neck', 'shoulders'], dose: { secs: 25 }, perSide: true,
    how: ['Sit or stand tall.', 'Tilt one ear toward your shoulder and rest your hand lightly on your head.'],
    safety: 'No pulling. Let the weight of your hand do the work.',
    kf: [{ head: -18, arms: [150, -130, 4, 0] }, { head: -24, arms: [152, -128, 4, 0] }] }),
  spinaltwist: M({ name: 'Lying spinal twist', kind: 'stretch', muscles: ['back', 'glutes', 'core'], dose: { secs: 30 }, perSide: true, side: true,
    how: ['Lie on your back and pull one knee across your body.', 'Reach the opposite arm out and look toward it.'],
    kf: [{ y: 0.8, lean: -90, legs: [118, 40, -90, -90], arms: [180, 180, -90, -90] }, { y: 0.8, lean: -90, legs: [124, 50, -90, -90], arms: [180, 180, -90, -90] }] }),
  // Breathing
  box: M({ name: 'Box breathing', kind: 'breath', muscles: ['full'], dose: { secs: 64 }, breath: [4, 4, 4, 4],
    how: ['Breathe in through your nose for 4.', 'Hold for 4, breathe out for 4, hold for 4. Repeat.'], kf: [{}] }),
  calmbreath: M({ name: 'Slow breathing to recover', kind: 'breath', muscles: ['full'], dose: { secs: 60 }, breath: [4, 0, 6, 0],
    how: ['Breathe in for 4.', 'Breathe out slowly for 6. A longer out-breath helps your heart rate settle.'], kf: [{}] }),
};
export const KIND_LABEL = { cardio: 'Light cardio', dynamic: 'Mobility', stretch: 'Stretch', breath: 'Breathing' };

/** Seconds a move takes at a dose. Reps are ~3 s each. */
export function moveSeconds(id, dose = MOVES[id].dose) {
  const m = MOVES[id], base = dose.secs ?? (dose.reps || 0) * 3;
  return base * (m.perSide ? 2 : 1);
}
export const routineSeconds = (items) => items.reduce((a, it) => a + moveSeconds(it.id, it.dose) + 8, 0); // + transitions

function scaleDose(id, f) {
  const d = MOVES[id].dose;
  return d.secs ? { secs: Math.max(15, Math.round(d.secs * f / 5) * 5) } : { reps: Math.max(4, Math.round(d.reps * f)) };
}

/** Muscles worked by a list of strength exercises. */
export function musclesFor(exKeys) { return [...new Set(exKeys.flatMap((k) => EXERCISE_MUSCLES[k] || []))]; }

/**
 * Warm-up for today's workout. minutes: target length; level: 1 easy … 3 harder; hasBand: include band moves.
 * Upper-body days get shoulder/back prep, lower-body days hip/leg prep, always starting with light cardio.
 */
export function recommendWarmup({ muscles = [], minutes = 6, level = 2, hasBand = true }) {
  const up = muscles.some((m) => UPPER.includes(m)), low = muscles.some((m) => LOWER.includes(m)) || muscles.includes('core');
  const pool = level >= 2 && minutes >= 8 ? ['march', 'jacks'] : [level >= 3 ? 'jacks' : 'march'];
  if (up || !low) pool.push('armcircles', ...(hasBand ? ['passthrough', 'pullapart'] : []), 'catcow');
  if (low || !up) pool.push('hipcircles', 'bwsquat', 'legswing', 'glutebridge', 'sideswing', ...(level >= 2 ? ['lungereach'] : []));
  const f = level === 1 ? 0.8 : level === 3 ? 1.25 : 1;
  return fill(pool, minutes, f);
}

/** Cool-down for the muscles just trained, ending with slow breathing. */
export function recommendStretch({ muscles = [], minutes = 6, level = 2 }) {
  const want = new Set(muscles.length ? muscles : ['full']);
  const stretches = Object.entries(MOVES).filter(([, m]) => m.kind === 'stretch');
  const ranked = stretches.map(([id, m]) => [id, m.muscles.filter((x) => want.has(x) || want.has('full')).length]).filter(([, s]) => s > 0).sort((a, b) => b[1] - a[1]);
  const pool = ranked.map(([id]) => id);
  for (const id of ['childpose', 'hamstring', 'doorchest', 'quadstretch']) if (!pool.includes(id)) pool.push(id);
  const f = level === 1 ? 0.8 : level === 3 ? 1.3 : 1;
  const items = fill(pool, Math.max(2, minutes - 1), f);
  items.push({ id: 'calmbreath', dose: MOVES.calmbreath.dose });
  return items;
}

function fill(pool, minutes, f) {
  const out = [], budget = minutes * 60;
  for (const id of pool) {
    const dose = scaleDose(id, f), item = { id, dose };
    if (out.length >= 2 && routineSeconds([...out, item]) > budget) continue;
    out.push(item);
    if (routineSeconds(out) >= budget) break;
  }
  return out;
}

/**
 * Exercise-specific warm-up sets for a loaded lift: ~40/60/80 % of the first working weight.
 * Skipped when the working weight is light (nothing to ramp up to).
 */
export function rampSets(working, { bar = 0, step = 2.5, load = 'plates' } = {}) {
  if (load !== 'plates' || working < bar + step * 4) return [];
  // Round the plates (not the total) so the warm-up weights are loadable on the bar.
  const sets = [[0.4, 8], [0.6, 5], [0.8, 3]].map(([p, reps]) => ({ weight: Math.round((bar + Math.max(0, Math.round((working * p - bar) / step) * step)) * 10) / 10, reps }));
  return sets.filter((s, i) => s.weight < working && (i === 0 || s.weight > sets[i - 1].weight));
}

// ---------- Stick-figure poses ----------
const DEF = { x: 0.5, y: 0.55, lean: 0, head: 0, arms: [0, 0, 0, 0], legs: [0, 0, 0, 0] };
/**
 * Forward kinematics for the demo figure. Angles are world angles in degrees: 0 = straight down, 90 = out to the
 * side (front view) or forwards (side view), 180 = straight up. arms = [L upper, L fore, R upper, R fore], legs likewise.
 * Returns MediaPipe-indexed points { 0: nose, 11/12 shoulders, 13/14 elbows, 15/16 wrists, 23/24 hips, 25/26 knees, 27/28 ankles, 31/32 toes }.
 */
export function figurePoints(params, sideView) {
  const p = { ...DEF, ...params }, rad = Math.PI / 180;
  const dir = (a, mirror) => [(mirror ? -1 : 1) * Math.sin(a * rad), Math.cos(a * rad)];
  const add = (o, d, l) => [o[0] + d[0] * l, o[1] + d[1] * l];
  const hip = [p.x, p.y], up = [Math.sin(p.lean * rad), -Math.cos(p.lean * rad)], perp = [Math.cos(p.lean * rad), Math.sin(p.lean * rad)];
  const sc = add(hip, up, 0.22), sw = sideView ? 0.012 : 0.07, hw = sideView ? 0.008 : 0.045;
  const pts = {};
  pts[11] = add(sc, perp, -sw); pts[12] = add(sc, perp, sw);
  pts[23] = add(hip, perp, -hw); pts[24] = add(hip, perp, hw);
  const headUp = [Math.sin((p.lean + p.head) * rad), -Math.cos((p.lean + p.head) * rad)];
  pts[0] = add(sc, headUp, 0.085);
  const limbs = [[11, 13, 15, p.arms[0], p.arms[1], 0.13, 0.12, true], [12, 14, 16, p.arms[2], p.arms[3], 0.13, 0.12, false],
    [23, 25, 27, p.legs[0], p.legs[1], 0.18, 0.17, true], [24, 26, 28, p.legs[2], p.legs[3], 0.18, 0.17, false]];
  for (const [a, b, c, u, l, lu, ll, left] of limbs) {
    const mirror = left && !sideView;
    pts[b] = add(pts[a], dir(u, mirror), lu);
    pts[c] = add(pts[b], dir(l, mirror), ll);
  }
  pts[31] = add(pts[27], sideView ? [1, 0] : [-0.4, 0.3], 0.045);
  pts[32] = add(pts[28], sideView ? [1, 0] : [0.4, 0.3], 0.045);
  return pts;
}
/** Smoothly loops through a move's keyframes. t in seconds; one keyframe step per `period` seconds. */
export function animatedPose(id, t, period = 1.6) {
  const kf = MOVES[id].kf.map((k) => ({ ...DEF, ...k }));
  if (kf.length === 1) return kf[0];
  const n = kf.length, pos = (t / period) % n, i = Math.floor(pos), a = kf[i], b = kf[(i + 1) % n];
  const e = (1 - Math.cos((pos - i) * Math.PI)) / 2;
  const mix = (x, y) => x + (y - x) * e;
  return { x: mix(a.x, b.x), y: mix(a.y, b.y), lean: mix(a.lean, b.lean), head: mix(a.head, b.head), arms: a.arms.map((v, j) => mix(v, b.arms[j])), legs: a.legs.map((v, j) => mix(v, b.legs[j])) };
}
