import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../workoutlog.js';
import { parseWeight, wordsToNumbers, rankVoices } from '../coach.js';
import * as R from '../routines.js';

const set = (o) => ({ ex: 'benchPress', unit: 'kg', type: 'working', date: '2026-11-20T18:00:00Z', sessionId: 's1', sum: { full: o.reps, q: 0.9 }, ...o });

test('previous session is retrieved set by set, with set types and date', () => {
  const sets = [
    set({ setNo: 1, type: 'warmup', weight: 40, reps: 8 }), set({ setNo: 2, weight: 60, reps: 10, rpe: 'easy' }),
    set({ setNo: 3, weight: 62.5, reps: 8, rpe: 'good' }), set({ setNo: 4, weight: 65, reps: 6, rpe: 'hard' }),
    set({ setNo: 1, weight: 55, reps: 10, sessionId: 's0', date: '2026-11-13T18:00:00Z' }),
  ];
  const prev = L.previousSession(sets, 'benchPress', 'now');
  assert.equal(prev.sessionId, 's1');
  const plan = L.planSets(prev, { unit: 'kg', lower: false, load: 'plates', warmups: [{ weight: 40, reps: 8 }] });
  assert.deepEqual(plan.map((p) => [p.type, p.prev?.weight, p.prev?.reps, p.weight, p.reps, p.action]), [
    ['warmup', 40, 8, 40, 8, 'warmup'], ['working', 60, 10, 60, 11, 'rep'], ['working', 62.5, 8, 62.5, 8, 'match'], ['working', 65, 6, 65, 6, 'match'],
  ]);
  const line = L.reminderLine(plan[1], 'kg', 'Bench press', false);
  assert.match(line, /Last time, you did 60 kilograms for 10 reps\. Aim for 11 today\./);
});

test('progression is conservative and unit-aware', () => {
  const up = L.progress({ weight: 100, reps: 12, rpe: 'easy' }, { inc: 5 });
  assert.equal(up.action, 'weight'); assert.equal(up.weight, 105); assert.equal(up.reps, 9);
  const tiny = L.progress({ weight: 20, reps: 12, rpe: 'easy' }, { inc: 2.5 });
  assert.ok(tiny.weight - 20 <= 2.5);
  const max = L.progress({ weight: 100, reps: 5, rpe: 'max' }, { inc: 5 });
  assert.equal(max.action, 'reduce'); assert.equal(max.weight, 95);
  const tired = L.progress({ weight: 100, reps: 8, rpe: 'easy' }, { inc: 5, recentHard: true });
  assert.equal(tired.action, 'match');
  const lb = L.planSets({ date: 'x', sets: [set({ weight: 100, reps: 8, unit: 'kg' })] }, { unit: 'lb', lower: false });
  assert.equal(lb[0].prev.weight, 220.5);
});

test('no history is handled gracefully', () => {
  const plan = L.planSets(null, { unit: 'kg', weight: 40, targetReps: 8, sets: 3 });
  assert.equal(plan.length, 3); assert.equal(plan[0].prev, null);
  assert.match(L.reminderLine(plan[0], 'kg', 'Smith squat', true), /No history/);
});

test('set comparison and decline detection', () => {
  assert.equal(L.compareSet({ weight: 60, reps: 11 }, { weight: 60, reps: 10 }).k, 'up');
  assert.match(L.compareSet({ weight: 60, reps: 11 }, { weight: 60, reps: 10 }).text, /One more rep/);
  assert.ok(L.isDeclining([{ e1rm: 100 }, { e1rm: 97 }, { e1rm: 93 }]));
  assert.ok(!L.isDeclining([{ e1rm: 100 }, { e1rm: 102 }, { e1rm: 99 }]));
});

test('spoken weights', () => {
  assert.equal(wordsToNumbers('twenty two point five kilos'), '22.5 kilos');
  assert.deepEqual(parseWeight('forty kilos'), { value: 40, unit: 'kg', total: false, bodyweight: false, reps: null });
  assert.equal(parseWeight('one hundred and thirty five pounds').value, 135);
  assert.equal(parseWeight('135 lbs').unit, 'lb');
  assert.equal(parseWeight('just bodyweight').bodyweight, true);
  const r = parseWeight('eighty for eight reps');
  assert.equal(r.value, 80); assert.equal(r.reps, 8);
  assert.equal(parseWeight('total sixty three point nine').total, true);
  assert.equal(parseWeight('hello'), null);
});

test('best voices rank first', () => {
  const v = rankVoices([{ name: 'Fred', lang: 'en-US' }, { name: 'Samantha', lang: 'en-US' }, { name: 'Ava (Premium)', lang: 'en-US' }, { name: 'Thomas', lang: 'fr-FR' }]);
  assert.equal(v[0].name, 'Ava (Premium)'); assert.equal(v.at(-1).name, 'Fred'); assert.equal(v.length, 3);
});

test('warm-up and stretch routines fit the day', () => {
  const upper = R.recommendWarmup({ muscles: R.musclesFor(['benchPress', 'cableFly']), minutes: 6 });
  assert.ok(upper.some((i) => i.id === 'armcircles') && !upper.some((i) => i.id === 'bwsquat'));
  assert.ok(['march', 'jacks'].includes(upper[0].id));
  const lower = R.recommendWarmup({ muscles: R.musclesFor(['squat']), minutes: 6 });
  assert.ok(lower.some((i) => i.id === 'bwsquat'));
  const secs = R.routineSeconds(lower);
  assert.ok(secs > 240 && secs < 480, `secs ${secs}`);
  const st = R.recommendStretch({ muscles: R.musclesFor(['benchPress']), minutes: 6 });
  assert.equal(st.at(-1).id, 'calmbreath');
  assert.ok(st.some((i) => i.id === 'doorchest'));
  assert.deepEqual(R.rampSets(100, { bar: 20, step: 2.5 }).map((s) => s.weight), [40, 60, 80]);
  assert.deepEqual(R.rampSets(25, { bar: 20, step: 2.5 }), []);
  for (const id of Object.keys(R.MOVES)) { const p = R.figurePoints(R.animatedPose(id, 1.3), R.MOVES[id].side); assert.ok(p[27] && isFinite(p[27][0]), id); }
});
