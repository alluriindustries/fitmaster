// Warm-up, stretching, breathing: builder, recommendations and the guided player with animated demos.
import * as R from './routines.js';
import { settings, saveSettings, data, saveData } from './store.js';
import { $, esc, sheet, toast, ICON } from './ui.js';
import { keepAwake, allowSleep } from './awake.js';

let ctx;
export function init(c) { ctx = c; }
const KIND_TITLE = { warmup: 'Warm-up', stretch: 'Stretch & cool-down', breath: 'Breathing', custom: 'Custom routine' };
const mm = (secs) => `${Math.floor(secs / 60)}:${String(Math.max(0, Math.round(secs % 60))).padStart(2, '0')}`;
const doseText = (it) => { const m = R.MOVES[it.id], d = it.dose || m.dose; return `${d.secs ? `${d.secs} s` : `${d.reps} reps`}${m.perSide ? ' each side' : ''}`; };

/** Before a workout: recommended warm-up for today's muscles, with Start / Customize / Skip. */
export function offerWarmup(muscles, cb) {
  let answered = false;
  const go = (v) => { if (!answered) { answered = true; cb(v); } };
  const items = R.recommendWarmup({ muscles, minutes: settings.warmupMinutes, level: settings.routineLevel, hasBand: settings.hasBand });
  const label = muscles.filter((m) => m !== 'core').map((m) => R.MUSCLE_LABEL[m].toLowerCase()).slice(0, 3).join(', ');
  sheet('Warm up first?', (el, close) => {
    el.innerHTML = `<p class="sub">A ${Math.round(R.routineSeconds(items) / 60)}-minute warm-up for ${esc(label || 'today')}: light cardio, then mobility for the joints you're about to load. Warm-up sets for your first lift are added to its set list.</p>
      <ol class="movelist">${items.map((it) => `<li><b>${esc(R.MOVES[it.id].name)}</b><span class="sub">${doseText(it)}</span></li>`).join('')}</ol>
      <div class="sheet-foot col"><button class="btn wide" id="wuStart">Start warm-up</button>
      <div class="row2"><button class="btn ghost" id="wuCustom">Customize</button><button class="btn ghost" id="wuSkip">Skip</button></div></div>`;
    $('#wuStart', el).onclick = () => { answered = true; close(); play({ name: 'Warm-up', kind: 'warmup', items }, () => cb(true)); };
    $('#wuCustom', el).onclick = () => { answered = true; close(); openBuilder('warmup', muscles, () => cb(true), () => cb(false)); };
    $('#wuSkip', el).onclick = () => { close(); go(false); };
  }, { onClose: () => go(false) });
}

export function playRecommendedStretch(muscles, onDone) {
  play({ name: 'Cool-down', kind: 'stretch', items: R.recommendStretch({ muscles, minutes: settings.stretchMinutes, level: settings.routineLevel }) }, onDone);
}
export function openBreathing() {
  sheet('Breathing', (el, close) => {
    el.innerHTML = ['box', 'calmbreath'].map((id) => { const m = R.MOVES[id]; return `<button class="lrow" data-b="${id}"><b>${esc(m.name)}</b><span class="sub">${esc(m.how.join(' '))}</span></button>`; }).join('') +
      '<p class="sub small">Breathing exercises are for relaxation and recovery. Stop if you feel light-headed.</p>';
    el.querySelectorAll('[data-b]').forEach((b) => { b.onclick = () => { close(); const id = b.dataset.b; play({ name: R.MOVES[id].name, kind: 'breath', items: [{ id, dose: { secs: id === 'box' ? 128 : 120 } }] }, null); }; });
  });
}

/** Builder: kind, muscles, length, difficulty → editable routine; save it or start it. */
export function openBuilder(kind, muscles = [], onStarted, onCancel) {
  const st = { kind: kind === 'custom' ? 'warmup' : kind, muscles: new Set(muscles.filter((m) => R.MUSCLE_LABEL[m])), minutes: kind === 'stretch' ? settings.stretchMinutes : settings.warmupMinutes, level: settings.routineLevel, band: settings.hasBand, items: [], name: '' };
  let started = false;
  const regen = () => {
    const ms = [...st.muscles];
    st.items = st.kind === 'stretch' ? R.recommendStretch({ muscles: ms, minutes: st.minutes, level: st.level }) : R.recommendWarmup({ muscles: ms, minutes: st.minutes, level: st.level, hasBand: st.band });
  };
  regen();
  sheet(kind === 'custom' ? 'Build a routine' : KIND_TITLE[kind], (el, close) => {
    const draw = () => {
      const lib = Object.entries(R.MOVES).filter(([id, m]) => (st.kind === 'stretch' ? ['stretch', 'breath'] : ['cardio', 'dynamic']).includes(m.kind) && !st.items.some((i) => i.id === id));
      el.innerHTML = `
        <div class="seg small">${['warmup', 'stretch'].map((k) => `<button data-kind="${k}" class="${st.kind === k ? 'on' : ''}">${KIND_TITLE[k]}</button>`).join('')}</div>
        <div class="lbl">Target muscles</div>
        <div class="chipset">${['chest', 'back', 'shoulders', 'biceps', 'triceps', 'core', 'quads', 'glutes', 'hamstrings', 'hips', 'calves', 'neck'].map((m) => `<button class="chipbtn ${st.muscles.has(m) ? 'on' : ''}" data-m="${m}" aria-pressed="${st.muscles.has(m)}">${R.MUSCLE_LABEL[m]}</button>`).join('')}</div>
        <div class="lbl">Length</div>
        <div class="chipset">${[3, 5, 8, 12].map((n) => `<button class="chipbtn ${st.minutes === n ? 'on' : ''}" data-min="${n}">${n} min</button>`).join('')}</div>
        <div class="lbl">Difficulty</div>
        <div class="chipset">${[[1, 'Easy'], [2, 'Normal'], [3, 'Harder']].map(([n, t]) => `<button class="chipbtn ${st.level === n ? 'on' : ''}" data-lv="${n}">${t}</button>`).join('')}
          ${st.kind === 'warmup' ? `<button class="chipbtn ${st.band ? 'on' : ''}" data-band>I have a band</button>` : ''}</div>
        <div class="rowbetween"><b>${st.items.length} moves · about ${Math.max(1, Math.round(R.routineSeconds(st.items) / 60))} min</b></div>
        <ol class="movelist edit">${st.items.map((it, i) => `<li><span><b>${esc(R.MOVES[it.id].name)}</b><span class="sub">${doseText(it)} · ${esc(R.KIND_LABEL[R.MOVES[it.id].kind])}</span></span>
          <span class="mini"><button class="iconbtn" data-dose="${i}" data-d="-1" aria-label="Shorter">−</button><button class="iconbtn" data-dose="${i}" data-d="1" aria-label="Longer">+</button><button class="iconbtn" data-rm="${i}" aria-label="Remove">${ICON.close}</button></span></li>`).join('')}</ol>
        ${lib.length ? `<div class="selectwrap"><select id="addMove"><option value="">Add a move…</option>${lib.map(([id, m]) => `<option value="${id}">${esc(m.name)} (${esc(R.KIND_LABEL[m.kind])})</option>`).join('')}</select>${ICON.chevron}</div>` : ''}
        <div class="sheet-foot col">
          <button class="btn wide" id="bStart" ${st.items.length ? '' : 'disabled'}>Start ${st.kind === 'stretch' ? 'stretching' : 'warm-up'}</button>
          <div class="row2"><input id="bName" placeholder="Name to save it" value="${esc(st.name)}" aria-label="Routine name"><button class="btn ghost" id="bSave" ${st.items.length ? '' : 'disabled'}>Save routine</button></div>
        </div>`;
      el.querySelectorAll('[data-kind]').forEach((b) => { b.onclick = () => { st.kind = b.dataset.kind; regen(); draw(); }; });
      el.querySelectorAll('[data-m]').forEach((b) => { b.onclick = () => { st.muscles.has(b.dataset.m) ? st.muscles.delete(b.dataset.m) : st.muscles.add(b.dataset.m); regen(); draw(); }; });
      el.querySelectorAll('[data-min]').forEach((b) => { b.onclick = () => { st.minutes = +b.dataset.min; regen(); draw(); }; });
      el.querySelectorAll('[data-lv]').forEach((b) => { b.onclick = () => { st.level = +b.dataset.lv; settings.routineLevel = st.level; saveSettings(); regen(); draw(); }; });
      const band = el.querySelector('[data-band]'); if (band) band.onclick = () => { st.band = !st.band; settings.hasBand = st.band; saveSettings(); regen(); draw(); };
      el.querySelectorAll('[data-rm]').forEach((b) => { b.onclick = () => { st.items.splice(+b.dataset.rm, 1); draw(); }; });
      el.querySelectorAll('[data-dose]').forEach((b) => { b.onclick = () => {
        const it = st.items[+b.dataset.dose], d = +b.dataset.d, cur = it.dose || R.MOVES[it.id].dose;
        it.dose = cur.secs ? { secs: Math.max(10, cur.secs + d * 10) } : { reps: Math.max(3, cur.reps + d * 2) }; draw(); }; });
      const add = $('#addMove', el); if (add) add.onchange = () => { if (add.value) { st.items.push({ id: add.value, dose: R.MOVES[add.value].dose }); draw(); } };
      $('#bName', el).oninput = (e) => { st.name = e.target.value; };
      $('#bStart', el).onclick = () => { started = true; close(); play({ name: st.name || KIND_TITLE[st.kind], kind: st.kind, items: st.items }, onStarted || null); };
      $('#bSave', el).onclick = () => {
        const name = (st.name || '').trim() || `${KIND_TITLE[st.kind]} · ${[...st.muscles].map((m) => R.MUSCLE_LABEL[m]).slice(0, 2).join(' & ') || 'full body'}`;
        data.customRoutines.push({ id: 'r' + Date.now(), name, kind: st.kind, items: st.items.map((i) => ({ id: i.id, dose: i.dose })) }); saveData();
        toast(`Saved "${name}". Find it in the Workout tab.`);
      };
    };
    draw();
  }, { tall: true, onClose: () => { if (!started) onCancel?.(); } });
}

// ---------------- Guided player ----------------
const P = { r: null, i: 0, left: 0, total: 0, running: false, onDone: null, t0: 0, half: false, tick: null, raf: null, phaseKey: '' };
export function play(routine, onDone) {
  if (!routine.items?.length) { toast('This routine has no moves.'); return; }
  Object.assign(P, { r: routine, i: 0, onDone, running: true, startedAt: Date.now(), completed: 0 });
  ctx.coach.unlock();
  keepAwake('routine');
  ctx.show('routine');
  $('#rtTitle').textContent = routine.name; $('#rtKind').textContent = KIND_TITLE[routine.kind] || 'Routine';
  $('#rtPrev').innerHTML = ICON.prev; $('#rtNext').innerHTML = ICON.next;
  const intro = routine.kind === 'stretch' ? `Let's cool down. ${routine.items.length} stretches, about ${Math.max(1, Math.round(R.routineSeconds(routine.items) / 60))} minutes. Breathe slowly and never push into pain.`
    : routine.kind === 'warmup' ? `Let's warm up. About ${Math.max(1, Math.round(R.routineSeconds(routine.items) / 60))} minutes to get you ready.` : '';
  if (intro) ctx.say(intro, 1, 'rtintro');
  startMove(0, !!intro);
  clearInterval(P.tick); P.tick = setInterval(tick, 250);
  cancelAnimationFrame(P.raf); P.raf = requestAnimationFrame(draw);
}
function startMove(i, delayVoice) {
  P.i = i; const it = P.r.items[i], m = R.MOVES[it.id];
  P.total = R.moveSeconds(it.id, it.dose); P.left = P.total; P.half = false; P.t0 = performance.now(); P.phaseKey = ''; P.running = true;
  $('#rtName').textContent = m.name;
  $('#rtMuscles').textContent = `${R.KIND_LABEL[m.kind]} · ${m.muscles.map((x) => R.MUSCLE_LABEL[x]).join(', ')} · ${doseText(it)}`;
  $('#rtHow').innerHTML = m.how.map((h) => `<li>${esc(h)}</li>`).join('');
  $('#rtSafety').textContent = m.safety || ''; $('#rtSafety').hidden = !m.safety;
  $('#rtCount').textContent = `${i + 1} / ${P.r.items.length}`;
  $('#rtBreath').hidden = m.kind !== 'breath'; $('#rtCanvas').hidden = m.kind === 'breath';
  setPlayIcon();
  const d = it.dose || m.dose;
  const line = `${i === 0 ? 'First' : i === P.r.items.length - 1 ? 'Last one' : 'Next'}: ${m.name.toLowerCase()}. ${d.secs ? `${d.secs} seconds` : `${d.reps} reps`}${m.perSide ? ' each side' : ''}. ${m.how[0]}`;
  setTimeout(() => { if (P.i === i && document.getElementById('routine') && !$('#routine').hidden) { ctx.say(line, 1, 'mv' + i + it.id); if (m.safety) setTimeout(() => ctx.say(m.safety, 2, 'sf' + it.id, 'detail'), 5000); } }, delayVoice ? 5200 : 300);
}
function tick() {
  if (!P.running || $('#routine').hidden) return;
  const it = P.r.items[P.i], m = R.MOVES[it.id];
  P.left = Math.max(0, P.left - 0.25);
  const el = $('#rtTimer'); el.textContent = mm(Math.ceil(P.left));
  const done = P.r.items.slice(0, P.i).reduce((a, x) => a + R.moveSeconds(x.id, x.dose), 0) + (P.total - P.left);
  $('#rtProgress').style.width = `${Math.min(100, (done / R.routineSeconds(P.r.items)) * 100)}%`;
  if (m.perSide && !P.half && P.left <= P.total / 2) { P.half = true; ctx.say('Switch sides.', 1, 'switch' + P.i); }
  if (m.kind === 'breath') breathCue(m);
  const whole = Math.ceil(P.left);
  if (whole === 3 && P.left > 2.76 && m.kind !== 'breath') ctx.say('Three, two, one.', 0, 'end3' + P.i, 'standard');
  if (P.left <= 0) { P.completed++; next(); }
}
function breathCue(m) {
  const [a, b, c, d] = m.breath, cyc = a + b + c + d, t = (P.total - P.left) % cyc;
  const phase = t < a ? ['in', 'Breathe in', a] : t < a + b ? ['hold1', 'Hold', b] : t < a + b + c ? ['out', 'Breathe out', c] : ['hold2', 'Hold', d];
  const cycleNo = Math.floor((P.total - P.left) / cyc), key = phase[0] + cycleNo;
  const circle = $('#rtBreath .bcircle');
  if (key !== P.phaseKey) {
    P.phaseKey = key; $('#rtBreathText').textContent = phase[1];
    circle.style.transition = `transform ${phase[2]}s ease-in-out`;
    circle.style.transform = phase[0] === 'in' ? 'scale(1)' : phase[0] === 'out' ? 'scale(0.55)' : circle.style.transform;
    if (cycleNo < 3 || settings.frequency === 'detailed') ctx.coach.say(phase[1] + '.', 1, 'br' + key, 'essential');
  }
}
function next() {
  if (P.i + 1 < P.r.items.length) startMove(P.i + 1);
  else finish(true);
}
function finish(complete) {
  clearInterval(P.tick); cancelAnimationFrame(P.raf); P.running = false;
  allowSleep('routine');
  const secs = Math.round((Date.now() - P.startedAt) / 1000);
  data.routinesDone.push({ date: new Date().toISOString(), kind: P.r.kind, name: P.r.name, moves: P.r.items.map((i) => i.id), secs, completed: P.completed, total: P.r.items.length });
  saveData();
  if (complete) ctx.say(P.r.kind === 'warmup' ? "Warm-up done. You're ready to lift." : P.r.kind === 'stretch' ? 'Nice work. Your cool-down is complete.' : 'Well done.', 1, 'rtdone');
  const cb = P.onDone; P.onDone = null;
  if (cb) cb(complete); else ctx.show('workout');
}
function setPlayIcon() { $('#rtPlay').innerHTML = P.running ? ICON.pause : ICON.play; $('#rtPlay').setAttribute('aria-label', P.running ? 'Pause' : 'Resume'); }
$('#rtPlay').addEventListener('click', () => { P.running = !P.running; setPlayIcon(); if (!P.running) ctx.coach.stop(); });
$('#rtNext').addEventListener('click', () => { P.completed++; next(); });
$('#rtPrev').addEventListener('click', () => startMove(Math.max(0, P.i - 1)));
$('#rtClose').addEventListener('click', () => { ctx.coach.stop(); finish(false); });

function draw() {
  P.raf = requestAnimationFrame(draw);
  const cv = $('#rtCanvas'); if (!P.r || cv.hidden) return;
  const it = P.r.items[P.i], m = R.MOVES[it.id];
  const dpr = window.devicePixelRatio || 1, w = cv.clientWidth, h = cv.clientHeight;
  if (cv.width !== Math.round(w * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
  const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h);
  const t = P.running ? (performance.now() - P.t0) / 1000 : (P.pausedT ??= (performance.now() - P.t0) / 1000);
  if (P.running) P.pausedT = undefined;
  const pts = R.figurePoints(R.animatedPose(it.id, t, m.kind === 'stretch' ? 3.2 : 1.4), m.side);
  const s = Math.min(w, h) * 0.95, ox = (w - s) / 2, oy = (h - s) / 2 - s * 0.02;
  const P2 = (i) => pts[i] && [ox + pts[i][0] * s, oy + pts[i][1] * s];
  g.strokeStyle = 'rgba(255,255,255,.12)'; g.lineWidth = 2; g.beginPath(); g.moveTo(ox + s * 0.1, oy + s * 0.905); g.lineTo(ox + s * 0.9, oy + s * 0.905); g.stroke();
  const bones = [[11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24], [23, 24], [23, 25], [25, 27], [24, 26], [26, 28], [27, 31], [28, 32]];
  // Far side drawn dimmer so side views read as 3D.
  for (const [a, b] of bones) {
    const far = m.side && [a, b].some((x) => [11, 13, 15, 23, 25, 27, 31].includes(x)) && ![a, b].some((x) => [12, 14, 16, 24, 26, 28, 32].includes(x));
    g.strokeStyle = far ? 'rgba(61,220,132,.45)' : '#3ddc84'; g.lineWidth = s * 0.028; g.lineCap = 'round';
    const p = P2(a), q = P2(b); if (p && q) { g.beginPath(); g.moveTo(...p); g.lineTo(...q); g.stroke(); }
  }
  const sc = [(pts[11][0] + pts[12][0]) / 2, (pts[11][1] + pts[12][1]) / 2];
  g.beginPath(); g.moveTo(ox + sc[0] * s, oy + sc[1] * s); g.lineTo(...P2(0)); g.stroke();
  g.fillStyle = '#e9f1ec'; g.beginPath(); g.arc(...P2(0), s * 0.045, 0, 7); g.fill();
}
