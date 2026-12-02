// Progress: workout history & strength trends, records, nutrition analytics, body weight.
import * as C from './core.js';
import * as L from './workoutlog.js';
import * as N from './nutrition.js';
import { settings, data, saveData } from './store.js';
import { $, $$, esc, barChart, lineChart, confirmTap, toast, ICON } from './ui.js';

let ctx, seg = 'workouts', range = 7, exPick = null;
export function init(c) {
  ctx = c;
  $('#progSeg').addEventListener('click', (e) => { const b = e.target.closest('[data-seg]'); if (!b) return; seg = b.dataset.seg; $$('#progSeg button').forEach((x) => x.classList.toggle('on', x === b)); render(); });
}
export function render() {
  const el = $('#progressBody');
  el.innerHTML = seg === 'workouts' ? workouts() : seg === 'nutrition' ? nutrition() : body();
  bind(el);
}
const u = () => settings.unit;
const day = (iso) => new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
const weekStart = (d) => { const x = new Date(d); x.setHours(0, 0, 0, 0); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; };

function workouts() {
  const working = data.sets.filter((s) => (s.type || 'working') === 'working');
  if (!working.length) return '<div class="empty">No workouts yet. Your history, strength trends and records will build up here.</div>';
  const ws = weekStart(new Date()), thisWeek = working.filter((s) => new Date(s.date) >= ws);
  const sessionsThisWeek = new Set(thisWeek.map(L.sessionOf)).size;
  const volWeek = thisWeek.reduce((a, s) => a + C.toUnit(s.weight, s.unit, u()) * (s.sum?.full || 0), 0);
  const weeks = Array.from({ length: 8 }, (_, i) => { const a = new Date(ws); a.setDate(a.getDate() - 7 * (7 - i)); const b = new Date(a); b.setDate(b.getDate() + 7);
    const sets = working.filter((s) => new Date(s.date) >= a && new Date(s.date) < b); return { label: day(a), v: sets.reduce((x, s) => x + C.toUnit(s.weight, s.unit, u()) * (s.sum?.full || 0), 0) }; });
  const exs = [...new Set(working.map((s) => s.ex))].filter((k) => C.EXERCISES[k]);
  if (!exPick || !exs.includes(exPick)) exPick = working.at(-1).ex;
  const trend = L.strengthTrend(data.sets, exPick, u());
  const sessions = L.exerciseSessions(data.sets, exPick).slice(0, 8);
  const routinesWeek = data.routinesDone.filter((r) => new Date(r.date) >= ws);
  const records = exs.map((k) => { const best = {}; for (const r of data.prs.filter((p) => p.ex === k)) { const v = C.PR_WEIGHT.has(r.type) ? C.toUnit(r.value, r.unit, u()) : r.value; if (!best[r.type] || v > best[r.type].v) best[r.type] = { v, date: r.date }; } return [k, best]; });
  return `
    <div class="stats3"><div><b>${sessionsThisWeek}</b><span>workouts this week</span></div><div><b>${thisWeek.length}</b><span>working sets</span></div><div><b>${Math.round(volWeek).toLocaleString()}</b><span>${u()} lifted</span></div></div>
    <div class="card"><h3>Weekly volume</h3>${barChart(weeks, { unit: u() })}</div>
    <div class="card"><div class="rowbetween"><h3>Strength trend</h3><div class="selectwrap sm"><select id="exSel" aria-label="Exercise">${exs.map((k) => `<option value="${k}" ${k === exPick ? 'selected' : ''}>${esc(C.EXERCISES[k].name)}</option>`).join('')}</select>${ICON.chevron}</div></div>
      ${lineChart(trend.map((t) => ({ label: day(t.date), v: t.e1rm })), { unit: u() })}
      <p class="sub small">Estimated one-rep max from your best working set each session${L.isDeclining(trend) ? '. It has dipped over the last three sessions: prioritise sleep, food and recovery before pushing weight.' : '.'}</p>
      <div class="sesslist">${sessions.map((g, i) => { const older = sessions[i + 1];
        const best = Math.max(...g.sets.map((s) => C.epley(C.toUnit(s.weight, s.unit, u()), s.sum?.full || 0))), bestOld = older ? Math.max(...older.sets.map((s) => C.epley(C.toUnit(s.weight, s.unit, u()), s.sum?.full || 0))) : null;
        const arrow = bestOld == null ? '' : best > bestOld * 1.01 ? '<span class="acc">▲</span>' : best < bestOld * 0.99 ? '<span class="warn">▼</span>' : '<span class="sub">=</span>';
        return `<div class="sess"><div class="rowbetween"><b>${day(g.date)}</b>${arrow}</div><div class="sub">${g.sets.map((s) => `${s.type === 'warmup' ? 'W ' : s.type === 'drop' ? 'D ' : ''}${s.weight > 0 ? `${C.fmt(Math.round(C.toUnit(s.weight, s.unit, u()) * 10) / 10)}×` : ''}${s.sum?.full ?? 0}${s.rpe ? ` (${L.RPE[s.rpe][0].toLowerCase()})` : ''}`).join(' · ')}</div></div>`; }).join('')}</div>
    </div>
    <div class="card"><h3>Personal records</h3>${records.map(([k, b]) => Object.keys(b).length ? `<div class="recrow"><b>${esc(C.EXERCISES[k].name)}</b><span class="sub">${Object.entries(b).filter(([t]) => ['heaviest', 'e1rm', 'mostReps'].includes(t)).map(([t, r]) => `${C.PR_TYPES[t]}: ${C.PR_WEIGHT.has(t) ? `${C.fmt(Math.round(r.v * 10) / 10)} ${u()}` : `${r.v} reps`}`).join(' · ')}</span></div>` : '').join('')}</div>
    <div class="card"><h3>Recovery</h3><p class="sub">${routinesWeek.length ? `${routinesWeek.length} warm-up or stretching routine${routinesWeek.length > 1 ? 's' : ''} this week, ${Math.round(routinesWeek.reduce((a, r) => a + r.secs, 0) / 60)} minutes in total.` : 'No warm-ups or stretches logged this week.'}</p></div>
    <div class="card"><h3>Recent sets</h3>${working.slice(-12).reverse().map((s) => `<div class="rowbetween setrow"><span><b>${esc(C.EXERCISES[s.ex]?.name ?? s.ex)}</b><span class="sub"> ${day(s.date)} · ${s.weight > 0 ? `${C.fmt(s.weight)} ${esc(s.unit)} × ` : ''}${s.sum?.full ?? 0}${s.sum?.q != null ? ` · form ${Math.round(s.sum.q * 100)}%` : ''}</span></span><button class="linkbtn danger" data-delset="${s.id}">Delete</button></div>`).join('')}</div>`;
}

function nutrition() {
  if (!data.meals.length) return '<div class="empty">No meals logged yet. Trends for calories, protein and nutrients will appear here.</div>';
  const t = N.computeTargets(data.profile), days = N.rangeDays(N.dayKey(), range);
  const per = days.map((k) => ({ k, t: N.dayTotals(data.meals, k), trained: data.sets.some((s) => N.dayKey(new Date(s.date)) === k) }));
  const logged = per.filter((d) => d.t.count);
  const avg = (i) => (logged.length ? logged.reduce((a, d) => a + d.t.n[i], 0) / logged.length : 0);
  const kcalOk = logged.filter((d) => Math.abs(d.t.n[0] - t.kcal) <= t.kcal * 0.1).length, protOk = logged.filter((d) => d.t.n[1] >= t.p * 0.9).length;
  const pc = avg(1) * 4, cc = avg(2) * 4, fc = avg(3) * 9, tot = pc + cc + fc || 1;
  const freq = {}; data.meals.filter((m) => days.includes(m.date)).forEach((m) => m.items.forEach((i) => { freq[i.name] = (freq[i.name] || 0) + 1; }));
  const top = Object.entries(freq).sort((a, b) => b[1] - a[1]).slice(0, 8);
  const tr = logged.filter((d) => d.trained), rest = logged.filter((d) => !d.trained);
  const pAvg = (arr) => (arr.length ? Math.round(arr.reduce((a, d) => a + d.t.n[1], 0) / arr.length) : null);
  const label = (k) => new Date(k + 'T12:00:00').toLocaleDateString(undefined, range <= 7 ? { weekday: 'short' } : { month: 'numeric', day: 'numeric' });
  return `
    <div class="seg small" id="rangeSeg">${[[7, '7 days'], [30, '30 days'], [90, '90 days']].map(([n, l]) => `<button data-range="${n}" class="${range === n ? 'on' : ''}">${l}</button>`).join('')}</div>
    <div class="stats3"><div><b>${Math.round(avg(0)).toLocaleString()}</b><span>avg kcal / day</span></div><div><b>${Math.round(avg(1))} g</b><span>avg protein</span></div><div><b>${logged.length}/${range}</b><span>days logged</span></div></div>
    <div class="card"><h3>Calories</h3>${barChart(per.map((d) => ({ label: label(d.k), v: d.t.n[0] })), { target: t.kcal, unit: 'kcal' })}<p class="sub small">${kcalOk} of ${logged.length} logged days within 10% of your ${t.kcal.toLocaleString()} kcal target.</p></div>
    <div class="card"><h3>Protein</h3>${barChart(per.map((d) => ({ label: label(d.k), v: d.t.n[1] })), { target: t.p, unit: 'g', color: 'var(--blue)' })}<p class="sub small">Protein target hit on ${protOk} of ${logged.length} logged days.</p></div>
    <div class="card"><h3>Where your calories come from</h3>
      <div class="split"><i style="width:${(pc / tot) * 100}%;background:var(--blue)"></i><i style="width:${(cc / tot) * 100}%;background:var(--accent)"></i><i style="width:${(fc / tot) * 100}%;background:var(--warn)"></i></div>
      <p class="sub small">Protein ${Math.round((pc / tot) * 100)}% · Carbs ${Math.round((cc / tot) * 100)}% · Fat ${Math.round((fc / tot) * 100)}% · Fibre averages ${Math.round(avg(4))} g of ${t.fb} g.</p></div>
    <div class="card"><h3>Training days vs rest days</h3><p class="sub">${pAvg(tr) != null ? `Training days: ${pAvg(tr)} g protein on average. ` : ''}${pAvg(rest) != null ? `Rest days: ${pAvg(rest)} g.` : ''}${pAvg(tr) != null && pAvg(tr) < t.p * 0.9 ? ' Aim a little higher on training days to support recovery.' : ''}</p></div>
    <div class="card"><h3>Most logged foods</h3>${top.map(([n, c]) => `<div class="rowbetween"><span>${esc(n)}</span><span class="sub">${c}×</span></div>`).join('') || '<p class="sub">—</p>'}</div>`;
}

function body() {
  const ws = data.weights.slice(-60), tw = data.profile.targetWeightKg;
  return `<div class="card"><h3>Body weight</h3>
    <div class="row2"><input type="number" id="bwIn" inputmode="decimal" step="0.1" placeholder="Today's weight (${u()})" aria-label="Weight"><button class="btn" id="bwAdd">Log</button></div>
    ${lineChart(ws.map((w) => ({ label: day(w.date), v: Math.round(C.toUnit(w.kg, 'kg', u()) * 10) / 10 })), { unit: u() })}
    ${tw ? `<p class="sub small">Target: ${C.fmt(Math.round(C.toUnit(tw, 'kg', u()) * 10) / 10)} ${u()}.</p>` : ''}
    <p class="sub small">Weigh at the same time of day for a fair trend. Daily changes of a kilo or two are usually water.</p></div>
    <div class="list">${ws.slice().reverse().slice(0, 10).map((w) => `<div class="rowbetween setrow"><span>${day(w.date)}</span><span>${C.fmt(Math.round(C.toUnit(w.kg, 'kg', u()) * 10) / 10)} ${u()} <button class="linkbtn danger" data-delw="${esc(w.date)}">Delete</button></span></div>`).join('')}</div>`;
}

function bind(el) {
  const exSel = $('#exSel', el); if (exSel) exSel.onchange = (e) => { exPick = e.target.value; render(); };
  $$('[data-range]', el).forEach((b) => { b.onclick = () => { range = +b.dataset.range; render(); }; });
  $$('[data-delset]', el).forEach((b) => { b.onclick = () => confirmTap(b, 'Tap again', () => { data.sets = data.sets.filter((s) => String(s.id) !== b.dataset.delset); saveData(); render(); }); });
  $$('[data-delw]', el).forEach((b) => { b.onclick = () => confirmTap(b, 'Tap again', () => { data.weights = data.weights.filter((w) => w.date !== b.dataset.delw); saveData(); render(); }); });
  const add = $('#bwAdd', el);
  if (add) add.onclick = () => {
    const v = +$('#bwIn', el).value; if (!(v > 20 && v < 400)) { toast('Enter a weight.'); return; }
    const kg = Math.round(C.toUnit(v, u(), 'kg') * 10) / 10;
    data.weights.push({ date: new Date().toISOString(), kg }); data.profile.weightKg = kg; saveData(); toast('Weight logged. Your targets use it now.'); render();
  };
}
