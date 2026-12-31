// Global search: find any exercise, warm-up or stretch move, or saved routine from any screen.
// During a workout, exercises can be added as the next one or at the end.
import * as C from './core.js';
import * as R from './routines.js';
import * as L from './workoutlog.js';
import { settings, data } from './store.js';
import { $, $$, esc, sheet, ICON } from './ui.js';

const FILTERS = [['all', 'All'], ['smith', 'Smith'], ['barbell', 'Barbell'], ['cable', 'Cables'], ['body', 'Bodyweight'], ['moves', 'Warm-up & stretch'], ['routines', 'My routines']];

export function openSearch(ctx) {
  const inSession = ctx.inSession();
  let filter = 'all', q = '';
  sheet(inSession ? 'Add an exercise' : 'Search', (el, close) => {
    el.innerHTML = `<div class="searchbox">${ICON.search}<input id="gsQ" type="search" placeholder="${inSession ? 'Exercise or muscle, e.g. triceps' : 'Exercise, muscle, stretch or routine'}" autocomplete="off" aria-label="Search"></div>
      <div class="filters" role="tablist">${FILTERS.filter(([k]) => !inSession || !['moves', 'routines'].includes(k)).map(([k, l]) => `<button class="chipbtn ${k === filter ? 'on' : ''}" data-f="${k}">${l}</button>`).join('')}</div>
      <div id="gsRes" class="results"></div>`;
    const input = $('#gsQ', el), res = $('#gsRes', el);
    const draw = () => {
      const words = q.toLowerCase().split(/\s+/).filter(Boolean);
      const match = (hay) => words.every((w) => hay.toLowerCase().includes(w));
      const out = [];
      if (filter !== 'moves' && filter !== 'routines') {
        for (const [k, e] of Object.entries(C.EXERCISES)) {
          if (filter !== 'all' && e.group !== filter) continue;
          const muscles = (R.EXERCISE_MUSCLES[k] || []).map((m) => R.MUSCLE_LABEL[m]);
          if (!match([e.name, C.GROUPS[e.group], ...muscles].join(' '))) continue;
          const prev = L.previousSession(data.sets, k), fw = prev?.sets.find((s) => (s.type || 'working') === 'working');
          const last = fw ? ` · last ${fw.weight > 0 ? `${C.fmt(Math.round(C.toUnit(fw.weight, fw.unit, settings.unit) * 10) / 10)}×` : ''}${fw.sum?.full ?? 0}` : '';
          const queued = inSession && ctx.sessionList().includes(k);
          out.push(`<div class="sres">${ctx.exIcon(k).replace('<svg', '<svg class="pic"')}<span class="st"><b>${esc(e.name)}</b><span class="sub">${esc(C.GROUPS[e.group])} · ${esc(muscles.join(', '))}${last}</span></span>
            ${inSession ? (queued ? '<span class="sub small">In workout</span>' : `<button class="btn ghost" data-next="${k}">Next</button><button class="btn" data-add="${k}">Add</button>`) : `<button class="btn" data-start="${k}">Start</button>`}</div>`);
        }
      }
      if (!inSession && (filter === 'all' || filter === 'moves')) {
        for (const [id, m] of Object.entries(R.MOVES)) {
          if (!match([m.name, R.KIND_LABEL[m.kind], ...m.muscles.map((x) => R.MUSCLE_LABEL[x])].join(' '))) continue;
          const d = m.dose;
          out.push(`<div class="sres"><span class="st"><b>${esc(m.name)}</b><span class="sub">${esc(R.KIND_LABEL[m.kind])} · ${esc(m.muscles.map((x) => R.MUSCLE_LABEL[x]).join(', '))} · ${d.secs ? `${d.secs} s` : `${d.reps} reps`}${m.perSide ? ' each side' : ''}</span></span><button class="btn ghost" data-move="${id}">Do it</button></div>`);
        }
      }
      if (!inSession && (filter === 'all' || filter === 'routines')) {
        for (const r of data.customRoutines) {
          if (!match(r.name + ' routine')) continue;
          out.push(`<div class="sres"><span class="st"><b>${esc(r.name)}</b><span class="sub">Your routine · ${r.items.length} moves · ${Math.max(1, Math.round(R.routineSeconds(r.items) / 60))} min</span></span><button class="btn ghost" data-routine-play="${esc(r.id)}">Start</button></div>`);
        }
        if (filter === 'routines' && !data.customRoutines.length) out.push('<p class="sub">No saved routines yet. Build one from the Workout tab.</p>');
      }
      res.innerHTML = out.length ? out.slice(0, 60).join('') : `<p class="sub">Nothing matches "${esc(q)}".</p>`;
      $$('[data-start]', res).forEach((b) => { b.onclick = () => { close(); ctx.startWorkout([b.dataset.start]); }; });
      $$('[data-add]', res).forEach((b) => { b.onclick = () => { ctx.addToSession(b.dataset.add, false); draw(); }; });
      $$('[data-next]', res).forEach((b) => { b.onclick = () => { ctx.addToSession(b.dataset.next, true); draw(); }; });
      $$('[data-move]', res).forEach((b) => { b.onclick = () => { const id = b.dataset.move, m = R.MOVES[id]; close(); ctx.playRoutine({ name: m.name, kind: m.kind === 'stretch' ? 'stretch' : m.kind === 'breath' ? 'breath' : 'warmup', items: [{ id, dose: m.dose }] }); }; });
      $$('[data-routine-play]', res).forEach((b) => { b.onclick = () => { const r = data.customRoutines.find((x) => x.id === b.dataset.routinePlay); close(); if (r) ctx.playRoutine(r); }; });
    };
    input.oninput = () => { q = input.value; draw(); };
    $$('[data-f]', el).forEach((b) => { b.onclick = () => { filter = b.dataset.f; $$('[data-f]', el).forEach((x) => x.classList.toggle('on', x === b)); draw(); }; });
    draw();
    setTimeout(() => input.focus(), 60);
  }, { tall: true });
}
