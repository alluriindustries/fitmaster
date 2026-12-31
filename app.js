// Ritual — app shell, Home, Workout (planner + live set-by-set session with camera), and the TV link.
import * as C from './core.js';
import * as L from './workoutlog.js';
import * as R from './routines.js';
import { Coach, listen, canListen, parseWeight } from './coach.js';
import { settings, saveSettings, data, saveData } from './store.js';
import { $, $$, esc, sheet, toast, ICON } from './ui.js';
import * as Nut from './nutrition-ui.js';
import * as Prog from './progress-ui.js';
import * as Prof from './profile-ui.js';
import * as Rec from './recovery-ui.js';
import { keepAwake, allowSleep } from './awake.js';
import { openSearch } from './search-ui.js';

const MP = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14';
const MODELS = {
  lite: 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task',
  full: 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task',
};
const PEER_PREFIX = 'ritual-live-';
const COLORS = { good: '#3ddc84', warning: '#ffb020', danger: '#ff4d4f' };
const qColor = (q) => (q == null ? '#8d99a8' : q > 0.8 ? COLORS.good : q > 0.55 ? COLORS.warning : COLORS.danger);
const unitWord = () => (settings.unit === 'kg' ? 'kilograms' : 'pounds');

// ---------- Coach ----------
let coachTimer;
export const coach = new Coach(() => settings, (text) => { W.coach = text; clearTimeout(coachTimer); coachTimer = setTimeout(() => { W.coach = null; }, 4500); });
const say = (text, prio = 1, key, level = 'essential') => coach.say(text, prio, key, level);

// ---------- Planner groups (approved demo) ----------
const chest = ['smithBench', 'smithIncline', 'benchPress', 'cableFly', 'dip', 'pushup'];
const back = ['pullup', 'pulldown', 'cableRow', 'barbellRow', 'smithRow', 'deadlift', 'smithRDL'];
const shoulders = ['smithPress', 'press', 'lateralRaise'];
const arms = ['curl', 'pushdown', 'dip'];
const legs = ['smithSquat', 'squat', 'frontSquat', 'deadlift', 'smithRDL', 'smithSplitSquat', 'smithHipThrust', 'lunge'];
const uniq = (a) => [...new Set(a)];
export const PLAN_GROUPS = [
  ['Chest', chest], ['Back', back], ['Shoulders', shoulders], ['Arms', arms], ['Lower body', legs],
  ['Upper body', uniq([...chest, ...back, ...shoulders, ...arms])], ['Push day (chest, shoulders, triceps)', uniq([...chest, ...shoulders, 'pushdown'])],
  ['Pull day (back, biceps)', uniq([...back, 'curl'])], ['Full body', Object.keys(C.EXERCISES)],
];

// ---------- Workout + camera state ----------
const W = {
  ex: 'smithSquat', weight: 60, plates: 40, target: 8, setType: 'working', mode: 'idle', countdown: 0,
  counter: null, form: null, safety: null, reps: [], active: [], alert: null, preWarn: [], coach: null,
  rest: null, restTotal: 0, frame: null, inFrame: false, visible: false, lastSeen: 0, lastRep: 0, facing: 'user', stream: null, prBanner: null, rateReps: 0, rateFromCamera: false,
};
/** The planned workout: exercises, the current one's set plan, and results. */
const S = { id: null, list: [], idx: 0, plan: [], setIdx: 0, camOn: true, startedAt: 0, prs: [], improved: 0, prev: null };
let landmarker = null, modelPromise = null, raf = null, lastVideoTime = -1, restTimer = null, countdownTimers = [];
const cam = $('#cam'), overlay = $('#overlay');
const def = () => C.EXERCISES[W.ex];

// ---------- Shared context for the other screens ----------
export const ctx = { show, coach, say, startPlanner: () => openPlanner(), startWorkout: (list) => startPlannedWorkout(list), renderTvButtons, openTvSheet, resetModel, loadText: (w, ex, u) => loadText(w, ex, u), refreshHome: () => current === 'home' && renderHome(),
  inSession: () => current === 'session' && S.plan.length > 0, sessionList: () => S.list.slice(), addToSession, playRoutine: (r) => Rec.play(r, null), currentView: () => current, exIcon: (k) => exIcon(k) };

function bests(ex, unit) {
  const out = {};
  for (const r of data.prs.filter((p) => p.ex === ex)) out[r.type] = Math.max(out[r.type] ?? 0, C.PR_WEIGHT.has(r.type) ? C.toUnit(r.value, r.unit, unit) : r.value);
  return out;
}
function barWeight(ex = W.ex) {
  const e = C.EXERCISES[ex];
  return e.load !== 'plates' ? 0 : (e.group === 'smith' ? settings.smithBar : settings.barbell)[settings.unit] ?? 0;
}
const syncWeight = () => { W.weight = Math.round((W.plates + barWeight()) * 10) / 10; };
function loadText(weight = W.weight, ex = W.ex, unit = settings.unit) {
  const e = C.EXERCISES[ex];
  if (!e) return `${C.fmt(weight)} ${unit}`;
  if (e.load === 'added') return weight > 0 ? `Bodyweight + ${C.fmt(weight)} ${unit}` : 'Bodyweight';
  if (e.load === 'stack') return `${C.fmt(weight)} ${unit} stack`;
  return `${C.fmt(weight)} ${unit}`;
}
function resetEngines() {
  const ex = def();
  W.counter = new C.RepCounter(ex.motion); W.form = new C.FormAnalyzer(W.ex); W.safety = new C.SafetyMonitor(W.ex);
  W.reps = []; W.active = []; W.alert = null;
}

// =====================================================================================
// Planner (approved flow): Start → muscle group → up to 10 exercises → warm-up → session
// =====================================================================================
function openPlanner() {
  let group = null, picked = [];
  sheet("Plan today's workout", (el, close) => {
    const draw = () => {
      const g = PLAN_GROUPS.find((x) => x[0] === group), full = picked.length >= 10;
      el.innerHTML = `
        <label class="lbl" for="pgSel">What are you training today?</label>
        <div class="selectwrap"><select id="pgSel"><option value="">Choose a muscle group</option>${PLAN_GROUPS.map(([n, l]) => `<option ${n === group ? 'selected' : ''} value="${esc(n)}">${esc(n)} · ${l.length} exercises</option>`).join('')}</select>${ICON.chevron}</div>
        ${g ? `<div class="rowbetween"><b>Choose exercises</b><span class="${full ? 'warn' : 'acc'}">${picked.length} of 10 picked</span></div>
        <div class="picklist">${g[1].map((k) => { const n = picked.indexOf(k), e = C.EXERCISES[k], last = L.previousSession(data.sets, k);
          return `<button class="pick ${n >= 0 ? 'on' : ''} ${n < 0 && full ? 'dim' : ''}" data-k="${k}" aria-pressed="${n >= 0}"><span class="num">${n >= 0 ? n + 1 : ''}</span><span class="pt"><b>${esc(e.name)}</b><span class="sub">${esc(C.GROUPS[e.group])}${last ? ` · last ${new Date(last.date).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}` : ''}</span></span></button>`; }).join('')}</div>
        <div class="sheet-foot"><button class="btn wide" id="pgStart" ${picked.length ? '' : 'disabled'}>${picked.length ? `Start workout · ${picked.length} exercise${picked.length > 1 ? 's' : ''}` : 'Pick at least one exercise'}</button></div>`
        : '<div class="empty small">Pick a muscle group to see every exercise for it on your SX2. Choose up to 10, in the order you want to do them.</div>'}`;
      $('#pgSel', el).onchange = (e) => { group = e.target.value || null; picked = []; draw(); };
      $$('.pick', el).forEach((b) => { b.onclick = () => { const k = b.dataset.k, i = picked.indexOf(k); if (i >= 0) picked.splice(i, 1); else if (!full) picked.push(k); else toast('Up to 10 exercises per workout.'); draw(); }; });
      const st = $('#pgStart', el); if (st) st.onclick = () => { close(); coach.unlock(); startPlannedWorkout(picked.slice()); };
    };
    draw();
  }, { tall: true });
}

function startPlannedWorkout(list) {
  if (!list.length) return;
  coach.unlock();
  Object.assign(S, { id: 'w' + Date.now(), list, idx: 0, plan: [], setIdx: 0, startedAt: Date.now(), prs: [], improved: 0, camOn: true });
  data.sessions.push({ id: S.id, date: new Date().toISOString(), exercises: list, warmup: false, stretch: false, done: false });
  saveData();
  Rec.offerWarmup(R.musclesFor(list), (didWarmup) => {
    const s = data.sessions.find((x) => x.id === S.id); if (s) { s.warmup = !!didWarmup; saveData(); }
    enterSession();
  });
}

async function enterSession() {
  show('session');
  W.mode = 'idle'; W.prBanner = null;
  openExercise(0, true);
  keepAwake('session');
  if (S.camOn) { await startCamera(); if (W.stream) await loadModelUI(); }
  renderPanel();
  live.start();
  if (!raf) raf = requestAnimationFrame(loop);
}

function openExercise(i, first = false) {
  S.idx = i; W.ex = S.list[i];
  resetEngines();
  const e = def(), unit = settings.unit;
  const prev = L.previousSession(data.sets, W.ex, S.id);
  const trend = L.strengthTrend(data.sets, W.ex, unit);
  const muscles = R.EXERCISE_MUSCLES[W.ex] || [];
  const recentHard = L.recentlyHard(data.sets.filter((s) => s.sessionId !== S.id), muscles, (k) => R.EXERCISE_MUSCLES[k]);
  const firstWork = prev?.sets.find((s) => (s.type || 'working') === 'working');
  const baseWeight = firstWork ? Math.round(C.toUnit(firstWork.weight, firstWork.unit, unit) * 2) / 2 : e.load === 'added' ? 0 : e.load === 'stack' ? (unit === 'kg' ? 15 : 30) : barWeight() + (unit === 'kg' ? 20 : 45);
  const earlierSameMuscle = S.list.slice(0, i).some((k) => (R.EXERCISE_MUSCLES[k] || []).some((m) => muscles.includes(m)));
  const warmups = earlierSameMuscle ? [] : R.rampSets(baseWeight, { bar: barWeight(), step: C.increment(unit, false, e.load), load: e.load });
  S.plan = L.planSets(prev, { unit, weight: baseWeight, targetReps: e.load === 'added' ? 10 : 8, sets: prev ? undefined : settings.setsPerExercise, lower: e.lower, load: e.load, recentHard, declining: L.isDeclining(trend), warmups });
  S.prev = prev;
  loadSet(0);
  $('#wTitle').textContent = e.name;
  renderQueue();
  // "Your next exercise is the cable row. Last session, you completed 12 reps at 40 kilograms."
  const fw = S.plan.find((p) => p.type === 'working');
  const intro = first ? `Let's start with the ${e.name.toLowerCase()}.` : `Your next exercise is the ${e.name.toLowerCase()}.`;
  const last = fw?.prev ? ` Last session, you completed ${fw.prev.reps} reps${fw.prev.weight > 0 ? ` at ${C.fmt(fw.prev.weight)} ${unitWord()}` : ''}.` : '';
  say(intro + last, 1, 'exintro' + i);
  setTimeout(() => { if (W.mode === 'idle' && S.idx === i) say(e.tip, 1, 'tip' + W.ex, 'detail'); }, 4500);
  const nxt = S.list[i + 1]; if (nxt) coach.prefetch([`Your next exercise is the ${C.EXERCISES[nxt].name.toLowerCase()}.`]);
}
function loadSet(k) {
  S.setIdx = k;
  const p = S.plan[k];
  W.setType = p.type; W.target = p.reps || 8;
  W.plates = Math.max(0, Math.round((p.weight - barWeight()) * 10) / 10); syncWeight();
  W.mode = 'idle';
  renderPanel(); updateHUD(); publish(true);
}
function renderQueue() {
  $('#queueChips').innerHTML = S.list.map((k, i) => `<span class="chip ${i === S.idx ? 'on' : i < S.idx ? 'done' : ''}">${i + 1}. ${esc(C.EXERCISES[k].name)}</span>`).join('');
}

// =====================================================================================
// Camera + pose model
// =====================================================================================
async function startCamera() {
  W.stream?.getTracks().forEach((t) => t.stop());
  $('#loading').hidden = false; $('#loadingText').textContent = 'Starting the camera…';
  try {
    W.stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: W.facing, width: { ideal: 720 }, height: { ideal: 1280 }, frameRate: { ideal: 30 } } });
  } catch {
    W.stream = null;
    $('#loadingText').innerHTML = 'Ritual uses the camera to count reps and check form.<br><br>To allow it: <b>Settings › Apps › Safari › Camera › Allow</b>, then reopen Ritual. You can also log sets without the camera.';
    return;
  }
  cam.srcObject = W.stream;
  try { await cam.play(); } catch {}
  const mirror = W.facing === 'user';
  cam.classList.toggle('mirror', mirror); overlay.classList.toggle('mirror', mirror);
  lastVideoTime = -1; live.setStream(W.stream);
}
async function loadModelUI() {
  $('#loadingText').textContent = 'Loading the pose model (the first time takes a few seconds)…';
  try { await loadModel(); $('#loading').hidden = true; }
  catch (e) { console.error(e); $('#loadingText').textContent = "Couldn't load the pose model. Check your connection. You can keep going and log sets by hand."; }
}
function loadModel() {
  if (landmarker) return Promise.resolve(landmarker);
  if (modelPromise) return modelPromise;
  modelPromise = (async () => {
    let vision;
    try { vision = await import(`${MP}/vision_bundle.mjs`); } catch { vision = await import(`${MP}/+esm`); }
    const files = await vision.FilesetResolver.forVisionTasks(`${MP}/wasm`);
    const opts = (delegate) => ({ baseOptions: { modelAssetPath: MODELS[settings.model] || MODELS.lite, delegate }, runningMode: 'VIDEO', numPoses: 1, minPoseDetectionConfidence: 0.5, minPosePresenceConfidence: 0.5, minTrackingConfidence: 0.5 });
    try { landmarker = await vision.PoseLandmarker.createFromOptions(files, opts('GPU')); }
    catch { landmarker = await vision.PoseLandmarker.createFromOptions(files, opts('CPU')); }
    return landmarker;
  })();
  modelPromise.catch(() => { modelPromise = null; });
  return modelPromise;
}
function resetModel() { landmarker?.close?.(); landmarker = null; modelPromise = null; }
function loop() {
  raf = requestAnimationFrame(loop);
  if (current !== 'session' || !landmarker || cam.readyState < 2 || cam.currentTime === lastVideoTime) return;
  lastVideoTime = cam.currentTime;
  const nowMs = performance.now();
  let res; try { res = landmarker.detectForVideo(cam, nowMs); } catch { return; }
  const lm = res?.landmarks?.[0];
  const f = lm ? { t: nowMs / 1000, pts: lm.map((p) => ({ x: p.x, y: p.y, v: p.visibility ?? 1 })) } : null;
  handleFrame(f, nowMs / 1000);
  drawOverlay(f);
}

// ---------- Per-frame pipeline ----------
function handleFrame(f, t) {
  W.frame = f; W.visible = C.hasPerson(f);
  if (W.visible) W.lastSeen = t;
  const was = W.inFrame; W.inFrame = C.inFrame(f, W.ex);
  if (was !== W.inFrame && W.mode === 'idle') renderPanel();
  if (W.mode !== 'lifting') { updateHUD(); publish(); return; }
  const angle = f ? def().angle(f) : null;
  if (angle != null) {
    const before = W.counter.phase, done = W.counter.update(angle, t);
    if (before === 'ready' && W.counter.phase === 'first') W.form.beginRep();
    const prev = new Set(W.active);
    W.active = [...W.form.analyse(f, W.counter.phase, W.counter.progress)];
    for (const k of W.active) if (!prev.has(k) && C.ISSUES[k][2] === 2) say(C.ISSUES[k][1], 3, k);
    if (done) {
      const rep = W.form.finish(done); W.reps.push(rep); W.lastRep = t;
      const sum = C.summarize({ weight: W.weight, reps: W.reps });
      for (const l of C.coachAfterRep(rep, W.counter.full, W.target, sum.vloss, styleKey())) say(l.text, l.prio, l.key, l.prio === 0 ? 'standard' : l.key === 'praise' ? 'detail' : 'standard');
      raiseAlerts(W.safety.afterRep(rep));
      updateHUD(); publish(true); return;
    }
  }
  raiseAlerts(W.safety.monitor(W.counter, W.visible, t - W.lastSeen, t));
  if (W.visible && W.alert?.kind === 'lost') { W.alert = null; W.safety.clear('lost'); }
  if (W.counter.full > 0 && (W.counter.phase === 'ready' || !W.visible) && t - W.lastRep > 15) { endSet(); return; }
  updateHUD(); publish();
}
const styleKey = () => ({ calm: 'calm', motivating: 'hype', drill: 'drill' }[settings.style] || 'hype');
let alertTimer;
function raiseAlerts(alerts) {
  if (!alerts.length) return;
  const worst = alerts.reduce((a, b) => (b.sev > a.sev ? b : a));
  W.alert = worst; say(worst.spoken, worst.sev === 2 ? 3 : 2, worst.kind);
  clearTimeout(alertTimer); alertTimer = setTimeout(() => { if (W.alert === worst) W.alert = null; }, 6000);
}
const formStatus = () => (W.alert?.sev === 2 || W.active.some((k) => C.ISSUES[k][2] === 2) ? 'danger' : W.active.length || W.alert ? 'warning' : 'good');

// =====================================================================================
// Set flow: idle → countdown → lifting → rate → rest → next set … → exercise done → finish
// =====================================================================================
const setsToday = (ex) => data.sets.filter((s) => s.ex === ex && new Date(s.date).toDateString() === new Date().toDateString()).length;
function beginSet() {
  coach.unlock(); stopRest(); cancelCountdown(); resetEngines();
  W.prBanner = null; W.mode = 'countdown';
  const pl = S.plan[S.setIdx];
  W.preWarn = W.setType === 'working' ? W.safety.preSet(W.weight, bests(W.ex, settings.unit).e1rm ?? 0, setsToday(W.ex)) : [];
  renderPanel();
  let delay = 0;
  for (const w of W.preWarn) say(w.spoken, 3, w.kind);
  if (W.preWarn.length) delay += 2800;
  if (pl && S.setIdx === 0 && !W.preWarn.length) { say(L.reminderLine(pl, settings.unit, def().name, false), 1, 'remind' + W.ex + S.setIdx, 'standard'); delay += 3800; }
  [3, 2, 1].forEach((n, i) => countdownTimers.push(setTimeout(() => { W.countdown = n; bigCount(n); say(String(n), 0, 'cd' + n); publish(true); }, delay + i * 1000)));
  countdownTimers.push(setTimeout(() => {
    W.mode = 'lifting'; W.countdown = 0; W.lastRep = performance.now() / 1000;
    bigCount('GO'); say('Go.', 0, 'go'); renderPanel(); updateHUD(); publish(true);
  }, delay + 3000));
}
function cancelCountdown() {
  countdownTimers.forEach(clearTimeout); countdownTimers = [];
  if (W.mode === 'countdown') { W.mode = 'idle'; coach.stop(); renderPanel(); }
  $('#bigCount').hidden = true;
}
function bigCount(n) {
  const el = $('#bigCount'); el.textContent = n; el.hidden = false;
  el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop');
  clearTimeout(bigCount.t); bigCount.t = setTimeout(() => { el.hidden = true; }, 900);
}
function endSet() {
  if (W.mode !== 'lifting') return;
  W.active = []; W.alert = null;
  W.rateReps = W.counter.full || W.target; W.rateFromCamera = W.counter.full > 0;
  W.mode = 'rate'; renderPanel(); updateHUD(); publish(true);
  say(W.counter.full ? `${W.counter.full} reps. How did that feel?` : 'How many reps did you get?', 1, 'rate', 'standard');
}
function manualLog() { W.rateReps = W.target; W.rateFromCamera = false; W.reps = []; W.mode = 'rate'; renderPanel(); }

function saveSet(rpe) {
  const count = Math.max(0, W.rateReps), unit = settings.unit, pl = S.plan[S.setIdx];
  let reps = W.rateFromCamera ? W.reps.slice() : [];
  // If the camera count was corrected by hand, pad or trim so the set reflects what was really done.
  const cameraFull = reps.filter((r) => r.full).length;
  if (count > cameraFull) for (let i = cameraFull; i < count; i++) reps.push({ index: i + 1, full: true, quality: null, conc: 0, ecc: 0, rom: 0, issues: [] });
  if (count < cameraFull) { let keep = count; reps = reps.filter((r) => !r.full || keep-- > 0); }
  const withQ = reps.filter((r) => r.full && r.quality != null);
  const q = withQ.length ? withQ.reduce((a, r) => a + r.quality, 0) / withQ.length : null;
  const sumC = withQ.length >= 2 ? C.summarize({ weight: W.weight, reps: withQ }) : null;
  const set = {
    id: Date.now(), ex: W.ex, sessionId: S.id, setNo: S.setIdx + 1, type: W.setType, weight: W.weight, plates: W.plates, unit, target: W.target, date: new Date().toISOString(), rpe,
    reps: reps.map((r) => ({ i: r.index, full: r.full, q: r.quality == null ? null : +r.quality.toFixed(2), conc: +(r.conc || 0).toFixed(2), ecc: +(r.ecc || 0).toFixed(2), rom: Math.round(r.rom || 0), issues: r.issues || [] })),
    sum: { full: count, partials: reps.filter((r) => !r.full).length, q: q == null ? null : +q.toFixed(2), e1rm: +C.epley(W.weight, count).toFixed(1), vloss: sumC ? +sumC.vloss.toFixed(2) : 1 },
  };
  data.sets.push(set);
  let prs = [];
  if (W.setType === 'working' && count > 0) {
    prs = C.newRecords({ weight: W.weight }, { fullReps: count, cleanStreak: sumC?.cleanStreak ?? 0, e1rm: set.sum.e1rm, volume: W.weight * count }, bests(W.ex, unit), def().load);
    for (const p of prs) data.prs.push({ ex: W.ex, type: p.type, value: p.value, unit, date: set.date, previous: p.previous });
  }
  saveData();
  pl.result = { weight: W.weight, reps: count, rpe };
  const cmp = L.compareSet({ weight: W.weight, reps: count }, pl.prev);
  if (cmp?.k === 'up') S.improved++;
  const beaten = prs.filter((p) => p.previous != null && ['heaviest', 'e1rm', 'mostReps'].includes(p.type));
  if (beaten.length) {
    const top = beaten.find((p) => p.type === 'heaviest') || beaten[0];
    W.prBanner = `${def().name}: ${C.PR_TYPES[top.type]} ${C.PR_WEIGHT.has(top.type) ? `${C.fmt(Math.round(top.value * 10) / 10)} ${unit}` : `${top.value} reps`}`;
    S.prs.push(W.prBanner);
    say(`That's a new personal record. ${C.PR_TYPES[top.type]}.`, 1, 'pr');
  } else if (cmp) say(cmp.text, 1, 'cmp', cmp.k === 'same' ? 'detail' : 'standard');

  if (S.setIdx + 1 < S.plan.length) {
    S.setIdx++;
    const next = S.plan[S.setIdx];
    W.setType = next.type; W.target = next.reps; W.plates = Math.max(0, Math.round((next.weight - barWeight()) * 10) / 10); syncWeight();
    startRest(next.type === 'warmup' || pl.type === 'warmup' ? Math.min(60, settings.rest) : settings.rest);
  } else {
    W.mode = 'exdone';
    const nxt = S.list[S.idx + 1];
    say(nxt ? `That's the ${def().name.toLowerCase()} done. Up next, the ${C.EXERCISES[nxt].name.toLowerCase()}.` : "That's the last exercise done. Nice work.", 1, 'exdone');
  }
  renderPanel(); updateHUD(); publish(true);
}

function startRest(secs) {
  stopRest(); W.rest = secs; W.restTotal = secs; W.mode = 'rest';
  const next = S.plan[S.setIdx];
  say(`Nice work. Take ${secs >= 60 && secs % 60 === 0 ? `${secs / 60} minute${secs > 60 ? 's' : ''}` : `${secs} seconds`} to recover before your next set.`, 1, 'restStart', 'standard');
  restTimer = setInterval(() => {
    W.rest--;
    if (W.rest === 12 && next) say(L.reminderLine(next, settings.unit, def().name, false), 1, 'remind' + W.ex + S.setIdx);
    if (W.rest === 3) say('Three, two, one.', 0, 'rest3', 'standard');
    if (W.rest <= 0) { stopRest(); W.mode = 'idle'; say("Rest's over. Go when you're ready.", 1, 'restover', 'standard'); renderPanel(); }
    const r = $('#restLeft'); if (r) r.textContent = restText();
    const rb = $('#restBar'); if (rb && W.restTotal) rb.style.width = `${(1 - (W.rest ?? 0) / W.restTotal) * 100}%`;
    publish(true);
  }, 1000);
}
function stopRest() { clearInterval(restTimer); restTimer = null; W.rest = null; }
const restText = () => (W.rest == null ? 'Rest done' : `${Math.floor(W.rest / 60)}:${String(W.rest % 60).padStart(2, '0')}`);

function addSet() {
  const last = S.plan.filter((p) => p.type === 'working').at(-1) || S.plan.at(-1);
  S.plan.push({ no: S.plan.length + 1, type: 'working', prev: null, weight: last.result?.weight ?? last.weight, reps: last.result?.reps ?? last.reps, action: 'extra', note: 'Extra set' });
  loadSet(S.plan.length - 1);
}
/** Add an exercise to the workout in progress (from search, any time). */
function addToSession(ex, next = false) {
  if (S.list.includes(ex) && S.list.indexOf(ex) > S.idx) { toast(`${C.EXERCISES[ex].name} is already coming up.`); return; }
  if (next) S.list.splice(S.idx + 1, 0, ex); else S.list.push(ex);
  const sess = data.sessions.find((x) => x.id === S.id); if (sess) { sess.exercises = S.list.slice(); saveData(); }
  renderQueue(); renderPanel(); updateHUD();
  toast(`Added ${C.EXERCISES[ex].name} ${next ? 'as the next exercise' : 'to the end'}.`);
}
function nextExercise() {
  stopRest();
  if (S.idx + 1 < S.list.length) openExercise(S.idx + 1);
  else finishWorkout();
}

function finishWorkout() {
  stopRest(); cancelCountdown();
  const mine = data.sets.filter((s) => s.sessionId === S.id && (s.type || 'working') === 'working');
  const vol = mine.reduce((a, s) => a + C.toUnit(s.weight, s.unit, settings.unit) * s.sum.full, 0);
  const sess = data.sessions.find((x) => x.id === S.id);
  if (sess) { sess.done = true; sess.endedAt = new Date().toISOString(); sess.sets = mine.length; sess.volume = Math.round(vol); saveData(); }
  const done = [...new Set(mine.map((s) => s.ex))];
  const muscles = R.musclesFor(done.length ? done : S.list);
  const lower = muscles.some((m) => R.LOWER.includes(m)), upper = muscles.some((m) => R.UPPER.includes(m));
  const region = lower && upper ? 'full-body' : lower ? 'lower-body' : 'upper-body';
  const mins = Math.max(1, Math.round((Date.now() - S.startedAt) / 60000));
  let line = `Your workout is complete. ${mine.length} working sets in ${mins} minutes.`;
  if (S.improved) line += ` You beat last time on ${S.improved} set${S.improved > 1 ? 's' : ''}.`;
  if (S.prs.length) line += S.prs.length === 1 ? ' And a new personal record.' : ` And ${S.prs.length} new personal records.`;
  line += ` We'll finish with a short ${region} stretching routine.`;
  say(line, 1, 'wdone');
  W.mode = 'finished'; renderPanel(); publish(true);
  closeSessionCamera();
  sheet('Workout complete', (el, close) => {
    el.innerHTML = `<div class="stats3"><div><b>${mine.length}</b><span>working sets</span></div><div><b>${Math.round(vol).toLocaleString()}</b><span>${settings.unit} lifted</span></div><div><b>${mins}</b><span>minutes</span></div></div>
      ${S.prs.map((p) => `<div class="pr-line">New record · ${esc(p)}</div>`).join('')}
      ${S.improved ? `<p class="acc">You beat last time on ${S.improved} set${S.improved > 1 ? 's' : ''}.</p>` : ''}
      <p class="sub">${esc(Nut.postWorkoutHint())}</p>
      <div class="sheet-foot col"><button class="btn wide" id="wdStretch">Start ${region} stretch</button><button class="btn ghost wide" id="wdSkip">Skip for today</button></div>`;
    $('#wdStretch', el).onclick = () => { close(); Rec.playRecommendedStretch(muscles, () => { if (sess) { sess.stretch = true; saveData(); } show('home'); }); };
    $('#wdSkip', el).onclick = () => { close(); show('home'); };
  }, { onClose: () => { if (current === 'session') show('home'); } });
}
function closeSessionCamera() {
  W.stream?.getTracks().forEach((t) => t.stop()); W.stream = null; cam.srcObject = null;
  allowSleep('session');
}
function endWorkoutEarly() {
  if (W.mode === 'lifting') { endSet(); return; }
  if (data.sets.some((s) => s.sessionId === S.id)) { finishWorkout(); return; }
  cancelCountdown(); stopRest(); coach.stop(); closeSessionCamera();
  data.sessions = data.sessions.filter((x) => x.id !== S.id); saveData();
  W.mode = 'idle'; publish(true); show('home');
}

// =====================================================================================
// Session rendering
// =====================================================================================
function drawOverlay(f) {
  const dpr = window.devicePixelRatio || 1, w = overlay.clientWidth, h = overlay.clientHeight;
  if (overlay.width !== Math.round(w * dpr)) { overlay.width = Math.round(w * dpr); overlay.height = Math.round(h * dpr); }
  const g = overlay.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h);
  if (!f || !cam.videoWidth) return;
  const vw = cam.videoWidth, vh = cam.videoHeight, s = Math.max(w / vw, h / vh), dx = (w - vw * s) / 2, dy = (h - vh * s) / 2;
  drawSkeleton(g, (i) => { const p = C.pt(f, i); return p && [dx + p.x * vw * s, dy + p.y * vh * s]; }, COLORS[formStatus()], 5);
}
export function drawSkeleton(g, P, color, width) {
  g.lineCap = 'round'; g.lineWidth = width; g.strokeStyle = color; g.shadowColor = color; g.shadowBlur = width * 2;
  for (const [a, b] of C.BONES) { const p = P(a), q = P(b); if (p && q) { g.beginPath(); g.moveTo(...p); g.lineTo(...q); g.stroke(); } }
  g.shadowBlur = 0; g.fillStyle = '#fff';
  for (const i of C.SKELETON_POINTS) { const p = P(i); if (p) { g.beginPath(); g.arc(p[0], p[1], width * 0.9, 0, 7); g.fill(); } }
}
const togoText = (r) => (r > 1 ? `${r} to go` : r === 1 ? 'Last one' : r === 0 ? 'Target hit' : `+${-r} bonus`);
const workingNo = (k) => S.plan.slice(0, k + 1).filter((x) => x.type === 'working').length;
function updateHUD() {
  const lifting = W.mode === 'lifting';
  $('#hudLive').hidden = !lifting;
  const pl = S.plan[S.setIdx], totalW = S.plan.filter((p) => p.type === 'working').length;
  $('#wSub').textContent = `Exercise ${S.idx + 1} of ${S.list.length}${pl ? ` · ${pl.type === 'warmup' ? 'Warm-up set' : pl.type === 'drop' ? 'Drop set' : `Set ${workingNo(S.setIdx)} of ${totalW}`}` : ''}`;
  const ab = $('#alertBox'); ab.hidden = !W.alert;
  if (W.alert) { ab.textContent = W.alert.message; ab.className = 'alertbox' + (W.alert.sev === 2 ? '' : ' w'); }
  if (!lifting) return;
  const st = formStatus(), c = W.counter, pill = $('#statusPill');
  pill.className = 'pill ' + st; pill.textContent = st === 'good' ? 'Form looks good' : st === 'warning' ? 'Watch your form' : 'Fix your form now';
  const issues = W.active.map((k) => `<div class="issue ${C.ISSUES[k][2] === 2 ? 'd' : 'w'}">${esc(C.ISSUES[k][0])}</div>`).join('');
  if ($('#issueList').innerHTML !== issues) $('#issueList').innerHTML = issues;
  const cl = $('#coachLine'); cl.hidden = !W.coach; if (W.coach) cl.textContent = `“${W.coach}”`;
  $('#ringArc').style.strokeDashoffset = 276.5 * (1 - c.progress); $('#ringArc').style.stroke = COLORS[st];
  $('#repNum').textContent = c.full; $('#repOf').textContent = `of ${W.target}`; $('#togo').textContent = togoText(W.target - c.full);
  $('#partials').textContent = c.partial ? `${c.partial} partial (not counted)` : '';
  const lq = W.reps.filter((r) => r.full).at(-1)?.quality, lqEl = $('#lastQ');
  lqEl.textContent = lq != null ? `Last rep ${Math.round(lq * 100)}%` : ''; lqEl.style.color = qColor(lq);
}

const loadLabel = () => { const u = settings.unit, l = def().load; return l === 'plates' ? `Plates (${u})` : l === 'stack' ? `Stack (${u})` : `Added (${u})`; };
const stepper = (id, title, value) => `<div class="stepper"><div class="t">${title}</div><div class="c"><button data-step="${id}" data-d="-1" aria-label="Less ${title}">−</button><span class="v">${value}</span><button data-step="${id}" data-d="1" aria-label="More ${title}">+</button></div></div>`;
function setTable() {
  const rows = S.plan.map((p, i) => {
    const cur = i === S.setIdx && !['exdone', 'finished'].includes(W.mode);
    const lab = p.type === 'warmup' ? 'W' : p.type === 'drop' ? 'D' : workingNo(i);
    const prev = p.prev ? `${p.prev.weight > 0 ? `${C.fmt(p.prev.weight)} × ` : ''}${p.prev.reps}` : '—';
    const today = p.result ? `<b class="${p.result.reps >= (p.prev?.reps ?? 0) ? 'acc' : ''}">${p.result.weight > 0 ? `${C.fmt(p.result.weight)} × ` : ''}${p.result.reps} ✓</b>` : `${p.weight > 0 ? `${C.fmt(p.weight)} × ` : ''}${p.reps}`;
    return `<div class="sr ${cur ? 'cur' : ''} ${p.result ? 'done' : ''}" role="row"><span class="tag ${p.type}">${lab}</span><span>${prev}</span><span>${today}</span></div>`;
  }).join('');
  const when = S.prev ? `Last time: ${new Date(S.prev.date).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })} · ${settings.unit}` : 'No history for this exercise yet.';
  return `<div class="settable" role="table" aria-label="Sets: last time and today"><div class="sr sh" role="row"><span>Set</span><span>Last time</span><span>Today</span></div>${rows}<div class="sub small">${when}</div></div>`;
}
function renderPanel() {
  const p = $('#panel'); if (!S.plan.length) { p.innerHTML = ''; return; }
  const e = def(), pl = S.plan[S.setIdx];
  if (W.mode === 'lifting') { p.innerHTML = '<button class="btn red wide" data-act="end">End set</button>'; return; }
  if (W.mode === 'countdown') { p.innerHTML = W.preWarn.map((w) => `<div class="prewarn">${esc(w.message)}</div>`).join('') + '<button class="btn ghost wide" data-act="cancel">Cancel</button>'; return; }
  if (W.mode === 'finished') { p.innerHTML = '<p class="sub">Workout complete.</p>'; return; }
  if (W.mode === 'rate') {
    p.innerHTML = `<div class="rowbetween"><b>${W.rateFromCamera ? 'Counted by camera' : 'Reps done'}</b><span class="sub">${esc(loadText())}</span></div>
      ${stepper('rr', 'Reps', W.rateReps)}
      <div class="lbl">How did that feel?</div>
      <div class="rpe">${Object.entries(L.RPE).map(([k, [t, d]]) => `<button data-rpe="${k}"><b>${t}</b><span>${d}</span></button>`).join('')}</div>`;
    return;
  }
  if (W.mode === 'rest') {
    const nx = S.plan[S.setIdx];
    p.innerHTML = `<div class="rowbetween"><b>Rest</b><span id="restLeft" class="rest">${restText()}</span></div><div class="mbar"><i id="restBar" style="width:0%"></i></div>
      <div class="sub">Next: ${nx.type === 'warmup' ? 'warm-up set' : nx.type === 'drop' ? 'drop set' : `set ${workingNo(S.setIdx)}`} · ${esc(loadText(nx.weight))} × ${nx.reps}${nx.prev ? ` · last time ${nx.prev.weight > 0 ? `${C.fmt(nx.prev.weight)} × ` : ''}${nx.prev.reps}` : ''}</div>
      <div class="row2"><button class="btn ghost" data-act="rest+">+30 s</button><button class="btn" data-act="skiprest">Next set now</button></div>`;
    return;
  }
  if (W.mode === 'exdone') {
    const nxt = S.list[S.idx + 1];
    p.innerHTML = `${setTable()}<div class="row2"><button class="btn ghost" data-act="addset">Add a set</button><button class="btn" data-act="nextex">${nxt ? `Next: ${esc(C.EXERCISES[nxt].name)}` : 'Finish workout'}</button></div>`;
    return;
  }
  const camReady = S.camOn && W.stream;
  const frame = !camReady ? '' : W.inFrame ? '<div class="frame-msg ok">You\'re in frame.</div>' : `<div class="frame-msg">${W.visible ? 'Step back so your whole body is in frame.' : esc(e.tip)}</div>`;
  p.innerHTML = `${setTable()}
    ${pl?.note && pl.action !== 'warmup' ? `<div class="hint small">${esc(pl.note)}</div>` : ''}
    ${frame}
    <div class="steppers">${stepper('w', loadLabel(), e.load === 'added' && W.plates === 0 ? 'None' : C.fmt(W.plates))}${stepper('r', 'Reps', W.target)}</div>
    ${e.load === 'plates' ? `<div class="sub small">Total ${C.fmt(W.weight)} ${settings.unit} with the ${e.group === 'smith' ? 'Smith bar' : 'barbell'} (${C.fmt(barWeight())}).</div>` : ''}
    <div class="row3">
      <button class="btn ghost mic" data-act="mic" aria-label="Say the weight">${ICON.mic}<span>Say weight</span></button>
      ${pl?.prev ? '<button class="btn ghost" data-act="uselast">Use last</button>' : ''}
      <button class="btn ghost" data-act="type" aria-label="Set type">${pl?.type === 'warmup' ? 'Warm-up' : pl?.type === 'drop' ? 'Drop set' : 'Working'}</button>
    </div>
    <div class="row2">${camReady ? '<button class="btn ghost" data-act="manual">Log by hand</button><button class="btn" data-act="start">Start set</button>' : '<button class="btn wide" data-act="manual">Log this set</button>'}</div>
    <button class="linkbtn" data-act="skipex">${S.list[S.idx + 1] ? 'Skip to next exercise' : 'Finish workout'}</button>`;
}
$('#panel').addEventListener('click', (ev) => {
  const b = ev.target.closest('button'); if (!b) return;
  if (b.dataset.step) {
    const d = +b.dataset.d;
    if (b.dataset.step === 'w') { W.plates = Math.max(0, Math.round((W.plates + d * C.increment(settings.unit, false, def().load)) * 10) / 10); syncWeight(); }
    else if (b.dataset.step === 'r') W.target = Math.min(50, Math.max(1, W.target + d));
    else if (b.dataset.step === 'rr') W.rateReps = Math.min(99, Math.max(0, W.rateReps + d));
    const pl = S.plan[S.setIdx]; if (pl && !pl.result && b.dataset.step !== 'rr') { pl.weight = W.weight; pl.reps = W.target; }
    renderPanel(); updateHUD(); return;
  }
  if (b.dataset.rpe) { saveSet(b.dataset.rpe); return; }
  const act = b.dataset.act, pl = S.plan[S.setIdx];
  if (act === 'start') beginSet();
  else if (act === 'end') endSet();
  else if (act === 'cancel') cancelCountdown();
  else if (act === 'manual') manualLog();
  else if (act === 'mic') dictateWeight(b);
  else if (act === 'uselast' && pl?.prev) { W.plates = Math.max(0, pl.prev.weight - barWeight()); syncWeight(); W.target = pl.prev.reps; pl.weight = W.weight; pl.reps = W.target; renderPanel(); toast("Using last time's weight and reps."); }
  else if (act === 'type' && pl) { const order = ['working', 'warmup', 'drop']; pl.type = order[(order.indexOf(pl.type) + 1) % 3]; W.setType = pl.type; renderPanel(); updateHUD(); }
  else if (act === 'skiprest') { stopRest(); W.mode = 'idle'; renderPanel(); if (S.camOn && W.stream && landmarker) beginSet(); }
  else if (act === 'rest+') { W.rest += 30; W.restTotal += 30; }
  else if (act === 'addset') addSet();
  else if (act === 'nextex' || act === 'skipex') nextExercise();
});

/** Voice: "forty kilos", "plates sixty", "stack twenty five", "eighty for eight reps", "bodyweight". */
function dictateWeight(btn) {
  if (!canListen()) { toast('Voice input needs Safari with Siri & Dictation turned on.'); return; }
  coach.stop();
  const label = btn.querySelector('span');
  btn.classList.add('listening'); label.textContent = 'Listening…';
  const stop = listen({
    onText: (txt, final) => {
      if (!final) { label.textContent = txt || 'Listening…'; return; }
      btn.classList.remove('listening');
      const r = parseWeight(txt || '');
      if (!r || (r.value == null && r.reps == null && !r.bodyweight)) { label.textContent = 'Say weight'; toast(txt ? `Didn't catch a weight in "${txt}".` : "Didn't hear anything. Try again."); return; }
      const e = def();
      if (r.bodyweight) W.plates = 0;
      else if (r.value != null) {
        const v = r.unit && r.unit !== settings.unit ? Math.round(C.toUnit(r.value, r.unit, settings.unit) * 2) / 2 : r.value;
        W.plates = e.load === 'plates' && r.total ? Math.max(0, v - barWeight()) : v;
      }
      if (r.reps) W.target = r.reps;
      syncWeight();
      const pl = S.plan[S.setIdx]; if (pl && !pl.result) { pl.weight = W.weight; pl.reps = W.target; }
      renderPanel(); updateHUD(); publish(true);
      say(e.load === 'plates' ? `Got it. ${C.fmt(W.plates)} on the bar, ${C.fmt(W.weight)} ${unitWord()} total.` : `Got it. ${loadText()}.`, 1, 'gotweight');
    },
    onError: (err) => { btn.classList.remove('listening'); label.textContent = 'Say weight'; toast(err === 'not-allowed' || err === 'service-not-allowed' ? 'Allow the microphone and Speech Recognition for Safari to use voice.' : 'Voice input stopped. Try again.'); },
  });
  setTimeout(stop, 7000);
}

$('#closeWorkout').addEventListener('click', endWorkoutEarly);
$('#flipCam').innerHTML = ICON.flip;
$('#flipCam').addEventListener('click', async () => { W.facing = W.facing === 'user' ? 'environment' : 'user'; if (S.camOn) { await startCamera(); if (W.stream && landmarker) $('#loading').hidden = true; } });
$('#noCamera').addEventListener('click', () => { S.camOn = false; closeSessionCamera(); $('#loading').hidden = true; renderPanel(); });

// =====================================================================================
// Live snapshot → TV (PeerJS / WebRTC). The TV icon shows connecting / connected state.
// =====================================================================================
function snapshot() {
  const c = W.counter, f = W.frame, inSession = current === 'session' && S.plan.length;
  return {
    brand: 'Ritual', ex: inSession ? def().name : 'Ritual', meta: inSession ? `${loadText()} · ${W.setType === 'warmup' ? 'Warm-up' : W.setType === 'drop' ? 'Drop set' : `Set ${workingNo(S.setIdx)}`}` : '',
    mode: inSession ? W.mode : 'idle', countdown: W.countdown, reps: c?.full ?? 0, target: W.target, partials: c?.partial ?? 0,
    progress: W.mode === 'lifting' ? +(c?.progress ?? 0).toFixed(3) : 0, q: W.reps.filter((r) => r.full && r.quality != null).at(-1)?.quality ?? null, status: formStatus(),
    issues: W.active.map((k) => C.ISSUES[k][0]), alert: W.alert?.message ?? null, coach: W.coach, rest: W.rest, pr: W.prBanner,
    summary: W.mode === 'rest' ? 'Recover before the next set' : null, mirror: W.facing === 'user', aspect: cam.videoWidth && cam.videoHeight ? +(cam.videoWidth / cam.videoHeight).toFixed(3) : 0.5625,
    skel: f ? C.SKELETON_POINTS.map((i) => { const p = C.pt(f, i); return p ? [i, +p.x.toFixed(3), +p.y.toFixed(3)] : null; }).filter(Boolean) : [],
  };
}
function publish(force = false) { live.send(snapshot, force); }
const live = {
  peer: null, conns: new Map(), calls: new Map(), stream: null, last: 0, status: 'off', tries: 0,
  start() {
    if (this.peer || !window.Peer) { renderTvButtons(); return; }
    this.status = 'connecting'; renderTvButtons();
    this.peer = new Peer(PEER_PREFIX + settings.code, { debug: 0 });
    this.peer.on('open', () => { this.status = 'ready'; this.tries = 0; renderTvButtons(); });
    this.peer.on('connection', (conn) => {
      conn.on('open', () => { this.conns.set(conn.peer, conn); conn.send(snapshot()); this.call(conn.peer); renderTvButtons(); toast('TV connected'); });
      const drop = () => { this.conns.delete(conn.peer); this.calls.get(conn.peer)?.close(); this.calls.delete(conn.peer); renderTvButtons(); };
      conn.on('close', drop); conn.on('error', drop);
    });
    this.peer.on('disconnected', () => { this.status = 'connecting'; renderTvButtons(); try { this.peer.reconnect(); } catch {} });
    this.peer.on('error', (e) => {
      if (e.type === 'unavailable-id' && this.tries < 6) { this.tries++; this.peer.destroy(); this.peer = null; this.status = 'connecting'; setTimeout(() => this.start(), 2500); }
      else if (e.type !== 'peer-unavailable') { this.status = 'error'; renderTvButtons(); }
    });
  },
  call(pid) { if (!this.stream || !this.peer) return; this.calls.get(pid)?.close(); try { this.calls.set(pid, this.peer.call(pid, this.stream)); } catch {} },
  setStream(s) { this.stream = s; for (const pid of this.conns.keys()) this.call(pid); },
  send(make, force) {
    if (!this.conns.size) return;
    const now = performance.now(); if (!force && now - this.last < 80) return; this.last = now;
    const snap = make(); for (const c of this.conns.values()) if (c.open) try { c.send(snap); } catch {}
  },
};
const tvURL = () => `${location.origin}${location.pathname}?tv=${settings.code}`;
function tvState() {
  const n = live.conns.size;
  return n ? ['on', `TV display: connected (${n} screen${n > 1 ? 's' : ''})`] : live.status === 'connecting' ? ['connecting', 'TV display: connecting'] : live.status === 'error' ? ['error', 'TV display: connection problem'] : ['off', 'TV display: not connected'];
}
function renderTvButtons() {
  for (const b of $$('[data-search]')) if (!b.innerHTML) b.innerHTML = ICON.search;
  const [st, label] = tvState(), n = live.conns.size;
  for (const b of $$('[data-tv]')) {
    b.className = `${b.closest('.hud-top') ? 'round ' : ''}tvbtn ${st}`;
    b.innerHTML = `${ICON.tv}<i class="dot"></i>${n > 1 ? `<em>${n}</em>` : ''}`;
    b.setAttribute('aria-label', label); b.title = label;
  }
  const s = $('#tvStatusText'); if (s) s.textContent = { on: `Connected to ${n} screen${n > 1 ? 's' : ''}.`, connecting: 'Connecting to the live service…', error: "Couldn't reach the live service. Check your connection.", off: 'Not connected.' }[st] + (st === 'off' && live.status === 'ready' ? ' Waiting for a screen.' : '');
}
function openTvSheet() {
  live.start();
  sheet('Show on TV', (el) => {
    el.innerHTML = `<p class="sub">On a smart TV, laptop or tablet browser, open this link. It shows your live camera, reps, countdown, form and safety alerts.</p>
      <div class="tvlink">${esc(tvURL())}</div>
      <p class="sub">Or open the Ritual site on the TV and type the code <b class="code">${esc(settings.code)}</b></p>
      <div id="qr" class="qr"></div>
      <p id="tvStatusText" class="sub"></p>
      <div class="row2"><button class="btn ghost" id="copyLink">Copy link</button><button class="btn ghost" id="newCode">New code</button></div>
      <p class="sub small">Apple TV or AirPlay TV: open Control Center on your iPhone, tap Screen Mirroring and pick your TV.</p>`;
    if (window.qrcode) { const q = qrcode(0, 'M'); q.addData(tvURL()); q.make(); $('#qr', el).innerHTML = q.createSvgTag({ cellSize: 4, margin: 0 }); }
    $('#copyLink', el).onclick = async (e) => { try { await navigator.clipboard.writeText(tvURL()); e.target.textContent = 'Copied'; } catch { e.target.textContent = 'Select the link above'; } };
    $('#newCode', el).onclick = () => { live.peer?.destroy(); live.peer = null; live.conns.clear(); settings.code = Array.from({ length: 5 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[Math.floor(Math.random() * 32)]).join(''); saveSettings(); openTvSheet(); };
    renderTvButtons();
  });
}
document.addEventListener('click', (e) => { if (e.target.closest('[data-tv]')) openTvSheet(); else if (e.target.closest('[data-search]')) { coach.unlock(); openSearch(ctx); } });

// =====================================================================================
// Home & Workout tabs
// =====================================================================================
const PICTO = {
  squat: 'M30 8a4 4 0 1 0 .1 0M30 16l-6 14 10 4-4 14M24 30l-10 2M16 22h28', bench: 'M8 44h44M14 36a4 4 0 1 0 .1 0M18 38h22l6 8M24 38l2-12M32 38l2-12M18 26h24',
  press: 'M30 12a4 4 0 1 0 .1 0M30 20v16l-4 16M30 36l4 16M30 22l-8-4v-12M30 22l8-4v-12M16 6h28', hinge: 'M44 14a4 4 0 1 0 .1 0M40 20l-18 8 10 6-2 16M22 28l-2 10M18 46h28M32 34l0 12',
  row: 'M46 16a4 4 0 1 0 .1 0M42 21l-20 8 8 6v15M22 29l-4 12M34 25l-4 10 8 2M28 37h16', lunge: 'M28 6a4 4 0 1 0 .1 0M28 14v18l12 4 0 14M28 32l-12 6-2 12',
  thrust: 'M6 46h48M12 34a4 4 0 1 0 .1 0M16 36l14-10 10 4 4 16M26 30v-6M20 24h20', curl: 'M30 6a4 4 0 1 0 .1 0M30 14v18l-4 18M30 32l4 18M30 18l-6 10 4-10M38 20l-4 8M22 26h8',
  pushdown: 'M38 4v20M30 10a4 4 0 1 0 .1 0M30 18v16l-4 16M30 34l4 16M30 20l-4 8 10 4M36 32h6', pull: 'M10 8h40M22 8l4 12M38 8l-4 12M30 24a4 4 0 1 0 .1 0M30 30v12l-4 12M30 42l4 12M26 20l4 6 4-6',
  fly: 'M30 10a4 4 0 1 0 .1 0M30 18v20l-5 14M30 38l5 14M30 22l-14 2M30 22l14 2M8 12l8 12M52 12l-8 12', raise: 'M30 10a4 4 0 1 0 .1 0M30 18v20l-5 14M30 38l5 14M30 22l-16-4M30 22l16-4M10 32l4-14M50 32l-4-14',
  dip: 'M10 24h14M36 24h14M30 10a4 4 0 1 0 .1 0M30 18v16l-6 4v12M24 24l6 2 6-2', pushup: 'M8 30a4 4 0 1 0 .1 0M12 31l24 3 14 2M14 32v12M36 34v10',
};
const exIcon = (k) => `<svg viewBox="0 0 60 60" fill="none" stroke="#3ddc84" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${PICTO[C.EXERCISES[k].icon]}"/></svg>`;
function exCard(k) {
  const e = C.EXERCISES[k], prev = L.previousSession(data.sets, k);
  const fw = prev?.sets.find((s) => (s.type || 'working') === 'working');
  const line = fw ? `Last: ${fw.weight > 0 ? `${C.fmt(Math.round(C.toUnit(fw.weight, fw.unit, settings.unit) * 10) / 10)} × ` : ''}${fw.sum.full}` : e.view === 'side' ? 'Camera side-on' : 'Face the camera';
  return `<button class="ex" data-ex="${k}">${exIcon(k)}<span class="n">${esc(e.name)}</span><span class="d">${esc(line)}</span></button>`;
}
function renderHome() {
  const h = new Date().getHours();
  $('#homeGreeting').textContent = `${h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'} · ${new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}`;
  const today = new Date().toDateString();
  const todaysSets = data.sets.filter((s) => new Date(s.date).toDateString() === today && (s.type || 'working') === 'working');
  const lastSess = [...data.sessions].reverse().find((s) => s.done);
  const recent = [...new Set(data.sets.slice().reverse().map((s) => s.ex))].filter((k) => C.EXERCISES[k]).slice(0, 4);
  const routinesToday = data.routinesDone.filter((r) => new Date(r.date).toDateString() === today);
  const standalone = navigator.standalone || matchMedia('(display-mode: standalone)').matches;
  $('#homeBody').innerHTML = `
    <div class="card">
      <div class="rowbetween"><h3>Training</h3><span class="sub">${todaysSets.length ? `${todaysSets.length} working sets today` : 'Not yet today'}</span></div>
      ${lastSess ? `<p class="sub">Last workout ${new Date(lastSess.date).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}: ${esc(lastSess.exercises.map((k) => C.EXERCISES[k]?.name).filter(Boolean).slice(0, 3).join(', '))}${lastSess.exercises.length > 3 ? '…' : ''}</p>` : '<p class="sub">Tap Start to plan your first workout.</p>'}
      <div class="row2"><button class="btn ghost" data-go="warmup">Warm-up</button><button class="btn ghost" data-go="stretch">Stretch</button></div>
      ${routinesToday.length ? `<p class="sub small">${routinesToday.length} recovery routine${routinesToday.length > 1 ? 's' : ''} done today.</p>` : ''}
    </div>
    ${Nut.homeCard()}
    ${recent.length ? `<h2 class="label">Recent exercises</h2><div class="grid">${recent.map(exCard).join('')}</div>` : ''}
    ${!standalone && /iPhone|iPad/.test(navigator.userAgent) ? '<div class="hint"><b>Install Ritual:</b> tap Share in Safari, then Add to Home Screen. Installed, iOS keeps your data from being cleared.</div>' : ''}`;
}
function renderWorkoutTab() {
  const custom = data.customRoutines;
  $('#workoutBody').innerHTML = `
    <button class="bigaction" data-go="plan"><span class="ic">${ICON.play}</span><span><b>Plan today's workout</b><span class="sub">Pick a muscle group and up to 10 exercises</span></span></button>
    <h2 class="label">Warm-up & recovery</h2>
    <div class="grid">
      <button class="ex tall" data-go="warmup"><span class="n">Warm-up</span><span class="d">Light cardio and mobility for the muscles you train</span></button>
      <button class="ex tall" data-go="stretch"><span class="n">Stretch & cool-down</span><span class="d">Static stretches for what you trained</span></button>
      <button class="ex tall" data-go="breath"><span class="n">Breathing</span><span class="d">Box breathing or slow recovery breaths</span></button>
      <button class="ex tall" data-go="custom"><span class="n">Build a routine</span><span class="d">Choose muscles, time and difficulty</span></button>
    </div>
    ${custom.length ? `<h2 class="label">Your routines</h2><div class="list">${custom.map((r) => `<button class="lrow" data-routine="${esc(r.id)}"><b>${esc(r.name)}</b><span class="sub">${r.items.length} moves · ${Math.max(1, Math.round(R.routineSeconds(r.items) / 60))} min</span></button>`).join('')}</div>` : ''}
    ${Object.entries(C.GROUPS).map(([g, title]) => `<h2 class="label">${title}</h2><div class="grid">${Object.keys(C.EXERCISES).filter((k) => C.EXERCISES[k].group === g).map(exCard).join('')}</div>`).join('')}`;
}
document.addEventListener('click', (e) => {
  const go = e.target.closest('[data-go]'), ex = e.target.closest('[data-ex]'), rt = e.target.closest('[data-routine]');
  if (go) {
    const g = go.dataset.go, recentMuscles = R.musclesFor(data.sets.slice(-12).map((s) => s.ex));
    if (g === 'plan') openPlanner();
    else if (g === 'warmup') Rec.openBuilder('warmup', recentMuscles);
    else if (g === 'stretch') Rec.openBuilder('stretch', recentMuscles);
    else if (g === 'breath') Rec.openBreathing();
    else if (g === 'custom') Rec.openBuilder('custom', []);
    else if (g === 'nutrition') show('nutrition');
  } else if (ex && (current === 'home' || current === 'workout')) { coach.unlock(); startPlannedWorkout([ex.dataset.ex]); }
  else if (rt) { const r = data.customRoutines.find((x) => x.id === rt.dataset.routine); if (r) Rec.play(r, null); }
});
$('#fab').innerHTML = `<span class="ic">${ICON.play}</span>Start`;
$('#fab').addEventListener('click', () => { coach.unlock(); openPlanner(); });

// =====================================================================================
// Navigation
// =====================================================================================
let current = 'home';
function show(view) {
  if (current === 'session' && view !== 'session') { closeSessionCamera(); stopRest(); cancelCountdown(); }
  current = view;
  $$('.view').forEach((v) => { v.hidden = v.id !== view; });
  $('#tabs').hidden = ['session', 'routine', 'tv'].includes(view);
  $$('#tabs button').forEach((b) => b.classList.toggle('on', b.dataset.view === view));
  if (view === 'home') renderHome();
  if (view === 'workout') renderWorkoutTab();
  if (view === 'nutrition') Nut.render();
  if (view === 'progress') Prog.render();
  if (view === 'profile') Prof.render();
  renderTvButtons();
  window.scrollTo(0, 0);
}
$('#tabs').addEventListener('click', (e) => { const b = e.target.closest('[data-view]'); if (b) show(b.dataset.view); });

// =====================================================================================
// TV viewer mode (this page opened on a TV/laptop with ?tv=CODE)
// =====================================================================================
function startTV(code) {
  show('tv');
  if (!code) { $('#tvJoin').hidden = false; $('#tvCodeInput').focus(); return; }
  $('#tvJoin').hidden = true;
  const conn$ = $('#tvConn'), video = $('#tvVideo'), canvas = $('#tvCanvas');
  let snap = null, prShown = null, prTimer;
  const wait = () => { if (window.Peer) go(); else setTimeout(wait, 200); }; wait();
  function go() {
    const peer = new Peer({ debug: 0 }); let retry;
    const connect = () => {
      clearTimeout(retry);
      const conn = peer.connect(PEER_PREFIX + code.toUpperCase(), { serialization: 'json' });
      conn.on('open', () => { conn$.textContent = '● live'; });
      conn.on('data', (d) => { snap = d; renderTV(d); });
      conn.on('close', () => { conn$.textContent = 'reconnecting…'; retry = setTimeout(connect, 2000); });
    };
    peer.on('open', connect);
    peer.on('call', (call) => { call.answer(); call.on('stream', (s) => { video.srcObject = s; video.play().catch(() => {}); }); });
    peer.on('error', (e) => { if (e.type === 'peer-unavailable') { conn$.textContent = `Phone not found. Open Ritual on your phone (code ${code}).`; retry = setTimeout(connect, 3000); } else conn$.textContent = 'connection problem, retrying…'; });
    peer.on('disconnected', () => { try { peer.reconnect(); } catch {} });
  }
  (function draw() {
    requestAnimationFrame(draw);
    const dpr = window.devicePixelRatio || 1, w = canvas.clientWidth, h = canvas.clientHeight;
    if (canvas.width !== Math.round(w * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
    const g = canvas.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h);
    if (!snap?.skel?.length) return;
    const ar = video.videoWidth ? video.videoWidth / video.videoHeight : snap.aspect || 0.5625;
    const fw = Math.min(w, h * ar), fh = fw / ar, ox = (w - fw) / 2, oy = (h - fh) / 2, map = {};
    for (const [i, x, y] of snap.skel) map[i] = [ox + (snap.mirror ? 1 - x : x) * fw, oy + y * fh];
    drawSkeleton(g, (i) => map[i], COLORS[snap.status] || COLORS.good, Math.max(4, w / 110));
  })();
  function renderTV(d) {
    video.classList.toggle('mirror', !!d.mirror);
    $('#tvEx').textContent = d.ex; $('#tvMeta').textContent = d.meta;
    $('#tvReps').textContent = d.reps; $('#tvOf').textContent = d.target ? `of ${d.target}` : '';
    $('#tvArc').style.strokeDashoffset = 276.5 * (1 - d.progress); $('#tvArc').style.stroke = COLORS[d.status];
    let togo = 'Get set', sub = '';
    if (d.mode === 'lifting') togo = togoText(d.target - d.reps);
    else if (d.mode === 'countdown') togo = d.countdown ? String(d.countdown) : 'Get ready';
    else if (d.mode === 'rest') { togo = 'Rest'; sub = d.summary || ''; }
    else if (d.mode === 'rate') togo = 'Set done';
    else if (d.mode === 'exdone' || d.mode === 'finished') togo = d.mode === 'finished' ? 'Workout complete' : 'Exercise done';
    if (d.mode === 'lifting' && d.partials) sub = `${d.partials} partial rep${d.partials > 1 ? 's' : ''} not counted`;
    $('#tvTogo').textContent = togo; $('#tvSub').textContent = sub;
    const st = $('#tvStatus'); st.className = `pill ${d.status} tv-pill`; st.textContent = d.status === 'good' ? 'Form looks good' : d.status === 'warning' ? 'Watch your form' : 'Fix your form now';
    $('#tvIssues').textContent = d.issues.join(' · '); $('#tvCoach').textContent = d.coach ? `“${d.coach}”` : '';
    $('#tvRest').textContent = d.rest != null ? `Rest ${Math.floor(d.rest / 60)}:${String(d.rest % 60).padStart(2, '0')}` : '';
    const q = $('#tvQ'); q.style.width = d.q != null ? `${Math.round(d.q * 100)}%` : '0'; if (d.q != null) q.style.background = qColor(d.q);
    $('#tvAlert').hidden = !d.alert; if (d.alert) $('#tvAlert').textContent = d.alert;
    if (d.pr && d.pr !== prShown) { prShown = d.pr; const pr = $('#tvPR'); pr.innerHTML = `NEW RECORD<small>${esc(d.pr)}</small>`; pr.hidden = false; clearTimeout(prTimer); prTimer = setTimeout(() => { pr.hidden = true; }, 5000); }
  }
}
$('#tvJoin').addEventListener('submit', (e) => { e.preventDefault(); const code = $('#tvCodeInput').value.trim().toUpperCase(); if (code.length === 5) location.search = `?tv=${code}`; });

// =====================================================================================
// Boot
// =====================================================================================
Nut.init(ctx); Prog.init(ctx); Prof.init(ctx); Rec.init(ctx);
const params = new URLSearchParams(location.search);
if (params.has('tv') || location.hash === '#tv') startTV(params.get('tv'));
else {
  show('home');
  try { if (localStorage.getItem('ritual.migratedFrom') === 'repvision' && !localStorage.getItem('ritual.migrateNoted')) { toast('RepVision is now Ritual. Your history and records came with you.'); localStorage.setItem('ritual.migrateNoted', '1'); } } catch {}
}
setTimeout(() => $('#splash')?.classList.add('gone'), 350);
if ('speechSynthesis' in window) speechSynthesis.onvoiceschanged = () => Prof.voicesChanged?.();
// Test hook for automated checks with synthetic poses.
window.__ritual = { W, S, handleFrame, beginSet, endSet, saveSet, show, data: () => data, startPlannedWorkout, openExercise, enterSession };
