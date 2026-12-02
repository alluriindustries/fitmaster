// Profile: nutrition profile & targets, voice coach settings, workout settings, AI service, data.
import * as N from './nutrition.js';
import { settings, saveSettings, data, saveData, replaceData, storageUsedKB } from './store.js';
import { $, $$, esc, toast, confirmTap, ICON } from './ui.js';
import { STYLES, FREQUENCY } from './coach.js';
import { aiHealth } from './ai.js';
import { toUnit } from './core.js';

let ctx;
export function init(c) { ctx = c; }
export function voicesChanged() { if (!$('#profile').hidden) renderVoiceSelect(); }
const opt = (v, label, cur) => `<option value="${esc(v)}" ${String(v) === String(cur) ? 'selected' : ''}>${esc(label)}</option>`;
const sel = (id, options, cur, label) => `<label class="field"><span>${label}</span><div class="selectwrap sm"><select id="${id}">${options.map(([v, l]) => opt(v, l, cur)).join('')}</select>${ICON.chevron}</div></label>`;

export function render() {
  const p = data.profile, u = settings.unit, t = N.computeTargets(p);
  const wDisp = p.weightKg ? Math.round(toUnit(p.weightKg, 'kg', u) * 10) / 10 : '';
  const twDisp = p.targetWeightKg ? Math.round(toUnit(p.targetWeightKg, 'kg', u) * 10) / 10 : '';
  const allergies = ['dairy', 'eggs', 'nuts', 'peanuts', 'gluten', 'soy', 'fish', 'shellfish'];
  const cuisines = ['Indian', 'South Indian', 'North American', 'Asian', 'Mediterranean'];
  $('#profileBody').innerHTML = `
  <section class="card form">
    <h3>Nutrition profile</h3>
    ${sel('pSex', [['male', 'Male'], ['female', 'Female']], p.sex, 'Sex (for energy estimates)')}
    <label class="field"><span>Age</span><input type="number" id="pAge" inputmode="numeric" min="14" max="100" value="${p.age ?? ''}"></label>
    <label class="field"><span>Height (cm)</span><input type="number" id="pH" inputmode="decimal" min="120" max="230" value="${p.heightCm ?? ''}"></label>
    <label class="field"><span>Weight (${u})</span><input type="number" id="pW" inputmode="decimal" step="0.1" value="${wDisp}"></label>
    ${sel('pAct', Object.entries(N.ACTIVITY).map(([k, [, l]]) => [k, l]), p.activity, 'Activity level')}
    ${sel('pGoal', Object.entries(N.GOALS).map(([k, [l]]) => [k, l]), p.goal, 'Goal')}
    <label class="field"><span>Target weight (${u})</span><input type="number" id="pTW" inputmode="decimal" step="0.1" value="${twDisp}" placeholder="optional"></label>
    ${sel('pDiet', [['none', 'No restrictions'], ['vegetarian', 'Vegetarian'], ['eggetarian', 'Vegetarian + eggs'], ['vegan', 'Vegan'], ['pescatarian', 'Pescatarian']], p.diet, 'Diet')}
    <div class="lbl">Allergies & foods to avoid</div>
    <div class="chipset">${allergies.map((a) => `<button class="chipbtn ${p.allergies?.includes(a) ? 'on' : ''}" data-allergy="${a}" aria-pressed="${!!p.allergies?.includes(a)}">${a[0].toUpperCase() + a.slice(1)}</button>`).join('')}</div>
    <div class="lbl">Cuisines you like</div>
    <div class="chipset">${cuisines.map((c) => `<button class="chipbtn ${p.cuisine?.includes(c) ? 'on' : ''}" data-cuisine="${c}" aria-pressed="${!!p.cuisine?.includes(c)}">${c}</button>`).join('')}</div>
    <details><summary>Set my own targets</summary>
      <p class="sub small">Leave blank to use Ritual's calculation.</p>
      <div class="form2">${[['kcal', 'Calories'], ['p', 'Protein (g)'], ['c', 'Carbs (g)'], ['f', 'Fat (g)']].map(([k, l]) => `<label><span>${l}</span><input type="number" inputmode="numeric" data-custom="${k}" value="${p.custom?.[k] ?? ''}"></label>`).join('')}</div>
    </details>
    <div class="targets">
      <div><b>${t.kcal.toLocaleString()}</b><span>kcal</span></div><div><b>${t.p}</b><span>g protein</span></div><div><b>${t.c}</b><span>g carbs</span></div><div><b>${t.f}</b><span>g fat</span></div><div><b>${t.fb}</b><span>g fibre</span></div><div><b>${(t.water / 1000).toFixed(1)}</b><span>L water</span></div>
    </div>
    <p class="sub small">Estimated with the Mifflin-St Jeor equation: resting ${t.bmr.toLocaleString()} kcal, about ${t.tdee.toLocaleString()} kcal a day with your activity. Your activity level already includes training, so workout calories are not added on top. ${t.floorApplied ? 'Your target was raised to a safe minimum.' : ''} Targets never go below safe minimums. For medical conditions, pregnancy or eating disorders, follow your clinician's advice instead.</p>
    <button class="btn wide" id="pSave">Save profile</button>
  </section>

  <section class="card form">
    <h3>Voice coach</h3>
    <label class="field"><span>Voice guidance</span><input type="checkbox" id="vOn" role="switch" ${settings.voice ? 'checked' : ''}></label>
    <label class="field"><span>Voice</span><div class="selectwrap sm"><select id="vVoice"></select>${ICON.chevron}</div></label>
    <label class="field"><span>Speed</span><input type="range" id="vRate" min="0.8" max="1.3" step="0.05" value="${settings.rate}"></label>
    <label class="field"><span>Volume</span><input type="range" id="vVol" min="0.2" max="1" step="0.05" value="${settings.volume}"></label>
    ${sel('vFreq', Object.entries(FREQUENCY), settings.frequency, 'How much it talks')}
    ${sel('vStyle', Object.entries(STYLES), settings.style, 'Coaching style')}
    <label class="field"><span>Cloud voice (via AI service)</span><input type="checkbox" id="vCloud" role="switch" ${settings.cloudVoice ? 'checked' : ''} ${settings.aiUrl ? '' : 'disabled'}></label>
    <button class="btn ghost wide" id="vTest">Test the voice</button>
    <p class="sub small">For the most natural on-device voice, download one: iPhone <b>Settings › Accessibility › Spoken Content › Voices › English</b>, then pick a voice marked Enhanced or Premium (for example Ava or Zoe). It then appears in the list above and works offline.</p>
  </section>

  <section class="card form">
    <h3>Workout</h3>
    ${sel('wUnit', [['kg', 'Kilograms'], ['lb', 'Pounds']], settings.unit, 'Units')}
    <label class="field"><span>Smith bar weight (${u})<small class="sub" style="display:block">Counterbalanced on the SX2</small></span><input type="number" id="wSmith" inputmode="decimal" step="0.1" value="${settings.smithBar[u]}"></label>
    <label class="field"><span>Barbell weight (${u})</span><input type="number" id="wBar" inputmode="decimal" step="0.5" value="${settings.barbell[u]}"></label>
    ${sel('wRest', [30, 45, 60, 75, 90, 120, 150, 180, 240].map((s) => [s, `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`]), settings.rest, 'Rest between sets')}
    ${sel('wSets', [2, 3, 4, 5].map((n) => [n, `${n} sets`]), settings.setsPerExercise, 'Sets for new exercises')}
    ${sel('wWarm', [3, 5, 6, 8, 12].map((n) => [n, `${n} min`]), settings.warmupMinutes, 'Warm-up length')}
    ${sel('wStretch', [3, 5, 6, 8, 12].map((n) => [n, `${n} min`]), settings.stretchMinutes, 'Cool-down length')}
    ${sel('wModel', [['lite', 'Fast'], ['full', 'Accurate']], settings.model, 'Camera tracking')}
  </section>

  <section class="card" id="aiSection">
    <h3>AI service</h3>
    <p class="sub">Photo food recognition, smarter meal understanding and the optional cloud voice run through your own small Ritual AI service. It keeps your API key on the server, never in this app. Setup takes about 10 minutes from your phone; see the guide in the fitmaster repository (worker/README).</p>
    <label class="lbl" for="aiUrl">Service address</label>
    <input id="aiUrl" type="url" inputmode="url" placeholder="https://ritual-ai.yourname.workers.dev" value="${esc(settings.aiUrl)}" autocomplete="off" autocapitalize="off">
    <div class="row2"><button class="btn ghost" id="aiTest">Test connection</button><button class="btn ghost" id="aiSave">Save</button></div>
    <p id="aiMsg" class="sub small">${settings.aiUrl ? 'Saved.' : 'Not connected. Everything else works without it.'}</p>
  </section>

  <section class="card">
    <h3>TV display</h3>
    <p class="sub">Tap the TV icon at the top of any screen to show your workout on a TV, laptop or tablet.</p>
    <button class="btn ghost wide" data-tv>Show on TV</button>
  </section>

  <section class="card">
    <h3>Your data</h3>
    <p class="sub">Everything is stored only on this phone (${storageUsedKB()} KB used). Photos and voice recordings are never stored. Save a backup now and then.</p>
    <div class="row wrap">
      <button class="btn ghost" id="exportBtn">Save backup file</button>
      <label class="btn ghost">Restore backup<input type="file" id="importFile" accept="application/json,.json" hidden></label>
      <button class="btn danger" id="clearBtn">Delete all data</button>
    </div>
    <p id="dataMsg" class="sub small"></p>
  </section>

  <section class="card">
    <h3>About Ritual</h3>
    <p class="sub small">Ritual gives automated coaching from a single camera and food logs. It can't see everything (like a rounded back or grip) and nutrition numbers are estimates. It doesn't replace a qualified coach, dietitian or medical advice. Use safeties or a spotter for heavy lifts, and stop if you feel pain.</p>
  </section>`;
  renderVoiceSelect();
  bind();
}
function renderVoiceSelect() {
  const s = $('#vVoice'); if (!s) return;
  const voices = ctx.coach.voices();
  s.innerHTML = opt('', voices[0] ? `Best available (${voices[0].name})` : 'Device default', settings.voiceURI) + voices.map((v) => opt(v.voiceURI, `${v.name} · ${v.lang}`, settings.voiceURI)).join('');
}
function bind() {
  const p = data.profile, num = (id) => { const v = $(id).value; return v === '' ? null : +v; };
  $$('[data-allergy]').forEach((b) => { b.onclick = () => { const a = b.dataset.allergy; p.allergies = p.allergies?.includes(a) ? p.allergies.filter((x) => x !== a) : [...(p.allergies || []), a]; b.classList.toggle('on'); }; });
  $$('[data-cuisine]').forEach((b) => { b.onclick = () => { const c = b.dataset.cuisine; p.cuisine = p.cuisine?.includes(c) ? p.cuisine.filter((x) => x !== c) : [...(p.cuisine || []), c]; b.classList.toggle('on'); }; });
  $('#pSave').onclick = () => {
    const age = num('#pAge'), h = num('#pH'), w = num('#pW');
    if (!age || age < 14 || !h || h < 120 || !w) { toast('Add your age, height and weight.'); return; }
    Object.assign(p, { sex: $('#pSex').value, age, heightCm: h, weightKg: Math.round(toUnit(w, settings.unit, 'kg') * 10) / 10, activity: $('#pAct').value, goal: $('#pGoal').value,
      targetWeightKg: num('#pTW') ? Math.round(toUnit(num('#pTW'), settings.unit, 'kg') * 10) / 10 : null, diet: $('#pDiet').value, set: true });
    p.custom = {}; $$('[data-custom]').forEach((i) => { if (i.value !== '' && +i.value > 0) p.custom[i.dataset.custom] = +i.value; });
    const last = data.weights.at(-1);
    if (!last || Math.abs(last.kg - p.weightKg) > 0.05) data.weights.push({ date: new Date().toISOString(), kg: p.weightKg });
    saveData(); toast('Profile saved. Targets updated.'); render();
  };
  const s = (key, fn = (v) => v) => (e) => { settings[key] = fn(e.target.type === 'checkbox' ? e.target.checked : e.target.value); saveSettings(); };
  $('#vOn').onchange = s('voice'); $('#vVoice').onchange = s('voiceURI'); $('#vRate').onchange = s('rate', Number); $('#vVol').onchange = s('volume', Number);
  $('#vFreq').onchange = s('frequency'); $('#vStyle').onchange = s('style'); $('#vCloud').onchange = s('cloudVoice');
  $('#vTest').onclick = () => { ctx.coach.unlock(); ctx.coach.stop(); ctx.coach.say("Your next exercise is the seated cable row. Last session, you completed 12 repetitions at 40 kilograms. Aim to match that today.", 1, 'test' + Date.now()); };
  $('#wUnit').onchange = (e) => { settings.unit = e.target.value; saveSettings(); render(); };
  $('#wSmith').onchange = (e) => { const v = +e.target.value; if (v >= 0 && v < 100) { settings.smithBar = { ...settings.smithBar, [settings.unit]: v }; saveSettings(); } };
  $('#wBar').onchange = (e) => { const v = +e.target.value; if (v >= 0 && v < 100) { settings.barbell = { ...settings.barbell, [settings.unit]: v }; saveSettings(); } };
  $('#wRest').onchange = s('rest', Number); $('#wSets').onchange = s('setsPerExercise', Number); $('#wWarm').onchange = s('warmupMinutes', Number); $('#wStretch').onchange = s('stretchMinutes', Number);
  $('#wModel').onchange = (e) => { settings.model = e.target.value; saveSettings(); ctx.resetModel(); };
  $('#aiSave').onclick = () => { settings.aiUrl = $('#aiUrl').value.trim(); if (!settings.aiUrl) settings.cloudVoice = false; saveSettings(); $('#aiMsg').textContent = settings.aiUrl ? 'Saved. Tap Test connection to check it.' : 'Disconnected.'; $('#vCloud').disabled = !settings.aiUrl; };
  $('#aiTest').onclick = async () => {
    settings.aiUrl = $('#aiUrl').value.trim(); saveSettings();
    if (!settings.aiUrl) { $('#aiMsg').textContent = 'Enter the address first.'; return; }
    $('#aiMsg').textContent = 'Testing…';
    try { const h = await aiHealth(); $('#aiMsg').textContent = `Connected. Food AI: ${h.food ? 'ready' : 'missing key'} · cloud voice: ${h.tts ? 'ready' : 'not set up (device voice will be used)'}.`; $('#vCloud').disabled = false; }
    catch (e) { $('#aiMsg').textContent = `Couldn't connect: ${e.message}. Check the address.`; }
  };
  $('#exportBtn').onclick = () => {
    const blob = new Blob([JSON.stringify({ app: 'Ritual', version: 2, exported: new Date().toISOString(), ...data })], { type: 'application/json' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `ritual-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a); a.click(); a.remove();
    $('#dataMsg').textContent = 'Backup created. On iPhone, choose "Save to Files".';
  };
  $('#importFile').onchange = async (e) => {
    const file = e.target.files[0]; if (!file) return;
    try {
      const d = JSON.parse(await file.text());
      if (!Array.isArray(d.sets)) throw new Error('bad');
      const merge = (a = [], b = [], key) => { const have = new Set(a.map(key)); return [...a, ...b.filter((x) => !have.has(key(x)))]; };
      data.sets = merge(data.sets, d.sets, (s) => s.id).sort((a, b) => a.date.localeCompare(b.date));
      data.prs = merge(data.prs, d.prs, (p) => `${p.ex}|${p.type}|${p.date}`);
      for (const k of ['sessions', 'routinesDone', 'customRoutines', 'meals', 'customFoods', 'recipes', 'weights']) data[k] = merge(data[k], d[k], (x) => x.id || x.date + (x.name || ''));
      data.water = { ...(d.water || {}), ...data.water };
      if (d.profile?.set && !data.profile.set) data.profile = d.profile;
      saveData(); $('#dataMsg').textContent = `Restored ${d.sets.length} sets and ${(d.meals || []).length} meals.`;
    } catch { $('#dataMsg').textContent = "That file isn't a Ritual or RepVision backup."; }
    e.target.value = '';
  };
  $('#clearBtn').onclick = (e) => confirmTap(e.currentTarget, 'Tap again to delete everything', () => {
    replaceData({ ...data, sets: [], prs: [], sessions: [], routinesDone: [], customRoutines: [], meals: [], water: {}, customFoods: [], recipes: [], favorites: [], weights: [] });
    $('#dataMsg').textContent = 'All workout and nutrition data deleted. Your profile and settings were kept.';
  });
}
