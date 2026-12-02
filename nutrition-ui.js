// Nutrition tab: daily dashboard, voice / photo / manual logging, editing, gap analysis and suggestions.
import * as N from './nutrition.js';
import { FOODS, FOOD_BY_ID } from './foods.js';
import { settings, data, saveData, slimItem, hydrateItem } from './store.js';
import { $, $$, esc, sheet, closeSheet, toast, ICON, ring, meter, confirmTap } from './ui.js';
import { listen, canListen } from './coach.js';
import { aiReady, aiParseMeal, aiPhotoMeal, shrinkImage } from './ai.js';

let ctx, day = N.dayKey();
export function init(c) {
  ctx = c;
  $('#dayPrev').onclick = () => shiftDay(-1);
  $('#dayNext').onclick = () => shiftDay(1);
  $('#photoCam').onchange = (e) => onPhoto(e.target);
  $('#photoPick').onchange = (e) => onPhoto(e.target);
}
function shiftDay(d) { const x = new Date(day + 'T12:00:00'); x.setDate(x.getDate() + d); const k = N.dayKey(x); if (k <= N.dayKey()) { day = k; render(); } }

// ---------- Catalog: built-in foods + custom foods + recipes ----------
export function catalog() {
  const custom = data.customFoods || [];
  const base = [...FOODS, ...custom];
  return [...base, ...(data.recipes || []).map((r) => N.recipeToFood(r, base))];
}
const targets = () => N.computeTargets(data.profile);
const mealsOn = (k) => data.meals.filter((m) => m.date === k);
const itemsOn = (k) => mealsOn(k).flatMap((m) => m.items);
const trainedOn = (k) => data.sets.some((s) => N.dayKey(new Date(s.date)) === k && (s.type || 'working') === 'working');
// Foods from the cuisines the user likes get a gentle boost in suggestions, alongside what they log often.
const CUISINE_FOODS = {
  Indian: ['dal', 'roti', 'paneer', 'paneercurry', 'palakpaneer', 'chole', 'rajma', 'raita', 'khichdi', 'yogurt', 'lassi', 'chickencurry', 'eggcurry'],
  'South Indian': ['idli', 'dosa', 'sambar', 'upma', 'poha', 'curdrice', 'pongal', 'uttapam', 'rasam', 'yogurt', 'fishcurry'],
  'North American': ['greekyog', 'chickenbreast', 'oatmeal', 'wwbread', 'pb', 'apple', 'blueberry', 'egg', 'sandwich', 'milk2'],
  Asian: ['tofu', 'rice', 'shrimp', 'salmon', 'noodles', 'soymilk', 'edamame', 'sushi'],
  Mediterranean: ['hummus', 'chickpeas', 'lentils', 'feta', 'oliveoil', 'salmon', 'pita', 'salad', 'walnuts', 'greekyog'],
};
const recentIds = () => [...new Set([...data.meals.slice(-40).flatMap((m) => m.items.map((i) => i.foodId)), ...(data.profile.cuisine || []).flatMap((c) => CUISINE_FOODS[c] || [])])];
const confLabel = (c) => ({ ref: '', label: 'label', recipe: 'estimate', ai: 'AI estimate', photo: 'photo estimate' }[c] ?? '');

// ---------- Dashboard ----------
export function render() {
  const t = targets(), tot = N.totals(itemsOn(day)), n = tot.n, isToday = day === N.dayKey();
  $('#dayLabel').textContent = isToday ? 'Today' : new Date(day + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
  $('#dayNext').disabled = isToday;
  const left = t.kcal - n[0], water = data.water[day] || 0;
  const an = N.analyzeDay(tot, t, { hour: isToday ? new Date().getHours() : 19, profile: data.profile, recentIds: recentIds(), trainedToday: trainedOn(day), foods: catalog() });
  const meals = N.MEALS.map((meal) => {
    const entries = mealsOn(day).filter((m) => m.meal === meal), items = entries.flatMap((e) => e.items.map((it, ii) => ({ it, ref: `${data.meals.indexOf(e)}:${ii}` })));
    const kcal = items.reduce((a, x) => a + (x.it.n[0] || 0), 0);
    const yest = (() => { const d = new Date(day + 'T12:00:00'); d.setDate(d.getDate() - 1); return data.meals.filter((m) => m.date === N.dayKey(d) && m.meal === meal); })();
    return `<div class="card meal"><div class="rowbetween"><h3>${meal[0].toUpperCase() + meal.slice(1)}</h3><span class="sub">${Math.round(kcal)} kcal</span></div>
      ${items.map(({ it, ref }) => `<button class="item" data-item="${ref}"><span><b>${esc(it.name)}</b><span class="sub">${esc(N.describeQty(it))}${confLabel(it.conf) ? ` · ${confLabel(it.conf)}` : ''}</span></span><span class="kc">${Math.round(it.n[0])}<small> kcal</small></span></button>`).join('')}
      <div class="row2 tight"><button class="linkbtn" data-add="${meal}">${ICON.plus} Add food</button>${!items.length && yest.length ? `<button class="linkbtn" data-copy="${meal}">Copy yesterday's ${meal}</button>` : ''}</div></div>`;
  }).join('');
  $('#nutritionBody').innerHTML = `
    ${data.profile.set ? '' : '<button class="hint wide" data-go-profile>Set up your profile so Ritual can personalise your calorie and nutrient targets. These are starting defaults.</button>'}
    <div class="card dash">
      ${ring(n[0] / t.kcal, left >= 0 ? Math.round(left).toLocaleString() : `+${Math.round(-left).toLocaleString()}`, left >= 0 ? 'kcal left' : 'kcal over', { over: left < 0 })}
      <div class="dashm">
        <div class="kv1"><span>Eaten</span><b>${Math.round(n[0]).toLocaleString()} kcal</b></div><div class="kv1"><span>Target</span><b>${t.kcal.toLocaleString()} kcal</b></div>
        ${meter('Protein', n[1], t.p, 'g', 'min')}${meter('Carbs', n[2], t.c, 'g', 'range')}${meter('Fat', n[3], t.f, 'g', 'range')}${meter('Fibre', n[4], t.fb, 'g', 'min')}
      </div>
    </div>
    <div class="quick4">
      <button data-log="voice">${ICON.mic}<span>Voice</span></button><button data-log="camera">${ICON.camera}<span>Camera</span></button>
      <button data-log="photo">${ICON.photo}<span>Photo</span></button><button data-log="manual">${ICON.search}<span>Search</span></button>
    </div>
    <div class="card water"><div class="rowbetween"><span><b>Water</b> <span class="sub">${(water / 1000).toFixed(2)} of ${(t.water / 1000).toFixed(1)} L</span></span>
      <span class="row2 tight"><button class="btn ghost sm" data-water="-250" aria-label="Remove 250 ml">−</button><button class="btn ghost sm" data-water="250">${ICON.drop} +250 ml</button></span></div>
      <div class="mbar"><i style="width:${Math.min(100, (water / t.water) * 100)}%;background:var(--blue)"></i></div></div>
    ${n[0] > 0 || isToday ? `<div class="card insight"><h3>${isToday ? 'Today so far' : 'That day'}</h3><p>${esc(an.message)}</p>
      ${an.suggestions.length && isToday ? `<div class="lbl">Ideas that fit what's left</div>${an.suggestions.map((s) => `<button class="sugg" data-sugg="${esc(s.foodId)}" data-qty="${s.qty}" data-unit="${esc(s.unit)}"><span>${esc(s.text)}</span>${ICON.plus}</button>`).join('')}` : ''}
      <p class="sub small">${esc(an.note)}</p></div>` : ''}
    ${meals}
    <details class="card"><summary><b>Limits, vitamins & minerals</b></summary>
      ${meter('Sugar (limit)', n[5], t.s, 'g', 'max')}${meter('Saturated fat (limit)', n[6], t.sf, 'g', 'max')}${meter('Sodium (limit)', n[7], t.na, 'mg', 'max')}
      <div class="microgrid">${N.MICROS.map((mi) => { const cov = tot.cover[mi.k] || 0, v = tot.m[mi.k];
        return `<div class="micro"><span>${mi.label}</span>${cov ? `<b>${mi.unit === 'g' ? (Math.round(v * 10) / 10) : Math.round(v)} ${mi.unit}</b><span class="sub">of ${t.micro[mi.k]} · data for ${cov}/${tot.count} foods</span>` : `<span class="sub">${tot.count ? 'No data for these foods' : '—'}</span>`}</div>`; }).join('')}</div>
      <p class="sub small">"No data" means the foods you logged don't have a reliable value for that nutrient. It doesn't mean you had zero. Targets are general adult reference intakes.</p>
    </details>`;
}

$('#nutritionBody').addEventListener('click', (e) => {
  const b = e.target.closest('button,summary'); if (!b) return;
  if (b.dataset.log) startLog(b.dataset.log);
  else if (b.dataset.add) openSearch(b.dataset.add);
  else if (b.dataset.item) editItem(b.dataset.item);
  else if (b.dataset.water) { data.water[day] = Math.max(0, (data.water[day] || 0) + +b.dataset.water); saveData(); render(); }
  else if (b.dataset.copy) copyYesterday(b.dataset.copy);
  else if (b.dataset.sugg) { const f = catalog().find((x) => x.id === b.dataset.sugg); if (f) addItems(N.mealForHour(new Date().getHours()), [N.makeItem(f, +b.dataset.qty, b.dataset.unit)], 'suggestion'); }
  else if ('goProfile' in b.dataset) ctx.show('profile');
});
function copyYesterday(meal) {
  const d = new Date(day + 'T12:00:00'); d.setDate(d.getDate() - 1);
  const src = data.meals.filter((m) => m.date === N.dayKey(d) && m.meal === meal);
  for (const m of src) data.meals.push({ id: 'm' + Date.now() + Math.random().toString(36).slice(2, 6), date: day, meal, items: m.items.map((i) => ({ ...i })), src: 'copy', at: new Date().toISOString() });
  saveData(); render(); toast(`Copied yesterday's ${meal}.`);
}
function addItems(meal, items, src) {
  if (!items.length) return;
  data.meals.push({ id: 'm' + Date.now(), date: day, meal, items: items.map(slimItem), src, at: new Date().toISOString() });
  for (const it of items) if (!data.favorites.includes(it.foodId) && data.meals.filter((m) => m.items.some((x) => x.foodId === it.foodId)).length >= 4) data.favorites.push(it.foodId);
  if (!saveData()) toast("Couldn't save: this phone's storage for Ritual is full. Export a backup in Profile.");
  else toast(`Added to ${meal}.`);
  render(); ctx.refreshHome();
}

// ---------- Logging entry points ----------
function startLog(kind) {
  if (kind === 'voice') return openVoice();
  if (kind === 'manual') return openSearch(N.mealForHour(new Date().getHours()));
  if (!aiReady()) return explainPhoto();
  $(kind === 'camera' ? '#photoCam' : '#photoPick').click();
}
function explainPhoto() {
  sheet('Photo logging', (el, close) => {
    el.innerHTML = `<p>Recognising food in a photo needs Ritual's AI service, which isn't connected yet. It's a one-time setup in <b>Profile › AI service</b>.</p>
      <p class="sub">Until then, describing the meal works well: "two idlis with sambar and a coffee with milk".</p>
      <div class="sheet-foot col"><button class="btn wide" id="phVoice">Describe it by voice</button><button class="btn ghost wide" id="phSetup">Set up the AI service</button></div>`;
    $('#phVoice', el).onclick = () => { close(); openVoice(); };
    $('#phSetup', el).onclick = () => { close(); ctx.show('profile'); setTimeout(() => $('#aiSection')?.scrollIntoView({ behavior: 'smooth' }), 200); };
  });
}

/** Voice (or typed) description → parsed meal → review. */
function openVoice(prefill = '') {
  let stop = null;
  sheet('Log by voice', (el, close) => {
    el.innerHTML = `<p class="sub">Say what you ate, like "For lunch I had one bowl of rice, half a cup of dal, paneer curry and some yogurt."</p>
      <button class="micbig" id="vMic" aria-label="Start speaking">${ICON.mic}</button>
      <textarea id="vText" rows="3" placeholder="Or type it here">${esc(prefill)}</textarea>
      <div class="sheet-foot"><button class="btn wide" id="vGo">Review</button></div>`;
    const ta = $('#vText', el), mic = $('#vMic', el);
    mic.onclick = () => {
      if (!canListen()) { toast('Voice input needs Safari with Siri & Dictation on. You can type instead.'); return; }
      if (stop) { stop(); return; }
      ctx.coach.stop(); mic.classList.add('listening');
      stop = listen({ continuous: true, onText: (t) => { ta.value = t; }, onEnd: () => { mic.classList.remove('listening'); stop = null; if (ta.value.trim()) go(); },
        onError: (er) => { mic.classList.remove('listening'); stop = null; if (er !== 'no-speech' && er !== 'aborted') toast(er === 'not-allowed' ? 'Allow microphone access for Safari.' : 'Voice stopped. Try again or type.'); } });
    };
    const go = async () => { const t = ta.value.trim(); if (!t) return; stop?.(); close(); await parseAndReview(t); };
    $('#vGo', el).onclick = go;
  }, { onClose: () => stop?.() });
}
async function parseAndReview(text) {
  const local = N.parseMeal(text, catalog());
  if (aiReady() && (local.unknown.length || local.items.some((i) => i.assumed))) {
    toast('Asking the AI service…');
    try { const ai = await aiParseMeal(text); const items = fromAI(ai.items, 'ai'); if (items.length) return review({ meal: ai.meal || local.meal, items, questions: (ai.questions || []).map((q) => ({ text: q })), waterMl: local.waterMl, src: 'voice-ai' }); }
    catch (e) { toast(e.message + ' Using on-device parsing.'); }
  }
  review({ ...local, src: 'voice' });
}
/** AI items → logged items. Prefer our reference values when the food matches; keep the AI estimate otherwise. */
function fromAI(list = [], conf) {
  const cat = catalog();
  return list.filter((x) => x && x.name).map((x) => {
    const grams = +x.grams > 0 ? +x.grams : 100;
    const match = N.parseMeal(x.name, cat).items[0];
    const note = x.note || (x.confidence != null && x.confidence < 0.6 ? 'Uncertain: check this' : '');
    if (match && match.name.toLowerCase().split(/[ (]/)[0] === x.name.toLowerCase().split(/[ (]/)[0]) {
      const f = cat.find((c) => c.id === match.foodId);
      const extra = { conf, note, aiName: x.name, uncertain: x.confidence != null && x.confidence < 0.6 };
      // Keep the household unit the AI used when our food knows it (1 piece, 1 cup), otherwise grams.
      const unitG = f.u[x.unit];
      return unitG && +x.qty > 0 ? N.recalc({ ...N.makeItem(f, +x.qty, x.unit, extra), units: { ...f.u, [x.unit]: grams / +x.qty } }) : N.makeItem(f, Math.round(grams), 'g', extra);
    }
    const k = 100 / grams;
    const per = [x.kcal, x.protein, x.carbs, x.fat, x.fiber, x.sugar, x.satfat, x.sodium].map((v) => (v == null ? null : Math.round(+v * k * 100) / 100));
    const hu = x.unit && x.unit !== 'g' && +x.qty > 0 ? x.unit : null;
    return N.recalc({ foodId: 'ai:' + x.name.toLowerCase(), name: x.name, qty: hu ? +x.qty : grams, unit: hu || 'g', units: hu ? { g: 1, [hu]: grams / +x.qty } : { g: 1 }, per100: { n: per, m: {} }, conf, src: 'ai', note, uncertain: x.confidence != null && x.confidence < 0.6 });
  });
}
async function onPhoto(input) {
  const file = input.files?.[0]; input.value = ''; if (!file) return;
  toast('Looking at your photo…');
  try {
    const b64 = await shrinkImage(file);
    const ai = await aiPhotoMeal(b64);
    const items = fromAI(ai.items, 'photo');
    if (!items.length) { toast("Couldn't spot any food in that photo."); return; }
    review({ meal: ai.meal || N.mealForHour(new Date().getHours()), items, questions: (ai.questions || []).map((q) => ({ text: q })), src: 'photo',
      banner: 'Photo estimates are approximate. Check each item and portion before saving. The photo itself is not stored.' });
  } catch (e) { toast(e.message); }
}

/** Editable meal breakdown with clarifying questions and spoken corrections. */
function review(r) {
  let items = r.items.slice(), meal = r.meal, questions = r.questions || [], waterMl = r.waterMl || 0, stop = null;
  sheet('Check your meal', (el, close) => {
    const draw = (said) => {
      const t = N.totals(items);
      el.innerHTML = `${r.banner ? `<div class="hint small">${esc(r.banner)}</div>` : ''}
        <div class="selectwrap"><select id="rMeal" aria-label="Meal">${N.MEALS.map((m) => `<option ${m === meal ? 'selected' : ''} value="${m}">${m[0].toUpperCase() + m.slice(1)}</option>`).join('')}</select>${ICON.chevron}</div>
        <div class="rlist">${items.map((it, i) => `<div class="ritem ${it.uncertain || it.assumed ? 'unsure' : ''}">
          <div class="rowbetween"><b>${esc(it.name)}</b><button class="iconbtn" data-rm="${i}" aria-label="Remove ${esc(it.name)}">${ICON.close}</button></div>
          <div class="qrow"><input type="number" inputmode="decimal" step="any" min="0" value="${it.qty}" data-q="${i}" aria-label="Amount">
            <div class="selectwrap sm"><select data-u="${i}" aria-label="Unit">${Object.keys(it.units).map((u) => `<option ${u === it.unit ? 'selected' : ''}>${u}</option>`).join('')}</select>${ICON.chevron}</div>
            <span class="sub">${Math.round(it.grams)} g · <b>${Math.round(it.n[0])}</b> kcal · ${Math.round(it.n[1])} g protein</span></div>
          ${it.prep ? `<span class="sub small">${esc(it.prep)}</span>` : ''}${confLabel(it.conf) ? `<span class="badge">${confLabel(it.conf)}</span>` : ''}${it.note ? `<span class="sub small warn">${esc(it.note)}</span>` : ''}</div>`).join('') || '<p class="sub">No foods yet.</p>'}</div>
        ${questions.length ? `<div class="questions">${questions.map((q, i) => `<div class="q"><span>${esc(q.text)}</span>${q.addOil ? `<button class="linkbtn" data-oil="${i}">Add 1 tbsp oil</button>` : ''}${q.unknown ? `<button class="linkbtn" data-find="${esc(q.unknown)}">Search</button>` : ''}</div>`).join('')}</div>` : ''}
        ${waterMl ? `<p class="sub">Also adding ${waterMl} ml of water.</p>` : ''}
        ${said ? `<p class="acc small">${esc(said)}</p>` : ''}
        <div class="row2"><button class="btn ghost mic" id="rFix">${ICON.mic}<span>Say a correction</span></button><input id="rFixText" placeholder='e.g. "remove the coffee"' aria-label="Correction"></div>
        <div class="totline"><b>${Math.round(t.n[0])} kcal</b><span>P ${Math.round(t.n[1])} g · C ${Math.round(t.n[2])} g · F ${Math.round(t.n[3])} g · Fibre ${Math.round(t.n[4])} g</span></div>
        <div class="sheet-foot col"><button class="btn wide" id="rSave" ${items.length || waterMl ? '' : 'disabled'}>Save ${meal}</button><button class="linkbtn" id="rMore">${ICON.plus} Add another food</button></div>`;
      $('#rMeal', el).onchange = (e) => { meal = e.target.value; draw(); };
      $$('[data-rm]', el).forEach((b) => { b.onclick = () => { items.splice(+b.dataset.rm, 1); draw(); }; });
      $$('[data-q]', el).forEach((inp) => { inp.onchange = () => { const i = +inp.dataset.q; items[i] = N.recalc({ ...items[i], qty: Math.max(0, +inp.value || 0), assumed: false }); draw(); }; });
      $$('[data-u]', el).forEach((s) => { s.onchange = () => { const i = +s.dataset.u; items[i] = N.recalc({ ...items[i], unit: s.value }); draw(); }; });
      $$('[data-oil]', el).forEach((b) => { b.onclick = () => { items.push(N.makeItem(FOOD_BY_ID.oil, 1, 'tbsp')); questions.splice(+b.dataset.oil, 1); draw(); }; });
      $$('[data-find]', el).forEach((b) => { b.onclick = () => { close(); openSearch(meal, b.dataset.find, (added) => review({ ...r, items: [...items, ...added], meal, questions: questions.filter((q) => q.unknown !== b.dataset.find) })); }; });
      const fixText = $('#rFixText', el);
      const applyFix = (txt) => { if (!txt.trim()) return; const res = N.applyCorrection(items, txt, catalog()); items = res.items; questions = questions.filter((q) => q.itemIndex == null || items[q.itemIndex]?.assumed); draw(res.said); };
      fixText.onkeydown = (e) => { if (e.key === 'Enter') applyFix(fixText.value); };
      fixText.onchange = () => applyFix(fixText.value);
      $('#rFix', el).onclick = (e) => {
        if (!canListen()) { fixText.focus(); return; }
        const btn = e.currentTarget; if (stop) { stop(); return; }
        btn.classList.add('listening');
        stop = listen({ onText: (t, fin) => { fixText.value = t; if (fin) { btn.classList.remove('listening'); stop = null; applyFix(t); } }, onError: () => { btn.classList.remove('listening'); stop = null; } });
      };
      $('#rSave', el).onclick = () => {
        if (waterMl) data.water[day] = (data.water[day] || 0) + waterMl;
        close(); if (items.length) addItems(meal, items, r.src); else { saveData(); render(); }
        if (day === N.dayKey()) speakGap();
      };
      $('#rMore', el).onclick = () => { close(); openSearch(meal, '', (added) => review({ ...r, items: [...items, ...added], meal, questions })); };
    };
    draw();
  }, { tall: true, onClose: () => stop?.() });
}
function speakGap() {
  const t = targets(), tot = N.totals(itemsOn(day)), left = t.kcal - tot.n[0], pLeft = t.p - tot.n[1];
  ctx.say(left >= 0 ? `Saved. About ${Math.round(left / 10) * 10} calories left today${pLeft > 10 ? `, and ${Math.round(pLeft)} grams of protein to go` : ''}.` : `Saved. You're about ${Math.round(-left / 10) * 10} calories over today's target.`, 1, 'mealsaved', 'standard');
}

// ---------- Search & manual add ----------
function openSearch(meal, query = '', onPicked) {
  sheet('Add food', (el, close) => {
    el.innerHTML = `<div class="searchbox">${ICON.search}<input id="sQ" type="search" placeholder="Search foods, brands, your recipes" value="${esc(query)}" autocomplete="off" aria-label="Search foods"></div>
      <div id="sRes" class="results"></div>
      <div class="row2"><button class="btn ghost" id="sCustom">Custom food</button><button class="btn ghost" id="sRecipe">New recipe</button></div>`;
    const q = $('#sQ', el), res = $('#sRes', el);
    const pick = (f) => { close(); quantitySheet(f, meal, onPicked); };
    const drawResults = () => {
      const term = q.value.trim().toLowerCase(), cat = catalog();
      let list;
      if (!term) {
        const fav = data.favorites.map((id) => cat.find((f) => f.id === id)).filter(Boolean);
        const rec = recentIds().reverse().map((id) => cat.find((f) => f.id === id)).filter((f) => f && !fav.includes(f)).slice(0, 12);
        res.innerHTML = (fav.length ? `<div class="lbl">Favourites</div>${fav.map(row).join('')}` : '') + (rec.length ? `<div class="lbl">Recent</div>${rec.map(row).join('')}` : '') +
          (!fav.length && !rec.length ? '<p class="sub">Type to search. Includes Indian, South Indian, North American, Asian and Mediterranean staples, plus your own foods and recipes.</p>' : '');
      } else {
        const words = term.split(/\s+/);
        list = cat.map((f) => { const hay = [f.name, ...(f.aliases || [])].join(' ').toLowerCase(); const score = words.every((w) => hay.includes(w)) ? (hay.startsWith(term) ? 3 : f.name.toLowerCase().includes(term) ? 2 : 1) : 0; return [f, score]; })
          .filter(([, s]) => s).sort((a, b) => b[1] - a[1]).slice(0, 25).map(([f]) => f);
        res.innerHTML = list.map(row).join('') + (term.length >= 3 ? `<button class="lrow online" id="sOFF">${ICON.search}<span><b>Search packaged foods online</b><span class="sub">Open Food Facts · brand and barcode-label data</span></span></button>` : '');
        const off = $('#sOFF', el); if (off) off.onclick = () => searchOFF(term, res, pick);
      }
      $$('[data-pick]', res).forEach((b) => { b.onclick = () => pick(catalog().find((f) => f.id === b.dataset.pick)); });
      $$('[data-fav]', res).forEach((b) => { b.onclick = (e) => { e.stopPropagation(); const id = b.dataset.fav; data.favorites = data.favorites.includes(id) ? data.favorites.filter((x) => x !== id) : [...data.favorites, id]; saveData(); drawResults(); }; });
    };
    const row = (f) => `<div class="lrow2"><button class="lrow" data-pick="${esc(f.id)}"><span><b>${esc(f.name)}</b><span class="sub">${Math.round(f.n[0])} kcal / 100 g · ${f.d === 'g' ? '100 g' : `1 ${f.d} ≈ ${Math.round(f.u[f.d])} g`}${f.conf === 'recipe' ? ' · typical recipe' : f.src === 'recipe' ? ' · your recipe' : f.src === 'custom' ? ' · your food' : ''}</span></span></button><button class="iconbtn fav ${data.favorites.includes(f.id) ? 'on' : ''}" data-fav="${esc(f.id)}" aria-label="Favourite">${ICON.star}</button></div>`;
    q.oninput = drawResults; drawResults(); setTimeout(() => q.focus(), 50);
    $('#sCustom', el).onclick = () => { close(); customFoodSheet(meal); };
    $('#sRecipe', el).onclick = () => { close(); recipeSheet(); };
  }, { tall: true });
}
async function searchOFF(term, res, pick) {
  res.innerHTML = '<p class="sub">Searching Open Food Facts…</p>';
  try {
    const url = `https://world.openfoodfacts.org/cgi/search.pl?search_terms=${encodeURIComponent(term)}&search_simple=1&action=process&json=1&page_size=20&fields=code,product_name,brands,nutriments,serving_quantity,serving_size`;
    const j = await (await fetch(url)).json();
    const foods = (j.products || []).map(N.offToFood).filter((f) => f && f.name);
    if (!foods.length) { res.innerHTML = '<p class="sub">No packaged foods found. Try a brand name, or add a custom food.</p>'; return; }
    window.__offCache = Object.fromEntries(foods.map((f) => [f.id, f]));
    res.innerHTML = foods.map((f) => `<button class="lrow" data-off="${esc(f.id)}"><span><b>${esc(f.name)}</b><span class="sub">${Math.round(f.n[0])} kcal / 100 g${f.servingText ? ` · serving ${esc(f.servingText)}` : ''} · label data</span></span></button>`).join('');
    $$('[data-off]', res).forEach((b) => { b.onclick = () => pick(window.__offCache[b.dataset.off]); });
  } catch { res.innerHTML = '<p class="sub">Couldn\'t reach Open Food Facts. Check your connection.</p>'; }
}
function quantitySheet(f, meal, onPicked) {
  let qty = f.d === 'g' ? 100 : 1, unit = f.d;
  sheet(f.name, (el, close) => {
    const draw = () => {
      const it = N.makeItem(f, qty, unit);
      el.innerHTML = `<div class="qrow big"><input type="number" inputmode="decimal" step="any" min="0" id="qQty" value="${qty}" aria-label="Amount">
        <div class="selectwrap"><select id="qUnit" aria-label="Unit">${Object.keys(f.u).map((u) => `<option ${u === unit ? 'selected' : ''}>${u}</option>`).join('')}${['ml', 'cup', 'tbsp', 'tsp', 'oz'].filter((u) => !f.u[u]).map((u) => `<option ${u === unit ? 'selected' : ''}>${u}</option>`).join('')}</select>${ICON.chevron}</div></div>
        <div class="totline"><b>${Math.round(it.n[0])} kcal</b><span>${Math.round(it.grams)} g · P ${Math.round(it.n[1])} g · C ${Math.round(it.n[2])} g · F ${Math.round(it.n[3])} g${it.n[4] != null ? ` · Fibre ${Math.round(it.n[4])} g` : ''}</span></div>
        ${f.conf === 'recipe' ? '<p class="sub small">Typical home-recipe values. Restaurant versions are often higher in oil and calories.</p>' : f.conf === 'label' ? '<p class="sub small">From the product label via Open Food Facts.</p>' : ''}
        ${onPicked ? '' : `<div class="selectwrap"><select id="qMeal" aria-label="Meal">${N.MEALS.map((m) => `<option ${m === meal ? 'selected' : ''} value="${m}">${m[0].toUpperCase() + m.slice(1)}</option>`).join('')}</select>${ICON.chevron}</div>`}
        <div class="sheet-foot"><button class="btn wide" id="qAdd">Add</button></div>`;
      $('#qQty', el).onchange = (e) => { qty = Math.max(0, +e.target.value || 0); draw(); };
      $('#qUnit', el).onchange = (e) => { unit = e.target.value; draw(); };
      const m = $('#qMeal', el); if (m) m.onchange = (e) => { meal = e.target.value; };
      $('#qAdd', el).onclick = () => { close(); const item = N.makeItem(f, qty, unit); if (onPicked) onPicked([item]); else addItems(meal, [item], 'manual'); };
    };
    draw();
  });
}
function customFoodSheet(meal) {
  sheet('Custom food', (el, close) => {
    const fields = [['name', 'Name', 'text'], ['serving', 'Serving size (g)', 'number'], ['kcal', 'Calories per serving', 'number'], ['p', 'Protein (g)', 'number'], ['c', 'Carbs (g)', 'number'], ['f', 'Fat (g)', 'number'], ['fb', 'Fibre (g)', 'number'], ['s', 'Sugar (g)', 'number'], ['sf', 'Saturated fat (g)', 'number'], ['na', 'Sodium (mg)', 'number']];
    el.innerHTML = `<p class="sub">Enter values from the label, per serving. Leave unknown ones blank.</p><div class="form2">${fields.map(([k, l, t]) => `<label><span>${l}</span><input id="cf_${k}" type="${t}" ${t === 'number' ? 'inputmode="decimal" step="any" min="0"' : ''}></label>`).join('')}</div>
      <div class="sheet-foot"><button class="btn wide" id="cfSave">Save and add</button></div>`;
    $('#cfSave', el).onclick = () => {
      const v = (k) => { const x = $('#cf_' + k, el).value; return x === '' ? null : +x; };
      const name = $('#cf_name', el).value.trim(), g = v('serving');
      if (!name || !g || v('kcal') == null) { toast('Name, serving size and calories are needed.'); return; }
      const k = 100 / g, per = ['kcal', 'p', 'c', 'f', 'fb', 's', 'sf', 'na'].map((x, i) => (v(x) == null ? (i < 4 ? 0 : null) : Math.round(v(x) * k * 100) / 100));
      const food = { id: 'cf' + Date.now(), name, aliases: [name.toLowerCase()], n: per, u: { g: 1, serving: g }, d: 'serving', t: [], meal: 'bls', m: {}, conf: 'label', src: 'custom' };
      data.customFoods.push(food); saveData(); close(); quantitySheet(food, meal);
    };
  });
}
function recipeSheet() {
  const r = { name: '', servings: 2, items: [] };
  sheet('New recipe', (el, close) => {
    const draw = () => {
      const f = r.items.length ? N.recipeToFood({ ...r, id: 'tmp' }, [...FOODS, ...data.customFoods]) : null;
      el.innerHTML = `<label class="lbl">Name</label><input id="rcName" value="${esc(r.name)}" placeholder="e.g. Mom's sambar">
        <label class="lbl">Servings it makes</label><input id="rcServ" type="number" min="1" value="${r.servings}" inputmode="numeric">
        <div class="lbl">Ingredients</div>${r.items.map((x, i) => { const food = [...FOODS, ...data.customFoods].find((y) => y.id === x.foodId); return `<div class="rowbetween"><span>${esc(food?.name)} · ${x.qty} ${x.unit}</span><button class="iconbtn" data-rm="${i}" aria-label="Remove">${ICON.close}</button></div>`; }).join('') || '<p class="sub">No ingredients yet.</p>'}
        <div class="row2"><input id="rcIng" placeholder='Type or say: "2 cups rice, 1 tbsp ghee"'><button class="btn ghost" id="rcAdd">Add</button></div>
        ${f ? `<p class="sub">Per serving: <b>${Math.round(f.n[0] * f.u.serving / 100)} kcal</b>, ${Math.round(f.n[1] * f.u.serving / 100)} g protein</p>` : ''}
        <div class="sheet-foot"><button class="btn wide" id="rcSave" ${r.items.length ? '' : 'disabled'}>Save recipe</button></div>`;
      $('#rcName', el).oninput = (e) => { r.name = e.target.value; };
      $('#rcServ', el).onchange = (e) => { r.servings = Math.max(1, +e.target.value || 1); draw(); };
      $$('[data-rm]', el).forEach((b) => { b.onclick = () => { r.items.splice(+b.dataset.rm, 1); draw(); }; });
      $('#rcAdd', el).onclick = () => { const p = N.parseMeal($('#rcIng', el).value, [...FOODS, ...data.customFoods]); p.items.forEach((it) => r.items.push({ foodId: it.foodId, qty: it.qty, unit: it.unit })); if (!p.items.length) toast("Didn't recognise those ingredients."); draw(); };
      $('#rcSave', el).onclick = () => { if (!r.name.trim()) { toast('Give the recipe a name.'); return; } data.recipes.push({ id: 'rc' + Date.now(), name: r.name.trim(), servings: r.servings, items: r.items }); saveData(); close(); toast(`Saved "${r.name}". Search for it to log a serving.`); };
    };
    draw();
  }, { tall: true });
}

// ---------- Edit a logged item ----------
function editItem(ref) {
  const [mi, ii] = ref.split(':').map(Number), entry = data.meals[mi]; if (!entry) return;
  let it = hydrateItem(entry.items[ii]);
  sheet(it.name, (el, close) => {
    const draw = () => {
      el.innerHTML = `<div class="qrow big"><input type="number" inputmode="decimal" step="any" min="0" id="eQty" value="${it.qty}" aria-label="Amount">
        <div class="selectwrap"><select id="eUnit" aria-label="Unit">${Object.keys(it.units || { g: 1 }).map((u) => `<option ${u === it.unit ? 'selected' : ''}>${u}</option>`).join('')}</select>${ICON.chevron}</div></div>
        <div class="nutgrid">${N.MACROS.map((m) => `<div><span>${m.label}</span><b>${it.n[m.i] == null ? '—' : Math.round(it.n[m.i] * 10) / 10} ${m.unit}</b></div>`).join('')}
          ${N.MICROS.filter((m) => it.m?.[m.k] != null).map((m) => `<div><span>${m.label}</span><b>${Math.round(it.m[m.k] * 10) / 10} ${m.unit}</b></div>`).join('')}</div>
        <div class="selectwrap"><select id="eMeal" aria-label="Move to meal">${N.MEALS.map((m) => `<option ${m === entry.meal ? 'selected' : ''} value="${m}">${m[0].toUpperCase() + m.slice(1)}</option>`).join('')}</select>${ICON.chevron}</div>
        <div class="sheet-foot col"><button class="btn wide" id="eSave">Save</button><div class="row2"><button class="btn ghost" id="eDup">Duplicate</button><button class="btn danger" id="eDel">Delete</button></div></div>`;
      $('#eQty', el).onchange = (e) => { it = N.recalc({ ...it, qty: Math.max(0, +e.target.value || 0) }); draw(); };
      $('#eUnit', el).onchange = (e) => { it = N.recalc({ ...it, unit: e.target.value }); draw(); };
      $('#eSave', el).onclick = () => {
        const newMeal = $('#eMeal', el).value;
        if (newMeal !== entry.meal) { entry.items.splice(ii, 1); data.meals.push({ id: 'm' + Date.now(), date: entry.date, meal: newMeal, items: [slimItem(it)], src: 'moved', at: new Date().toISOString() }); }
        else entry.items[ii] = slimItem(it);
        cleanup(); close(); render();
      };
      $('#eDup', el).onclick = () => { entry.items.push(slimItem(it)); saveData(); close(); render(); };
      $('#eDel', el).onclick = (e) => confirmTap(e.currentTarget, 'Tap again to delete', () => { entry.items.splice(ii, 1); cleanup(); close(); render(); });
    };
    draw();
  });
}
function cleanup() { data.meals = data.meals.filter((m) => m.items.length); saveData(); }

// ---------- Used by Home and the workout summary ----------
export function homeCard() {
  const k = N.dayKey(), t = targets(), tot = N.totals(itemsOn(k)), left = t.kcal - tot.n[0];
  const an = N.analyzeDay(tot, t, { profile: data.profile, recentIds: recentIds(), trainedToday: trainedOn(k), foods: catalog() });
  return `<div class="card"><div class="rowbetween"><h3>Nutrition</h3><button class="linkbtn" data-go="nutrition">Open</button></div>
    <div class="homenut">${ring(tot.n[0] / t.kcal, left >= 0 ? Math.round(left).toLocaleString() : `+${Math.round(-left)}`, left >= 0 ? 'kcal left' : 'kcal over', { size: 108, over: left < 0 })}
    <div>${meter('Protein', tot.n[1], t.p, 'g', 'min')}<p class="sub small">${esc(an.message)}</p></div></div></div>`;
}
export function postWorkoutHint() {
  const k = N.dayKey(), t = targets(), tot = N.totals(itemsOn(k)), gap = Math.round(t.p - tot.n[1]);
  if (gap <= 10) return `You've logged ${Math.round(tot.n[1])} g of protein today, which is on track for your ${t.p} g target.`;
  const an = N.analyzeDay(tot, t, { profile: data.profile, recentIds: recentIds(), trainedToday: true, foods: catalog() });
  const idea = an.suggestions[0];
  return `You've logged ${Math.round(tot.n[1])} g of protein today, about ${gap} g below your target. A protein-rich meal in the next couple of hours supports recovery${idea ? `, for example ${idea.name.toLowerCase()}` : ''}.`;
}
