// Set-by-set workout history, targets and progressive overload. Pure JavaScript, tested in tests/workoutlog.test.mjs.
// A logged set: { id, ex, sessionId, setNo, type: 'warmup'|'working'|'drop', weight, unit, target, reps: [...rep objects],
//   sum: { full, q, e1rm, vloss }, rpe: 'easy'|'good'|'hard'|'max'|null, date ISO }
import { toUnit, epley, fmt, increment, EXERCISES } from './core.js';

export const SET_TYPES = { warmup: 'Warm-up', working: 'Working', drop: 'Drop set' };
export const RPE = { easy: ['Easy', 'Could do 4+ more'], good: ['Good', '2–3 left'], hard: ['Hard', '1 left'], max: ['Max', 'Nothing left'] };

/** Older sets (before sessions existed) are grouped by calendar day. */
export const sessionOf = (s) => s.sessionId || `day:${s.date.slice(0, 10)}`;
const repsOf = (s) => s.sum?.full ?? s.reps?.filter?.((r) => r.full).length ?? 0;

/** Sets of one exercise grouped by session, newest first: [{ sessionId, date, sets: [...] }]. */
export function exerciseSessions(allSets, ex) {
  const by = new Map();
  for (const s of allSets) {
    if (s.ex !== ex) continue;
    const k = sessionOf(s);
    if (!by.has(k)) by.set(k, { sessionId: k, date: s.date, sets: [] });
    by.get(k).sets.push(s);
  }
  const out = [...by.values()];
  for (const g of out) {
    g.sets.sort((a, b) => a.date.localeCompare(b.date));
    let n = 0; g.sets.forEach((s) => { s._no = s.setNo ?? ++n; if (s.setNo) n = s.setNo; });
    g.date = g.sets[0].date;
  }
  return out.sort((a, b) => b.date.localeCompare(a.date));
}

/** Most recent completed session for an exercise, excluding the one in progress. */
export function previousSession(allSets, ex, currentSessionId) {
  return exerciseSessions(allSets, ex).find((g) => g.sessionId !== currentSessionId && g.sets.some((s) => repsOf(s) > 0)) || null;
}

/** Index sets of a session by type so set N of type T lines up with set N of the same type last time. */
function byType(sets) {
  const out = { warmup: [], working: [], drop: [] };
  for (const s of sets) (out[s.type || 'working'] ?? out.working).push(s);
  return out;
}

/**
 * Plan today's sets for an exercise from last session, set by set.
 * opts: { unit, weight (current entry), targetReps, sets (count), lower, load, recentHard, declining, warmups: [{weight, reps}] }
 * Returns [{ no, type, prev: {weight, reps, rpe, date} | null, weight, reps, action, note }]
 */
export function planSets(prev, opts) {
  const unit = opts.unit, load = opts.load || 'plates';
  const inc = increment(unit, opts.lower, load);
  const prevT = prev ? byType(prev.sets) : { warmup: [], working: [], drop: [] };
  const workingCount = Math.max(1, opts.sets ?? (prevT.working.length || 3));
  const plan = [];
  (opts.warmups || []).forEach((w, i) => {
    const p = prevT.warmup[i];
    plan.push({ type: 'warmup', prev: p ? prevOf(p, unit, prev.date) : null, weight: w.weight, reps: w.reps, action: 'warmup', note: 'Warm-up set' });
  });
  for (let i = 0; i < workingCount; i++) {
    const p = prevT.working[i] || prevT.working[prevT.working.length - 1];
    if (!p) { plan.push({ type: 'working', prev: null, weight: opts.weight, reps: opts.targetReps, action: 'new', note: 'No history yet. Start with a weight you can do for clean reps.' }); continue; }
    const pv = prevOf(p, unit, prev.date);
    plan.push({ type: 'working', prev: pv, ...progress(pv, { inc, recentHard: opts.recentHard, declining: opts.declining, quality: p.sum?.q ?? 1, load }) });
  }
  for (const p of prevT.drop) { const pv = prevOf(p, unit, prev.date); plan.push({ type: 'drop', prev: pv, weight: pv.weight, reps: pv.reps, action: 'match', note: 'Drop set: same as last time.' }); }
  return plan.map((s, i) => ({ no: i + 1, ...s }));
}
function prevOf(s, unit, date) {
  return { weight: Math.round(toUnit(s.weight, s.unit, unit) * 10) / 10, reps: repsOf(s), rpe: s.rpe || null, date, quality: s.sum?.q ?? null };
}
/**
 * One set's next target. Conservative double progression: add a rep when it was easy, add weight only after a
 * rep ceiling is reached, never more than one increment (and never more than 5 %) at a time; hold or back off
 * when it was a grind, form broke down, or recent sessions are declining / still recovering.
 */
export function progress(pv, { inc, recentHard = false, declining = false, quality = 1, load = 'plates' }) {
  const { weight, reps, rpe } = pv;
  if (rpe === 'max' || quality < 0.6) {
    const w = load === 'added' && weight <= inc ? weight : Math.max(0, roundTo(weight * 0.95, inc / 2));
    return { weight: w, reps, action: 'reduce', note: quality < 0.6 ? 'Form broke down last time. Take a little off and own every rep.' : 'That was all-out last time. Slightly lighter today to recover quality.' };
  }
  if (declining || recentHard) return { weight, reps, action: 'match', note: declining ? 'Performance dipped recently. Match last time before pushing.' : 'Trained hard recently. Match last time.' };
  if (rpe === 'easy') {
    if (reps >= 12) {
      const jump = Math.min(inc, Math.max(inc / 2, weight * 0.05)), w = roundTo(weight + jump, inc / 2) || weight + inc;
      return { weight: w, reps: Math.max(6, reps - 3), action: 'weight', note: `Last time felt easy at ${reps} reps. Add ${fmt(w - weight)} and drop to ${Math.max(6, reps - 3)} reps.` };
    }
    return { weight, reps: reps + 1, action: 'rep', note: 'Felt easy last time. Go for one more rep.' };
  }
  if (rpe === 'hard') return { weight, reps, action: 'match', note: 'Match last time. Add a rep only if it moves well.' };
  return { weight, reps, action: 'match', note: 'Match last time, or add a rep if you feel strong.' };
}
const roundTo = (v, step) => Math.round(v / step) * step;

/** How this set compares to the same set last time. */
export function compareSet(cur, prev) {
  if (!prev) return null;
  const e1 = epley(cur.weight, cur.reps), e0 = epley(prev.weight, prev.reps);
  if (cur.weight === prev.weight) {
    if (cur.reps > prev.reps) return { k: 'up', text: cur.reps - prev.reps === 1 ? "One more rep than last time. That's good progress." : `${cur.reps - prev.reps} more reps than last time. Strong.` };
    if (cur.reps === prev.reps) return { k: 'same', text: 'Matched last time.' };
    return { k: 'down', text: `${prev.reps - cur.reps} fewer rep${prev.reps - cur.reps > 1 ? 's' : ''} than last time. That's fine on a tougher day.` };
  }
  if (cur.weight > prev.weight && cur.reps >= prev.reps) return { k: 'up', text: 'More weight for the same reps. Progress.' };
  if (e0 > 0 && e1 > e0 * 1.01) return { k: 'up', text: 'Higher estimated strength than last time.' };
  if (e0 > 0 && e1 < e0 * 0.95) return { k: 'down', text: 'A bit below last time.' };
  return { k: 'same', text: 'About the same as last time.' };
}

/** Best estimated 1RM per session (oldest first) for trend charts and decline detection. */
export function strengthTrend(allSets, ex, unit) {
  return exerciseSessions(allSets, ex).reverse().map((g) => {
    const best = Math.max(0, ...g.sets.filter((s) => (s.type || 'working') === 'working').map((s) => epley(toUnit(s.weight, s.unit, unit), repsOf(s))));
    return { date: g.date, e1rm: Math.round(best * 10) / 10, volume: g.sets.reduce((a, s) => a + toUnit(s.weight, s.unit, unit) * repsOf(s), 0) };
  }).filter((x) => x.e1rm > 0);
}
export function isDeclining(trend) {
  if (trend.length < 3) return false;
  const [a, b, c] = trend.slice(-3).map((x) => x.e1rm);
  return c < b && b < a && c < a * 0.95;
}
/** A hard or max-effort session for the same muscles in the last 48 h. */
export function recentlyHard(allSets, muscles, musclesOf, now = Date.now()) {
  return allSets.some((s) => now - Date.parse(s.date) < 48 * 3600e3 && now - Date.parse(s.date) > 3 * 3600e3 && ['hard', 'max'].includes(s.rpe) && (musclesOf(s.ex) || []).some((m) => muscles.includes(m)));
}

/** "Last time, you did 22.5 kilograms for 10 reps…" — what the coach says before a set. */
export function reminderLine(set, unit, exName, isFirst) {
  const u = unit === 'kg' ? 'kilograms' : 'pounds';
  const w = (v) => `${fmt(v)} ${u}`;
  const intro = isFirst ? `${exName}. ` : '';
  const label = set.type === 'warmup' ? 'Warm-up set' : set.type === 'drop' ? 'Drop set' : `Set ${set.no}`;
  if (!set.prev) return `${intro}${label}. No history for this one yet. ${set.weight > 0 ? `Let's start with ${w(set.weight)} for ${set.reps}.` : `Aim for ${set.reps} clean reps.`}`;
  const last = set.prev.weight > 0 ? `${w(set.prev.weight)} for ${set.prev.reps} reps` : `${set.prev.reps} reps`;
  const aim = {
    rep: `Aim for ${set.reps} today.`, weight: `Let's go up to ${w(set.weight)} for ${set.reps}.`,
    reduce: `Take it to ${w(set.weight)} today and make every rep clean.`, warmup: `Easy warm-up: ${w(set.weight)} for ${set.reps}.`,
  }[set.action] ?? "Aim to match that, or add a rep if you're feeling good.";
  return `${intro}${label}. Last time, you did ${last}. ${aim}`;
}
export { EXERCISES };
