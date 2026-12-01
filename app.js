// RepVision web app: camera → MediaPipe pose → reps/form/safety → voice, screens, storage, live TV link.
import * as C from './core.js';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const MP = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14';
const MODELS = {
  lite: 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task',
  full: 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task',
};
const PEER_PREFIX = 'repvision-live-';
const COLORS = { good: '#3ddc84', warning: '#ffb020', danger: '#ff4d4f' };
const qColor = (q) => q > 0.8 ? COLORS.good : q > 0.55 ? COLORS.warning : COLORS.danger;

// ---------- Storage (this phone only) ----------
const store = {
  get(k, d) { try { const v = localStorage.getItem('rv.' + k); return v ? JSON.parse(v) : d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem('rv.' + k, JSON.stringify(v)); return true; } catch { return false; } },
};
const genCode = () => Array.from({ length: 5 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[Math.floor(Math.random() * 32)]).join('');
// Bar weights: the SX2's Smith bar is counterbalanced (MAXUM lists its effective weight as 8.6 lb); a standard barbell is 20 kg / 45 lb.
const settings = Object.assign({ unit: 'kg', voice: true, style: 'hype', rest: 120, model: 'lite', code: genCode(),
  smithBar: { kg: 3.9, lb: 8.6 }, barbell: { kg: 20, lb: 45 } }, store.get('settings', {}));
store.set('settings', settings);
let data = store.get('data', { sets: [], prs: [] });
const saveData = () => store.set('data', data);
try { navigator.storage?.persist?.(); } catch {}

function bests(ex, unit) {
  const out = {};
  for (const r of data.prs.filter((p) => p.ex === ex)) {
    const v = C.PR_WEIGHT.has(r.type) ? C.toUnit(r.value, r.unit, unit) : r.value;
    out[r.type] = Math.max(out[r.type] ?? 0, v);
  }
  return out;
}
const lastSet = (ex) => data.sets.filter((s) => s.ex === ex).at(-1);
const setsToday = (ex) => data.sets.filter((s) => s.ex === ex && new Date(s.date).toDateString() === new Date().toDateString()).length;

// ---------- Voice coach ----------
const voice = {
  last: {}, cur: null,
  unlock() { try { const u = new SpeechSynthesisUtterance(' '); u.volume = 0; speechSynthesis.speak(u); } catch {} },
  // prio: 0 count, 1 encouragement, 2 form cue, 3 safety
  say(text, prio = 1, key = text) {
    if (prio > 0) showCoach(text);
    if (!settings.voice || !('speechSynthesis' in window)) return;
    const now = Date.now();
    if (prio !== 0 && this.last[key] && now - this.last[key] < 8000) return;
    let delay = 0;
    if (speechSynthesis.speaking && this.cur != null) {
      if (prio === 3 || (prio === 0 && this.cur < 3)) { speechSynthesis.cancel(); delay = 60; }
      else if (prio < this.cur) return;
    }
    this.last[key] = now; this.cur = prio;
    const u = new SpeechSynthesisUtterance(text);
    u.rate = prio === 0 ? 1.15 : 1.05; u.pitch = prio === 1 ? 1.1 : 1;
    u.onend = () => { if (!speechSynthesis.speaking) this.cur = null; };
    setTimeout(() => speechSynthesis.speak(u), delay);
  },
  stop() { try { speechSynthesis.cancel(); } catch {} this.cur = null; },
};
let coachTimer;
function showCoach(text) {
  W.coach = text; clearTimeout(coachTimer);
  coachTimer = setTimeout(() => { W.coach = null; }, 4000);
}

// ---------- Workout state ----------
const W = {
  ex: 'smithSquat', weight: 60, plates: 40, target: 8, mode: 'idle', setNo: 0, countdown: 0,
  counter: null, form: null, safety: null, reps: [], active: [], alert: null, preWarn: [], coach: null,
  rest: null, frame: null, inFrame: false, visible: false, lastSeen: 0, lastRep: 0,
  result: null, prBanner: null, facing: 'user', stream: null,
};
let landmarker = null, modelPromise = null, raf = null, lastVideoTime = -1, wakeLock = null, restTimer = null, countdownTimers = [];
const cam = $('#cam'), overlay = $('#overlay');

// ---------- Load: plates + bar (Smith/barbell), cable stack, or added weight on bodyweight moves ----------
const def = () => C.EXERCISES[W.ex];
function barWeight(ex = W.ex) {
  const g = C.EXERCISES[ex].group;
  return C.EXERCISES[ex].load !== 'plates' ? 0 : (g === 'smith' ? settings.smithBar : settings.barbell)[settings.unit] ?? 0;
}
function syncWeight() { W.weight = Math.round((W.plates + barWeight()) * 10) / 10; }
function loadText(weight = W.weight, ex = W.ex, unit = settings.unit) {
  const e = C.EXERCISES[ex];
  if (e.load === 'added') return weight > 0 ? `Bodyweight + ${C.fmt(weight)} ${unit}` : 'Bodyweight';
  if (e.load === 'stack') return `${C.fmt(weight)} ${unit} on the stack`;
  return `${C.fmt(weight)} ${unit}`;
}

function resetEngines() {
  const ex = C.EXERCISES[W.ex];
  W.counter = new C.RepCounter(ex.motion);
  W.form = new C.FormAnalyzer(W.ex);
  W.safety = new C.SafetyMonitor(W.ex);
  W.reps = []; W.active = []; W.alert = null;
}

async function openWorkout(ex) {
  W.ex = ex; W.setNo = 0; W.mode = 'idle'; W.result = null; W.prBanner = null;
  const last = lastSet(ex);
  const e = C.EXERCISES[ex], kg = settings.unit === 'kg';
  if (last) {
    W.plates = Math.round(C.toUnit(last.plates ?? Math.max(0, last.weight - barWeight(ex)), last.unit, settings.unit) * 2) / 2;
    W.target = last.target;
  } else {
    W.plates = e.load === 'added' ? 0 : e.load === 'stack' ? (kg ? 15 : 30) : (kg ? 20 : 45);
    W.target = e.load === 'added' ? 10 : 8;
  }
  syncWeight();
  resetEngines();
  show('workout');
  $('#wTitle').textContent = C.EXERCISES[ex].name;
  renderPanel(); updateHUD();
  $('#loading').hidden = false; $('#loadingText').textContent = 'Starting the camera…';
  try { wakeLock = await navigator.wakeLock?.request('screen'); } catch {}
  await startCamera();
  if (!W.stream) return;
  $('#loadingText').textContent = 'Loading the pose model (first time takes a few seconds)…';
  try { await loadModel(); }
  catch (e) { $('#loadingText').textContent = 'Could not load the pose model. Check your internet connection, then close and try again.'; console.error(e); return; }
  $('#loading').hidden = true;
  live.start();
  if (!raf) raf = requestAnimationFrame(loop);
}

function closeWorkout() {
  if (W.mode === 'lifting') endSet();
  cancelCountdown(); stopRest(); voice.stop();
  W.stream?.getTracks().forEach((t) => t.stop()); W.stream = null; cam.srcObject = null;
  if (raf) cancelAnimationFrame(raf); raf = null;
  try { wakeLock?.release(); } catch {}
  W.mode = 'idle'; publish(true);
  show('home');
}

async function startCamera() {
  W.stream?.getTracks().forEach((t) => t.stop());
  try {
    W.stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: W.facing, width: { ideal: 720 }, height: { ideal: 1280 }, frameRate: { ideal: 30 } } });
  } catch (e) {
    W.stream = null;
    $('#loading').hidden = false;
    $('#loadingText').innerHTML = 'RepVision needs the camera to track your reps.<br><br>On iPhone: <b>Settings › Apps › Safari › Camera › Allow</b>, then reload this page. If you opened it from inside another app, open it in Safari instead.';
    return;
  }
  cam.srcObject = W.stream;
  try { await cam.play(); } catch {}
  const mirror = W.facing === 'user';
  cam.classList.toggle('mirror', mirror); overlay.classList.toggle('mirror', mirror);
  lastVideoTime = -1;
  live.setStream(W.stream);
}

function loadModel() {
  if (landmarker) return Promise.resolve(landmarker);
  if (modelPromise) return modelPromise;
  modelPromise = (async () => {
    let vision;
    try { vision = await import(`${MP}/vision_bundle.mjs`); }
    catch { vision = await import(`${MP}/+esm`); } // jsDelivr's auto-built ES module as a fallback
    const files = await vision.FilesetResolver.forVisionTasks(`${MP}/wasm`);
    const opts = (delegate) => ({ baseOptions: { modelAssetPath: MODELS[settings.model] || MODELS.lite, delegate }, runningMode: 'VIDEO', numPoses: 1,
      minPoseDetectionConfidence: 0.5, minPosePresenceConfidence: 0.5, minTrackingConfidence: 0.5 });
    try { landmarker = await vision.PoseLandmarker.createFromOptions(files, opts('GPU')); }
    catch { landmarker = await vision.PoseLandmarker.createFromOptions(files, opts('CPU')); }
    return landmarker;
  })();
  modelPromise.catch(() => { modelPromise = null; });
  return modelPromise;
}

function loop() {
  raf = requestAnimationFrame(loop);
  if (!landmarker || cam.readyState < 2 || cam.currentTime === lastVideoTime) return;
  lastVideoTime = cam.currentTime;
  const nowMs = performance.now();
  let res;
  try { res = landmarker.detectForVideo(cam, nowMs); } catch { return; }
  const lm = res?.landmarks?.[0];
  const f = lm ? { t: nowMs / 1000, pts: lm.map((p) => ({ x: p.x, y: p.y, v: p.visibility ?? 1 })) } : null;
  handleFrame(f, nowMs / 1000);
  drawOverlay(f);
}

// ---------- Per-frame pipeline ----------
function handleFrame(f, t) {
  W.frame = f;
  W.visible = C.hasPerson(f);
  if (W.visible) W.lastSeen = t;
  const was = W.inFrame;
  W.inFrame = C.inFrame(f, W.ex);
  if (was !== W.inFrame && W.mode === 'idle') renderPanel();

  if (W.mode !== 'lifting') { updateHUD(); publish(); return; }

  const angle = f ? C.EXERCISES[W.ex].angle(f) : null;
  if (angle != null) {
    const before = W.counter.phase;
    const done = W.counter.update(angle, t);
    if (before === 'ready' && W.counter.phase === 'first') W.form.beginRep();
    const prev = new Set(W.active);
    W.active = [...W.form.analyse(f, W.counter.phase, W.counter.progress)];
    for (const k of W.active) if (!prev.has(k) && C.ISSUES[k][2] === 2) voice.say(C.ISSUES[k][1], 3, k);

    if (done) {
      const rep = W.form.finish(done);
      W.reps.push(rep); W.lastRep = t;
      const sum = C.summarize({ weight: W.weight, reps: W.reps });
      for (const l of C.coachAfterRep(rep, W.counter.full, W.target, sum.vloss, settings.style)) voice.say(l.text, l.prio, l.key);
      raise(W.safety.afterRep(rep));
      updateHUD(); publish(true);
      return;
    }
  }
  raise(W.safety.monitor(W.counter, W.visible, t - W.lastSeen, t));
  if (W.visible && W.alert?.kind === 'lost') { W.alert = null; W.safety.clear('lost'); }
  // Auto-finish: reps done and the lifter has rested at the start position (or left) for 15 s.
  if (W.counter.full > 0 && (W.counter.phase === 'ready' || !W.visible) && t - W.lastRep > 15) { endSet(); return; }
  updateHUD(); publish();
}

let alertTimer;
function raise(alerts) {
  if (!alerts.length) return;
  const worst = alerts.reduce((a, b) => (b.sev > a.sev ? b : a));
  W.alert = worst;
  voice.say(worst.spoken, worst.sev === 2 ? 3 : 2, worst.kind);
  clearTimeout(alertTimer);
  alertTimer = setTimeout(() => { if (W.alert === worst) W.alert = null; }, 6000);
}

const formStatus = () => {
  if (W.alert?.sev === 2 || W.active.some((k) => C.ISSUES[k][2] === 2)) return 'danger';
  if (W.active.length || W.alert) return 'warning';
  return 'good';
};

// ---------- Set flow ----------
function beginSet() {
  voice.unlock();
  stopRest(); cancelCountdown(); resetEngines();
  W.result = null; W.prBanner = null; W.setNo++; W.mode = 'countdown';
  W.preWarn = W.safety.preSet(W.weight, bests(W.ex, settings.unit).e1rm ?? 0, setsToday(W.ex));
  renderPanel();
  let delay = 0;
  for (const w of W.preWarn) voice.say(w.spoken, 3, w.kind);
  if (W.preWarn.length) delay += 3000;
  countdownTimers.push(setTimeout(() => voice.say(C.coachIntro(W.ex, W.weight, settings.unit, W.target, settings.style), 1, 'intro'), delay));
  delay += 2500;
  [3, 2, 1].forEach((n, i) => countdownTimers.push(setTimeout(() => { W.countdown = n; bigCount(n); voice.say(String(n), 0); publish(true); }, delay + i * 1000)));
  countdownTimers.push(setTimeout(() => {
    W.mode = 'lifting'; W.countdown = 0; W.lastRep = performance.now() / 1000;
    bigCount('GO'); voice.say('Go!', 0); renderPanel(); updateHUD(); publish(true);
  }, delay + 3000));
}
function cancelCountdown() {
  countdownTimers.forEach(clearTimeout); countdownTimers = [];
  if (W.mode === 'countdown') { W.mode = 'idle'; W.setNo = Math.max(0, W.setNo - 1); voice.stop(); renderPanel(); }
  $('#bigCount').hidden = true;
}
function bigCount(n) {
  const el = $('#bigCount'); el.textContent = n; el.hidden = false;
  el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop');
  clearTimeout(bigCount.t); bigCount.t = setTimeout(() => { el.hidden = true; }, 900);
}

function endSet() {
  if (W.mode !== 'lifting') return;
  const set = { id: Date.now(), ex: W.ex, weight: W.weight, plates: W.plates, unit: settings.unit, target: W.target, date: new Date().toISOString(),
    reps: W.reps.map((r) => ({ i: r.index, full: r.full, q: +r.quality.toFixed(2), conc: +r.conc.toFixed(2), ecc: +r.ecc.toFixed(2), rom: Math.round(r.rom), issues: r.issues })) };
  const sum = C.summarize(W.reps.length ? { weight: W.weight, reps: W.reps } : { weight: 0, reps: [] });
  W.active = []; W.alert = null;
  if (sum.fullReps === 0) {
    voice.say('No reps recorded, so this set was not saved.', 2, 'discard');
    W.mode = 'idle'; W.setNo = Math.max(0, W.setNo - 1); renderPanel(); updateHUD(); publish(true); return;
  }
  set.sum = { full: sum.fullReps, partials: sum.partials, q: +sum.quality.toFixed(2), e1rm: +sum.e1rm.toFixed(1), vloss: +sum.vloss.toFixed(2) };
  const prs = C.newRecords({ weight: W.weight }, sum, bests(W.ex, settings.unit), def().load);
  data.sets.push(set);
  for (const p of prs) data.prs.push({ ex: W.ex, type: p.type, value: p.value, unit: settings.unit, date: set.date, previous: p.previous });
  const saved = saveData();
  const rec = C.recommend({ ex: W.ex, weight: W.weight, unit: settings.unit, target: W.target }, sum);
  W.result = { set, sum, prs: prs.filter((p) => p.previous != null), rec, saved };
  W.mode = 'summary';
  const top = W.result.prs.find((p) => p.type === 'heaviest' || p.type === 'e1rm') || W.result.prs[0];
  if (top) {
    W.prBanner = `${C.EXERCISES[W.ex].name}: ${C.PR_TYPES[top.type]} ${prText(top)}`;
    voice.say(`New personal record! ${C.PR_TYPES[top.type]}, ${prText(top)}.`, 1, 'pr');
  }
  voice.say(`Set done. ${sum.fullReps} reps, form ${Math.round(sum.quality * 100)} percent. ${rec.reason}`, 1, 'summary');
  startRest(); renderPanel(); updateHUD(); publish(true);
}
const prText = (p) => C.PR_WEIGHT.has(p.type) ? `${C.fmt(Math.round(p.value * 10) / 10)} ${settings.unit}` : `${p.value} reps`;

function startRest() {
  stopRest(); W.rest = settings.rest;
  restTimer = setInterval(() => {
    W.rest--;
    if (W.rest === 10) voice.say('Ten seconds. Get set.', 1, 'rest10');
    if (W.rest <= 0) {
      stopRest(); W.prBanner = null;
      voice.say(`Rest's over. Next set: ${W.weight > 0 ? `${loadText()}, ` : ''}${W.target} reps. Let's go!`, 1, 'restover');
    }
    const r = $('#restLeft'); if (r) r.textContent = restText();
    publish(true);
  }, 1000);
}
function stopRest() { clearInterval(restTimer); restTimer = null; W.rest = null; }
const restText = () => W.rest == null ? 'Rest done' : `Rest ${Math.floor(W.rest / 60)}:${String(W.rest % 60).padStart(2, '0')}`;

// ---------- Rendering: workout ----------
function drawOverlay(f) {
  const dpr = window.devicePixelRatio || 1, w = overlay.clientWidth, h = overlay.clientHeight;
  if (overlay.width !== Math.round(w * dpr)) { overlay.width = Math.round(w * dpr); overlay.height = Math.round(h * dpr); }
  const ctx = overlay.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, w, h);
  if (!f || !cam.videoWidth) return;
  const vw = cam.videoWidth, vh = cam.videoHeight, s = Math.max(w / vw, h / vh), dx = (w - vw * s) / 2, dy = (h - vh * s) / 2;
  drawSkeleton(ctx, (i) => { const p = C.pt(f, i); return p && [dx + p.x * vw * s, dy + p.y * vh * s]; }, COLORS[formStatus()], 5);
}
function drawSkeleton(ctx, P, color, width) {
  ctx.lineCap = 'round'; ctx.lineWidth = width; ctx.strokeStyle = color; ctx.shadowColor = color; ctx.shadowBlur = width * 2;
  for (const [a, b] of C.BONES) { const p = P(a), q = P(b); if (p && q) { ctx.beginPath(); ctx.moveTo(...p); ctx.lineTo(...q); ctx.stroke(); } }
  ctx.shadowBlur = 0; ctx.fillStyle = '#fff';
  for (const i of C.SKELETON_POINTS) { const p = P(i); if (p) { ctx.beginPath(); ctx.arc(p[0], p[1], width * 0.9, 0, 7); ctx.fill(); } }
}

const togoText = (remaining) => remaining > 1 ? `${remaining} to go` : remaining === 1 ? 'LAST ONE!' : remaining === 0 ? 'Target hit!' : `+${-remaining} bonus`;

function updateHUD() {
  const lifting = W.mode === 'lifting';
  $('#hudLive').hidden = !lifting;
  $('#wSub').textContent = `${W.setNo ? `Set ${W.setNo} · ` : ''}${loadText()}`;
  const alertBox = $('#alertBox');
  alertBox.hidden = !W.alert;
  if (W.alert) { alertBox.textContent = W.alert.message; alertBox.className = 'alertbox' + (W.alert.sev === 2 ? '' : ' w'); }
  if (!lifting) return;
  const st = formStatus(), c = W.counter;
  const pill = $('#statusPill');
  pill.className = 'pill ' + st;
  pill.textContent = st === 'good' ? 'Form looks good' : st === 'warning' ? 'Watch your form' : 'Fix your form now';
  const issues = W.active.map((k) => `<div class="issue ${C.ISSUES[k][2] === 2 ? 'd' : 'w'}">${esc(C.ISSUES[k][0])}</div>`).join('');
  if ($('#issueList').innerHTML !== issues) $('#issueList').innerHTML = issues;
  const cl = $('#coachLine'); cl.hidden = !W.coach; if (W.coach) cl.textContent = `“${W.coach}”`;
  $('#ringArc').style.strokeDashoffset = 276.5 * (1 - c.progress);
  $('#ringArc').style.stroke = COLORS[st];
  $('#repNum').textContent = c.full;
  $('#repOf').textContent = `of ${W.target}`;
  $('#togo').textContent = togoText(W.target - c.full);
  $('#partials').textContent = c.partial ? `${c.partial} partial (not counted)` : '';
  const lq = W.reps.filter((r) => r.full).at(-1)?.quality;
  const lqEl = $('#lastQ'); lqEl.textContent = lq != null ? `Last rep ${Math.round(lq * 100)}%` : ''; lqEl.style.color = lq != null ? qColor(lq) : '';
}

function stepper(id, title, value) {
  return `<div class="stepper"><div class="t">${title}</div><div class="c"><button data-step="${id}" data-d="-1" aria-label="Less">−</button><span class="v">${value}</span><button data-step="${id}" data-d="1" aria-label="More">+</button></div></div>`;
}
function loadLabel() {
  const u = settings.unit, l = def().load;
  return l === 'plates' ? `Plates, both sides (${u})` : l === 'stack' ? `Stack (${u})` : `Added weight (${u})`;
}
function renderPanel() {
  const p = $('#panel'), ex = C.EXERCISES[W.ex];
  if (W.mode === 'lifting') { p.innerHTML = '<button class="btn red wide" data-act="end">End set</button>'; return; }
  if (W.mode === 'countdown') {
    p.innerHTML = W.preWarn.map((w) => `<div class="prewarn">${esc(w.message)}</div>`).join('') + '<button class="btn ghost wide" data-act="cancel">Cancel</button>';
    return;
  }
  if (W.mode === 'summary' && W.result) {
    const { sum, prs, rec, saved } = W.result;
    const arrow = rec.action === 'up' ? ['↑', COLORS.good] : rec.action === 'down' ? ['↓', COLORS.warning] : ['=', '#5ab4ff'];
    p.innerHTML = `
      <div class="sumtop"><div><div class="big">${sum.fullReps} reps</div><div class="sub">${esc(loadText())}${sum.partials ? ` · ${sum.partials} partial` : ''}</div></div>
        <div style="text-align:right"><div class="big" style="color:${qColor(sum.quality)}">${Math.round(sum.quality * 100)}%</div><div class="sub">form score</div></div></div>
      <div class="strip">${W.reps.map((r) => `<i style="height:${Math.max(15, r.quality * 100)}%;background:${r.full ? qColor(r.quality) : 'transparent'};border:${r.full ? 0 : `2px solid ${qColor(r.quality)}`}"></i>`).join('')}</div>
      ${prs.map((x) => `<div class="pr-line">New record · ${esc(C.PR_TYPES[x.type])}: ${esc(prText(x))}</div>`).join('')}
      <div class="rec"><span class="arrow" style="color:${arrow[1]}">${arrow[0]}</span><span style="flex:1">${esc(rec.reason)}</span>${rec.action !== 'hold' ? '<button class="btn" data-act="apply">Use it</button>' : ''}</div>
      ${saved ? '' : '<div class="prewarn">Could not save this set: your phone storage for this site is full or blocked.</div>'}
      <div class="row" style="margin:0"><span id="restLeft" class="rest" style="flex:1">${restText()}</span><button class="btn" data-act="start">Next set</button></div>`;
    return;
  }
  const frame = W.inFrame
    ? '<div class="frame-msg ok">You\'re in frame. Good to go.</div>'
    : `<div class="frame-msg">${W.visible ? 'Step back so your whole body is in frame.' : esc(ex.tip)}</div>`;
  p.innerHTML = frame +
    `<div class="steppers">${stepper('w', loadLabel(), def().load === 'added' && W.plates === 0 ? 'None' : C.fmt(W.plates))}${stepper('r', 'Target reps', W.target)}</div>` +
    (def().load === 'plates' ? `<div class="sub" style="margin:-4px 2px 0">Total ${C.fmt(W.weight)} ${settings.unit}, including the ${def().group === 'smith' ? 'Smith bar' : 'barbell'} (${C.fmt(barWeight())} ${settings.unit}). Change bar weights in Settings.</div>` : '') +
    '<button class="btn wide" data-act="start">Start set</button>';
}

$('#panel').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.step) {
    const d = +b.dataset.d;
    if (b.dataset.step === 'w') { W.plates = Math.max(0, W.plates + d * C.increment(settings.unit, false, def().load)); syncWeight(); }
    else W.target = Math.min(50, Math.max(1, W.target + d));
    renderPanel(); updateHUD(); return;
  }
  const act = b.dataset.act;
  if (act === 'start') beginSet();
  else if (act === 'end') endSet();
  else if (act === 'cancel') cancelCountdown();
  else if (act === 'apply' && W.result) { W.plates = Math.max(0, W.result.rec.weight - barWeight()); syncWeight(); W.target = W.result.rec.reps; W.result.rec.action = 'hold'; renderPanel(); updateHUD(); }
});
$('#closeWorkout').addEventListener('click', closeWorkout);
$('#flipCam').addEventListener('click', async () => { W.facing = W.facing === 'user' ? 'environment' : 'user'; await startCamera(); });

// ---------- Live snapshot → TV ----------
function snapshot() {
  const c = W.counter, f = W.frame;
  return {
    ex: C.EXERCISES[W.ex].name, meta: [loadText(), W.setNo ? `Set ${W.setNo}` : ''].filter(Boolean).join(' · '),
    mode: W.mode, countdown: W.countdown, reps: c?.full ?? 0, target: W.target, partials: c?.partial ?? 0,
    progress: W.mode === 'lifting' ? +(c?.progress ?? 0).toFixed(3) : 0,
    q: W.reps.filter((r) => r.full).at(-1)?.quality ?? null, status: formStatus(),
    issues: W.active.map((k) => C.ISSUES[k][0]), alert: W.alert?.message ?? null, coach: W.coach, rest: W.rest, pr: W.prBanner,
    summary: W.mode === 'summary' && W.result ? `${W.result.sum.fullReps} reps · form ${Math.round(W.result.sum.quality * 100)}%` : null,
    mirror: W.facing === 'user', aspect: cam.videoWidth && cam.videoHeight ? +(cam.videoWidth / cam.videoHeight).toFixed(3) : 0.5625,
    skel: f ? C.SKELETON_POINTS.map((i) => { const p = C.pt(f, i); return p ? [i, +p.x.toFixed(3), +p.y.toFixed(3)] : null; }).filter(Boolean) : [],
  };
}
function publish(force = false) { live.send(snapshot, force); }

const live = {
  peer: null, conns: new Map(), calls: new Map(), stream: null, last: 0, status: 'off', tries: 0,
  start() {
    if (this.peer || !window.Peer) { renderLiveStatus(); return; }
    this.status = 'starting'; renderLiveStatus();
    this.peer = new Peer(PEER_PREFIX + settings.code, { debug: 0 });
    this.peer.on('open', () => { this.status = 'ready'; this.tries = 0; renderLiveStatus(); });
    this.peer.on('connection', (conn) => {
      conn.on('open', () => { this.conns.set(conn.peer, conn); conn.send(snapshot()); this.call(conn.peer); renderLiveStatus(); });
      const drop = () => { this.conns.delete(conn.peer); this.calls.get(conn.peer)?.close(); this.calls.delete(conn.peer); renderLiveStatus(); };
      conn.on('close', drop); conn.on('error', drop);
    });
    this.peer.on('disconnected', () => { try { this.peer.reconnect(); } catch {} });
    this.peer.on('error', (e) => {
      if (e.type === 'unavailable-id' && this.tries < 6) {
        // The previous page load still holds the code on the server for a few seconds; retry.
        this.tries++; this.peer.destroy(); this.peer = null; this.status = 'starting';
        setTimeout(() => this.start(), 2500);
      } else if (e.type !== 'peer-unavailable') { this.status = 'error'; renderLiveStatus(); }
    });
  },
  call(pid) {
    if (!this.stream || !this.peer) return;
    this.calls.get(pid)?.close();
    try { this.calls.set(pid, this.peer.call(pid, this.stream)); } catch {}
  },
  setStream(s) { this.stream = s; for (const pid of this.conns.keys()) this.call(pid); },
  send(make, force) {
    if (!this.conns.size) return;
    const now = performance.now();
    if (!force && now - this.last < 80) return; // ~12 updates a second
    this.last = now;
    const snap = make();
    for (const c of this.conns.values()) if (c.open) try { c.send(snap); } catch {}
  },
};
const tvURL = () => `${location.origin}${location.pathname}?tv=${settings.code}`;
function renderLiveStatus() {
  const n = live.conns.size;
  $('#liveBadge').hidden = n === 0;
  $('#liveBadge').textContent = n > 1 ? `TV ×${n}` : 'TV';
  const msg = { off: 'Not started.', starting: 'Connecting to the live service…', ready: n ? `${n} screen${n > 1 ? 's' : ''} watching live.` : 'Ready. Waiting for a screen to connect.', error: "Couldn't reach the live service. Check your internet connection." }[live.status];
  $('#liveStatus').textContent = msg;
}
function renderLivePage() {
  $('#tvLink').textContent = tvURL();
  $('#tvCode').textContent = settings.code;
  const qrEl = $('#qr');
  if (window.qrcode) { const q = qrcode(0, 'M'); q.addData(tvURL()); q.make(); qrEl.innerHTML = q.createSvgTag({ cellSize: 4, margin: 0 }); }
  live.start(); renderLiveStatus();
}
$('#copyLink').addEventListener('click', async (e) => {
  try { await navigator.clipboard.writeText(tvURL()); e.target.textContent = 'Copied'; } catch { e.target.textContent = 'Copy failed: select the link above'; }
  setTimeout(() => { e.target.textContent = 'Copy link'; }, 2000);
});

// ---------- Home, history, records, settings ----------
// Little movement pictograms, 60×60, drawn as strokes.
const ICONS = {
  squat: 'M30 8a4 4 0 1 0 .1 0M30 16l-6 14 10 4-4 14M24 30l-10 2M16 22h28',
  bench: 'M8 44h44M14 36a4 4 0 1 0 .1 0M18 38h22l6 8M24 38l2-12M32 38l2-12M18 26h24',
  press: 'M30 12a4 4 0 1 0 .1 0M30 20v16l-4 16M30 36l4 16M30 22l-8-4v-12M30 22l8-4v-12M16 6h28',
  hinge: 'M44 14a4 4 0 1 0 .1 0M40 20l-18 8 10 6-2 16M22 28l-2 10M18 46h28M32 34l0 12',
  row: 'M46 16a4 4 0 1 0 .1 0M42 21l-20 8 8 6v15M22 29l-4 12M34 25l-4 10 8 2M28 37h16',
  lunge: 'M28 6a4 4 0 1 0 .1 0M28 14v18l12 4 0 14M28 32l-12 6-2 12',
  thrust: 'M6 46h48M12 34a4 4 0 1 0 .1 0M16 36l14-10 10 4 4 16M26 30v-6M20 24h20',
  curl: 'M30 6a4 4 0 1 0 .1 0M30 14v18l-4 18M30 32l4 18M30 18l-6 10 4-10M38 20l-4 8M22 26h8',
  pushdown: 'M38 4v20M30 10a4 4 0 1 0 .1 0M30 18v16l-4 16M30 34l4 16M30 20l-4 8 10 4M36 32h6',
  pull: 'M10 8h40M22 8l4 12M38 8l-4 12M30 24a4 4 0 1 0 .1 0M30 30v12l-4 12M30 42l4 12M26 20l4 6 4-6',
  fly: 'M30 10a4 4 0 1 0 .1 0M30 18v20l-5 14M30 38l5 14M30 22l-14 2M30 22l14 2M8 12l8 12M52 12l-8 12',
  raise: 'M30 10a4 4 0 1 0 .1 0M30 18v20l-5 14M30 38l5 14M30 22l-16-4M30 22l16-4M10 32l4-14M50 32l-4-14',
  dip: 'M10 24h14M36 24h14M30 10a4 4 0 1 0 .1 0M30 18v16l-6 4v12M24 24l6 2 6-2',
  pushup: 'M8 30a4 4 0 1 0 .1 0M12 31l24 3 14 2M14 32v12M36 34v10',
};
function exCard(k) {
  const e = C.EXERCISES[k], b = bests(k, settings.unit), last = lastSet(k);
  const best = b.e1rm ? `Best est. max ${C.fmt(Math.round(b.e1rm))} ${settings.unit}` : last ? `Last: ${last.sum.full} reps` : '';
  return `<button class="ex" data-ex="${k}"><svg viewBox="0 0 60 60" fill="none" stroke="#3ddc84" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><path d="${ICONS[e.icon]}"/></svg>
    <span class="n">${e.name}</span><span class="d">${e.view === 'side' ? 'Camera side-on' : 'Face the camera'}</span><span class="best">${esc(best)}</span></button>`;
}
function renderHome() {
  const today = data.sets.filter((s) => new Date(s.date).toDateString() === new Date().toDateString());
  $('#homeStats').textContent = today.length
    ? `Today: ${today.length} set${today.length > 1 ? 's' : ''}, ${today.reduce((a, s) => a + s.sum.full, 0)} reps`
    : data.sets.length ? `${data.sets.length} sets logged so far` : 'Your AI form coach';
  const recent = [...new Set(data.sets.slice().reverse().map((s) => s.ex))].filter((k) => C.EXERCISES[k]).slice(0, 4);
  let html = recent.length ? `<h2 class="label">Recent</h2><div class="grid">${recent.map(exCard).join('')}</div>` : '';
  for (const [g, title] of Object.entries(C.GROUPS)) {
    const keys = Object.keys(C.EXERCISES).filter((k) => C.EXERCISES[k].group === g);
    html += `<h2 class="label">${title}</h2><div class="grid">${keys.map(exCard).join('')}</div>`;
  }
  $('#exGrid').innerHTML = html;
  const standalone = navigator.standalone || matchMedia('(display-mode: standalone)').matches;
  $('#installHint').hidden = standalone || !/iPhone|iPad/.test(navigator.userAgent);
}
$('#exGrid').addEventListener('click', (e) => { const b = e.target.closest('[data-ex]'); if (b) { voice.unlock(); openWorkout(b.dataset.ex); } });

function renderHistory() {
  const el = $('#historyList');
  if (!data.sets.length) { el.innerHTML = '<div class="empty">No workouts yet. Finish a set and it shows up here.</div>'; return; }
  let html = '', day = '';
  for (const s of [...data.sets].reverse()) {
    const d = new Date(s.date).toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' });
    if (d !== day) { html += `<div class="day">${esc(d)}</div>`; day = d; }
    const counts = {}; s.reps.forEach((r) => r.issues.forEach((k) => { counts[k] = (counts[k] || 0) + 1; }));
    const fb = Object.keys(counts).sort((a, b) => counts[b] - counts[a]).filter((k) => C.ISSUES[k]).map((k) => {
      const i = C.issueInfo(k);
      return `<div class="fb ${i.sev === 2 ? 'd' : ''}"><b>${esc(i.title)}</b> (${counts[k]}×). ${esc(i.cue)}${i.note ? `<div class="sub">${esc(i.note)}</div>` : ''}</div>`;
    }).join('');
    html += `<details class="set"><summary><div><div class="n">${esc(C.EXERCISES[s.ex]?.name ?? s.ex)}</div>
      <div class="m">${esc(C.EXERCISES[s.ex] ? loadText(s.weight, s.ex, s.unit) : `${C.fmt(s.weight)} ${s.unit}`)} × ${s.sum.full} · ${new Date(s.date).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}</div></div>
      <div class="score" style="color:${qColor(s.sum.q)}">${Math.round(s.sum.q * 100)}%</div></summary>
      <div class="detail">
        <div class="kv"><span>Reps</span><div>${s.sum.full} of ${s.target}${s.sum.partials ? ` (+${s.sum.partials} partial)` : ''}</div>
          ${s.weight > 0 && C.EXERCISES[s.ex]?.load !== 'added' ? `<span>Est. max</span><div>${C.fmt(Math.round(s.sum.e1rm))} ${esc(s.unit)}</div>` : ''}
          <span>Speed loss</span><div>${Math.max(0, Math.round((s.sum.vloss - 1) * 100))}%</div></div>
        <div class="strip">${s.reps.map((r) => `<i title="Rep ${r.i}" style="height:${Math.max(15, r.q * 100)}%;background:${r.full ? qColor(r.q) : 'transparent'};border:${r.full ? 0 : `2px solid ${qColor(r.q)}`}"></i>`).join('')}</div>
        ${fb || '<div class="sub">No form issues flagged. Clean set.</div>'}
        <div class="row"><button class="btn danger" data-del="${s.id}">Delete set</button></div>
      </div></details>`;
  }
  el.innerHTML = html;
}
$('#historyList').addEventListener('click', (e) => {
  const b = e.target.closest('[data-del]'); if (!b) return;
  if (b.dataset.confirm !== '1') { b.dataset.confirm = '1'; b.textContent = 'Tap again to delete'; return; }
  data.sets = data.sets.filter((s) => String(s.id) !== b.dataset.del); saveData(); renderHistory();
});

function renderRecords() {
  const el = $('#recordsList');
  if (!data.prs.length) { el.innerHTML = '<div class="empty">No records yet. They are tracked automatically after every set.</div>'; return; }
  el.innerHTML = Object.entries(C.EXERCISES).map(([k, e]) => {
    const mine = data.prs.filter((p) => p.ex === k); if (!mine.length) return '';
    const rows = Object.keys(C.PR_TYPES).map((t) => {
      const list = mine.filter((p) => p.type === t); if (!list.length) return '';
      const norm = (p) => C.PR_WEIGHT.has(t) ? C.toUnit(p.value, p.unit, settings.unit) : p.value;
      const best = list.reduce((a, b) => (norm(b) > norm(a) ? b : a));
      const v = C.PR_WEIGHT.has(t) ? `${C.fmt(Math.round(norm(best) * 10) / 10)} ${settings.unit}` : `${best.value} reps`;
      return `<tr><td>${C.PR_TYPES[t]}<span class="dt">${new Date(best.date).toLocaleDateString()}</span></td><td>${v}</td></tr>`;
    }).join('');
    const pts = data.sets.filter((s) => s.ex === k && s.sum.e1rm > 0).map((s) => C.toUnit(s.sum.e1rm, s.unit, settings.unit));
    let spark = '';
    if (pts.length >= 2) {
      const lo = Math.min(...pts), hi = Math.max(...pts), span = hi - lo || 1;
      const xy = pts.map((v, i) => `${(i / (pts.length - 1)) * 300},${80 - ((v - lo) / span) * 70}`).join(' ');
      spark = `<svg class="spark" viewBox="-6 -6 312 98" preserveAspectRatio="none"><polyline points="${xy}" fill="none" stroke="#3ddc84" stroke-width="3" vector-effect="non-scaling-stroke"/></svg>
        <div class="sub">Estimated max over your last ${pts.length} sets: ${C.fmt(Math.round(lo))} to ${C.fmt(Math.round(hi))} ${settings.unit}</div>`;
    }
    return `<div class="card"><h3>${e.name}</h3><table class="rectable">${rows}</table>${spark}</div>`;
  }).join('');
}

function renderSettings() {
  const u = settings.unit;
  $('#barUnits').textContent = u; $('#barUnits2').textContent = u;
  $('#setSmithBar').value = settings.smithBar[u]; $('#setBarbell').value = settings.barbell[u];
  $('#setUnit').value = settings.unit; $('#setVoice').checked = settings.voice; $('#setStyle').value = settings.style; $('#setModel').value = settings.model;
  $('#setRest').innerHTML = [30, 45, 60, 90, 120, 150, 180, 240, 300].map((s) => `<option value="${s}" ${s === settings.rest ? 'selected' : ''}>${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}</option>`).join('');
}
for (const [id, key, conv] of [['#setUnit', 'unit', String], ['#setStyle', 'style', String], ['#setRest', 'rest', Number], ['#setModel', 'model', String]]) {
  $(id).addEventListener('change', (e) => {
    settings[key] = conv(e.target.value); store.set('settings', settings);
    if (key === 'model') { landmarker?.close?.(); landmarker = null; modelPromise = null; }
  });
}
for (const [id, key] of [['#setSmithBar', 'smithBar'], ['#setBarbell', 'barbell']]) {
  $(id).addEventListener('change', (e) => {
    const v = parseFloat(e.target.value);
    if (isFinite(v) && v >= 0 && v < 200) { settings[key] = { ...settings[key], [settings.unit]: v }; store.set('settings', settings); }
    else e.target.value = settings[key][settings.unit];
  });
}
$('#setUnit').addEventListener('change', renderSettings);
$('#setVoice').addEventListener('change', (e) => { settings.voice = e.target.checked; store.set('settings', settings); if (settings.voice) { voice.unlock(); voice.say('Voice coach on.', 1, 'on'); } });
$('#exportBtn').addEventListener('click', () => {
  const blob = new Blob([JSON.stringify({ app: 'RepVision', version: 1, exported: new Date().toISOString(), ...data }, null, 1)], { type: 'application/json' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `repvision-backup-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(a); a.click(); a.remove();
  $('#dataMsg').textContent = 'Backup created. On iPhone, choose "Save to Files".';
});
$('#importFile').addEventListener('change', async (e) => {
  const file = e.target.files[0]; if (!file) return;
  try {
    const d = JSON.parse(await file.text());
    if (!Array.isArray(d.sets) || !Array.isArray(d.prs)) throw new Error('bad');
    const ids = new Set(data.sets.map((s) => s.id));
    data.sets = [...data.sets, ...d.sets.filter((s) => !ids.has(s.id))].sort((a, b) => a.date.localeCompare(b.date));
    const key = (p) => `${p.ex}|${p.type}|${p.date}`, have = new Set(data.prs.map(key));
    data.prs = [...data.prs, ...d.prs.filter((p) => !have.has(key(p)))];
    saveData(); $('#dataMsg').textContent = `Restored ${d.sets.length} sets.`;
  } catch { $('#dataMsg').textContent = "That file isn't a RepVision backup."; }
  e.target.value = '';
});
$('#clearBtn').addEventListener('click', (e) => {
  const b = e.currentTarget;
  if (b.dataset.confirm !== '1') { b.dataset.confirm = '1'; b.textContent = 'Tap again to delete everything'; return; }
  data = { sets: [], prs: [] }; saveData(); b.dataset.confirm = ''; b.textContent = 'Delete all data'; $('#dataMsg').textContent = 'All workout data deleted.';
});

// ---------- Navigation ----------
let current = 'home';
function show(view) {
  current = view;
  document.querySelectorAll('.view').forEach((v) => { v.hidden = v.id !== view; });
  $('#tabs').hidden = view === 'workout' || view === 'tv';
  document.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('on', b.dataset.view === view));
  if (view === 'home') renderHome();
  if (view === 'history') renderHistory();
  if (view === 'records') renderRecords();
  if (view === 'live') renderLivePage();
  if (view === 'settings') renderSettings();
  window.scrollTo(0, 0);
}
$('#tabs').addEventListener('click', (e) => { const b = e.target.closest('[data-view]'); if (b) show(b.dataset.view); });

// ---------- TV viewer mode (this page opened on a TV/laptop with ?tv=CODE) ----------
function startTV(code) {
  show('tv');
  if (!code) { $('#tvJoin').hidden = false; $('#tvCodeInput').focus(); return; }
  $('#tvJoin').hidden = true;
  const conn$ = $('#tvConn'), video = $('#tvVideo'), canvas = $('#tvCanvas');
  let snap = null, prShown = null, prTimer;
  conn$.textContent = 'connecting…';
  const wait = () => { if (window.Peer) go(); else setTimeout(wait, 200); };
  wait();
  function go() {
    const peer = new Peer({ debug: 0 });
    let conn = null, retry;
    const connect = () => {
      clearTimeout(retry);
      conn = peer.connect(PEER_PREFIX + code.toUpperCase(), { serialization: 'json' });
      conn.on('open', () => { conn$.textContent = '● live'; });
      conn.on('data', (d) => { snap = d; renderTV(d); });
      conn.on('close', () => { conn$.textContent = 'reconnecting…'; retry = setTimeout(connect, 2000); });
    };
    peer.on('open', connect);
    peer.on('call', (call) => { call.answer(); call.on('stream', (s) => { video.srcObject = s; video.play().catch(() => {}); }); });
    peer.on('error', (e) => {
      if (e.type === 'peer-unavailable') { conn$.textContent = `Phone not found. Open RepVision on your phone (code ${code}).`; retry = setTimeout(connect, 3000); }
      else conn$.textContent = 'connection problem, retrying…';
    });
    peer.on('disconnected', () => { try { peer.reconnect(); } catch {} });
  }
  (function draw() {
    requestAnimationFrame(draw);
    const dpr = window.devicePixelRatio || 1, w = canvas.clientWidth, h = canvas.clientHeight;
    if (canvas.width !== Math.round(w * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
    const ctx = canvas.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, w, h);
    if (!snap?.skel?.length) return;
    // Same "contain" fit as the <video>, so bones sit on the body.
    const ar = video.videoWidth ? video.videoWidth / video.videoHeight : snap.aspect || 0.5625;
    const fw = Math.min(w, h * ar), fh = fw / ar, ox = (w - fw) / 2, oy = (h - fh) / 2;
    const map = {}; for (const [i, x, y] of snap.skel) map[i] = [ox + (snap.mirror ? 1 - x : x) * fw, oy + y * fh];
    drawSkeleton(ctx, (i) => map[i], COLORS[snap.status] || COLORS.good, Math.max(4, w / 110));
  })();
  function renderTV(d) {
    video.classList.toggle('mirror', !!d.mirror);
    $('#tvEx').textContent = d.ex; $('#tvMeta').textContent = d.meta;
    $('#tvReps').textContent = d.reps; $('#tvOf').textContent = d.target ? `of ${d.target}` : '';
    $('#tvArc').style.strokeDashoffset = 276.5 * (1 - d.progress); $('#tvArc').style.stroke = COLORS[d.status];
    let togo = 'Get set', sub = '';
    if (d.mode === 'lifting') togo = togoText(d.target - d.reps);
    else if (d.mode === 'countdown') togo = d.countdown ? String(d.countdown) : 'Get ready';
    else if (d.mode === 'summary') { togo = 'Set done'; sub = d.summary || ''; }
    if (d.mode === 'lifting' && d.partials) sub = `${d.partials} partial rep${d.partials > 1 ? 's' : ''} not counted`;
    $('#tvTogo').textContent = togo; $('#tvSub').textContent = sub;
    const st = $('#tvStatus'); st.className = `pill ${d.status} tv-pill`;
    st.textContent = d.status === 'good' ? 'Form looks good' : d.status === 'warning' ? 'Watch your form' : 'Fix your form now';
    $('#tvIssues').textContent = d.issues.join(' · ');
    $('#tvCoach').textContent = d.coach ? `“${d.coach}”` : '';
    $('#tvRest').textContent = d.rest != null ? `Rest ${Math.floor(d.rest / 60)}:${String(d.rest % 60).padStart(2, '0')}` : '';
    const q = $('#tvQ'); q.style.width = d.q != null ? `${Math.round(d.q * 100)}%` : '0'; if (d.q != null) q.style.background = qColor(d.q);
    $('#tvAlert').hidden = !d.alert; if (d.alert) $('#tvAlert').textContent = d.alert;
    if (d.pr && d.pr !== prShown) {
      prShown = d.pr; const pr = $('#tvPR'); pr.innerHTML = `NEW RECORD<small>${esc(d.pr)}</small>`; pr.hidden = false;
      clearTimeout(prTimer); prTimer = setTimeout(() => { pr.hidden = true; }, 5000);
    }
  }
}
$('#tvJoin').addEventListener('submit', (e) => {
  e.preventDefault();
  const code = $('#tvCodeInput').value.trim().toUpperCase();
  if (code.length === 5) location.search = `?tv=${code}`;
});

// ---------- Boot ----------
const params = new URLSearchParams(location.search);
if (params.has('tv') || location.hash === '#tv') startTV(params.get('tv'));
else show('home');
document.addEventListener('visibilitychange', async () => {
  if (document.visibilityState === 'visible' && current === 'workout') { try { wakeLock = await navigator.wakeLock?.request('screen'); } catch {} }
});
// Test hook: lets automated tests drive the pipeline with synthetic poses.
window.__rv = { W, handleFrame, beginSet, endSet, openWorkout, show, snapshot, data: () => data };
