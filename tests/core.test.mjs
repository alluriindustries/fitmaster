// Run: node --test tests/core.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../core.js';

function feed(c, a, b, secs, clock, out) {
  const n = Math.round(secs * 30);
  for (let i = 0; i <= n; i++) {
    const r = c.update(a + (b - a) * i / n, clock.t); clock.t += 1 / 30;
    if (r) out.push(r);
  }
}

test('squat counts full reps and rejects a half rep', () => {
  const c = new C.RepCounter(C.EXERCISES.squat.motion), clk = { t: 0 }, out = [];
  feed(c, 175, 175, 0.5, clk, out);
  for (let i = 0; i < 3; i++) { feed(c, 175, 85, 1.2, clk, out); feed(c, 85, 175, 0.8, clk, out); }
  feed(c, 175, 125, 0.8, clk, out); feed(c, 125, 175, 0.6, clk, out);
  assert.equal(c.full, 3);
  assert.equal(c.partial, 1);
  assert.ok(out[0].ecc > out[0].conc, 'lowering (1.2 s) slower than lifting (0.8 s)');
});

test('shoulder press counts in the increasing direction, concentric first', () => {
  const c = new C.RepCounter(C.EXERCISES.press.motion), clk = { t: 0 }, out = [];
  feed(c, 85, 85, 0.3, clk, out); feed(c, 85, 170, 1.0, clk, out); feed(c, 170, 85, 1.5, clk, out);
  assert.equal(c.full, 1);
  assert.ok(out[0].conc < out[0].ecc);
});

test('jitter at the top never counts', () => {
  const c = new C.RepCounter(C.EXERCISES.squat.motion);
  for (let i = 0; i < 300; i++) c.update(168 + (i % 2 ? -4 : 4), i / 30);
  assert.equal(c.full + c.partial, 0);
});

test('geometry', () => {
  assert.ok(Math.abs(C.angle({ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }) - 90) < 1e-6);
  assert.ok(Math.abs(C.fromVertical({ x: 0.5, y: 1 }, { x: 0.5, y: 0 })) < 1e-6);
});

test('progression pushes when clean and fast', () => {
  const reps = Array.from({ length: 8 }, (_, i) => ({ index: i + 1, full: true, conc: 0.8, ecc: 1.2, rom: 75, issues: [], quality: 0.95 }));
  const set = { ex: 'squat', weight: 100, unit: 'kg', target: 8, reps };
  const sum = C.summarize(set);
  const rec = C.recommend(set, sum);
  assert.equal(rec.action, 'up');
  assert.equal(rec.weight, 105);
  assert.ok(Math.abs(C.epley(100, 8) - 126.667) < 0.01);
  const prs = C.newRecords(set, sum, { heaviest: 100, mostReps: 10 });
  assert.deepEqual(prs.map((p) => p.type).sort(), ['clean', 'e1rm', 'volume']);
});

test('safety flags a grinding rep as near failure', () => {
  const m = new C.SafetyMonitor('squat'); let alerts = [];
  [0.7, 0.75, 0.8, 1.0, 1.6].forEach((conc, i) => { alerts = alerts.concat(m.afterRep({ index: i + 1, full: true, conc, ecc: 1, rom: 80, issues: [] })); });
  assert.ok(alerts.some((a) => a.kind === 'nearFailure'));
});

test('push-up hip sag is detected from a side view', () => {
  const pts = Array.from({ length: 33 }, () => ({ x: 0, y: 0, v: 0 }));
  const set = (i, x, y) => { pts[i] = { x, y, v: 0.95 }; };
  set(11, 0.2, 0.5); set(13, 0.2, 0.58); set(15, 0.2, 0.66); set(23, 0.5, 0.6); set(25, 0.65, 0.56); set(27, 0.8, 0.52); set(0, 0.12, 0.5);
  const a = new C.FormAnalyzer('pushup');
  let active = [];
  for (let i = 0; i < 10; i++) active = a.analyse({ t: i / 30, pts }, 'first', 0.5);
  assert.ok(active.includes('hipsSagging'));
});

test('coach counts down and pushes past target when fast', () => {
  const rep = { full: true, issues: [], quality: 1 };
  assert.equal(C.coachAfterRep(rep, 5, 8, 1, 'hype')[1].text, 'Three more');
  assert.match(C.coachAfterRep(rep, 8, 8, 1.1, 'hype')[1].text, /one more/);
  assert.match(C.coachAfterRep(rep, 8, 8, 1.6, 'hype')[1].text, /Rack it/);
});

// ---------- SX2 exercise library ----------
const blank = () => Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, v: 0 }));
const put = (pts, i, x, y, v = 0.95) => { pts[i] = { x, y, v }; };
const polar = (o, len, deg) => ({ x: o.x + len * Math.cos(deg * Math.PI / 180), y: o.y + len * Math.sin(deg * Math.PI / 180) });

test('every exercise is fully defined', () => {
  for (const [k, e] of Object.entries(C.EXERCISES)) {
    assert.ok(e.name && C.GROUPS[e.group] && e.motion && typeof e.angle === 'function' && e.tip && e.stuckMsg, k);
    for (const [name] of e.checks) assert.ok(name, k);
    if (e.miss) assert.ok(C.ISSUES[e.miss], `${k} miss issue`);
  }
  assert.ok(Object.keys(C.EXERCISES).length >= 20);
});

/** Front-view standing pose with both arms raised to `deg` from the body (lateral raise). */
function raisePose(deg) {
  const pts = blank();
  for (const [sh, el, hip, dir] of [[11, 13, 23, -1], [12, 14, 24, 1]]) {
    const s = { x: 0.5 + dir * 0.1, y: 0.35 }; put(pts, sh, s.x, s.y); put(pts, hip, 0.5 + dir * 0.08, 0.6);
    const e = polar(s, 0.15, dir > 0 ? 90 - deg : 90 + deg); put(pts, el, e.x, e.y);
  }
  return { pts };
}
test('lateral raise counts from shoulder abduction', () => {
  assert.ok(Math.abs(C.shoulderAbduction(raisePose(80), 'left') - 80) < 6); // hips sit slightly inside the shoulders
  const c = new C.RepCounter(C.EXERCISES.lateralRaise.motion);
  let t = 0; const run = (a, b) => { for (let i = 0; i <= 30; i++) { c.update(C.EXERCISES.lateralRaise.angle(raisePose(a + (b - a) * i / 30)), t); t += 1 / 30; } };
  run(15, 15); run(15, 88); run(88, 15); run(15, 60); run(60, 15);
  assert.equal(c.full, 1); assert.equal(c.partial, 1);
});

test('cable fly counts from hand spread', () => {
  const pose = (spread) => { const pts = blank(); put(pts, 11, 0.4, 0.3); put(pts, 12, 0.6, 0.3); put(pts, 15, 0.5 - spread * 0.1, 0.35); put(pts, 16, 0.5 + spread * 0.1, 0.35); return { pts }; };
  const c = new C.RepCounter(C.EXERCISES.cableFly.motion); let t = 0;
  const run = (a, b) => { for (let i = 0; i <= 30; i++) { c.update(C.EXERCISES.cableFly.angle(pose(a + (b - a) * i / 30)), t); t += 1 / 30; } };
  run(2.6, 2.6); run(2.6, 0.4); run(0.4, 2.6);
  assert.equal(c.full, 1);
});

/** Side view lying on a bench: shoulder→hip horizontal, arm pressing up with elbow angle `el`. */
function benchPose(el, hipLift = 0) {
  const pts = blank();
  const sh = { x: 0.35, y: 0.6 }, hip = { x: 0.6, y: 0.6 - hipLift }, knee = { x: 0.78, y: 0.55 }, ank = { x: 0.82, y: 0.75 };
  const elb = polar(sh, 0.12, 180 + 80); const wr = polar(elb, 0.12, 180 + 80 + (180 - el) * -1 + 180 - 180);
  for (const [l, r, p] of [[11, 12, sh], [23, 24, hip], [25, 26, knee], [27, 28, ank], [13, 14, elb]]) { put(pts, l, p.x, p.y); put(pts, r, p.x, p.y, 0.6); }
  // place the wrist so the elbow angle is exactly `el`
  const a = Math.atan2(sh.y - elb.y, sh.x - elb.x) + (el * Math.PI / 180);
  put(pts, 15, elb.x + 0.12 * Math.cos(a), elb.y + 0.12 * Math.sin(a)); put(pts, 16, elb.x + 0.12 * Math.cos(a), elb.y + 0.12 * Math.sin(a), 0.6);
  return { pts };
}
test('Smith bench counts reps and flags hips lifting off the bench', () => {
  assert.ok(Math.abs(C.elbowAngle(benchPose(120), 'left') - 120) < 1);
  const ex = C.EXERCISES.smithBench, c = new C.RepCounter(ex.motion); let t = 0;
  const run = (a, b) => { for (let i = 0; i <= 30; i++) { c.update(ex.angle(benchPose(a + (b - a) * i / 30)), t); t += 1 / 30; } };
  run(170, 170); for (let r = 0; r < 3; r++) { run(170, 80); run(80, 170); }
  assert.equal(c.full, 3);
  const fa = new C.FormAnalyzer('smithBench'); let active = [];
  for (let i = 0; i < 8; i++) active = fa.analyse({ t: i, pts: benchPose(110, 0.08).pts }, 'first', 0.5);
  assert.ok(active.includes('buttLift'));
  const ok = new C.FormAnalyzer('smithBench'); for (let i = 0; i < 8; i++) active = ok.analyse({ t: i, pts: benchPose(110).pts }, 'first', 0.5);
  assert.ok(!active.includes('buttLift'));
});

test('pull-up with added weight: no one-rep-max record, heaviest still tracked', () => {
  const reps = Array.from({ length: 5 }, (_, i) => ({ index: i + 1, full: true, conc: 1, ecc: 1, rom: 70, issues: [], quality: 0.9 }));
  const set = { ex: 'pullup', weight: 10, unit: 'kg', target: 5, reps }, sum = C.summarize(set);
  const types = C.newRecords(set, sum, {}, 'added').map((p) => p.type);
  assert.ok(types.includes('heaviest') && !types.includes('e1rm'));
  assert.equal(C.recommend(set, sum).weight, 12.5);
});

test('safety uses the Smith bail-out advice', () => {
  const m = new C.SafetyMonitor('smithSquat');
  const warn = m.preSet(100, 105, 3);
  assert.match(warn[0].message, /safety stops/);
});
