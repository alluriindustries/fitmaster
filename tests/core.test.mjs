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
