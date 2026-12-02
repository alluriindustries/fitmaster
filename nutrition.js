// Ritual nutrition engine: targets, portion maths, natural-language meal parsing, corrections, totals,
// gap analysis and food suggestions. Pure JavaScript, no DOM. Tested in tests/nutrition.test.mjs.
import { FOODS } from './foods.js';

export const MACROS = [
  { k: 'kcal', i: 0, label: 'Calories', unit: 'kcal', kind: 'energy' },
  { k: 'p', i: 1, label: 'Protein', unit: 'g', kind: 'min' },
  { k: 'c', i: 2, label: 'Carbohydrates', unit: 'g', kind: 'range' },
  { k: 'f', i: 3, label: 'Fat', unit: 'g', kind: 'range' },
  { k: 'fb', i: 4, label: 'Fibre', unit: 'g', kind: 'min' },
  { k: 's', i: 5, label: 'Sugar', unit: 'g', kind: 'max' },
  { k: 'sf', i: 6, label: 'Saturated fat', unit: 'g', kind: 'max' },
  { k: 'na', i: 7, label: 'Sodium', unit: 'mg', kind: 'max' },
];
export const MICROS = [
  { k: 'ca', label: 'Calcium', unit: 'mg' }, { k: 'fe', label: 'Iron', unit: 'mg' }, { k: 'mg', label: 'Magnesium', unit: 'mg' },
  { k: 'k', label: 'Potassium', unit: 'mg' }, { k: 'va', label: 'Vitamin A', unit: 'µg' }, { k: 'vc', label: 'Vitamin C', unit: 'mg' },
  { k: 'vd', label: 'Vitamin D', unit: 'µg' }, { k: 'b12', label: 'Vitamin B12', unit: 'µg' }, { k: 'fol', label: 'Folate', unit: 'µg' },
  { k: 'zn', label: 'Zinc', unit: 'mg' }, { k: 'o3', label: 'Omega-3', unit: 'g' },
];
export const MEALS = ['breakfast', 'lunch', 'dinner', 'snacks'];
export const round = (v, d = 0) => { const p = 10 ** d; return Math.round(v * p) / p; };
export const dayKey = (d = new Date()) => { const x = new Date(d); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };

// ---------------- Targets ----------------
export const ACTIVITY = { sedentary: [1.2, 'Mostly sitting'], light: [1.375, 'Light exercise 1–3 days a week'], moderate: [1.55, 'Exercise 3–5 days a week'], high: [1.725, 'Hard exercise 6–7 days a week'], athlete: [1.9, 'Training twice a day or physical job'] };
export const GOALS = {
  muscle: ['Muscle building', 1.10, 1.8], fatloss: ['Fat loss', 0.80, 2.0], maintain: ['Weight maintenance', 1, 1.4],
  recomp: ['Body recomposition', 0.95, 2.0], fitness: ['General fitness', 1, 1.4], nutrition: ['Improved nutrition', 1, 1.2],
};
/** Adult reference intakes (RDA/AI) used as daily targets for micronutrients. */
function microTargets(sex, age) {
  const m = sex !== 'female';
  return { ca: age > 50 && !m ? 1200 : age > 70 ? 1200 : 1000, fe: m || age > 50 ? 8 : 18, mg: m ? (age > 30 ? 420 : 400) : (age > 30 ? 320 : 310),
    k: m ? 3400 : 2600, va: m ? 900 : 700, vc: m ? 90 : 75, vd: age > 70 ? 20 : 15, b12: 2.4, fol: 400, zn: m ? 11 : 8, o3: m ? 1.6 : 1.1 };
}
/**
 * Mifflin-St Jeor BMR × activity, adjusted for the goal, with safety floors. Activity is already included here, so
 * exercise calories are NOT added on top later (that would double-count training).
 */
export function computeTargets(p) {
  const w = +p.weightKg || 70, h = +p.heightCm || 170, age = +p.age || 30, female = p.sex === 'female';
  const bmr = 10 * w + 6.25 * h - 5 * age + (female ? -161 : 5);
  const tdee = bmr * (ACTIVITY[p.activity]?.[0] ?? 1.55);
  const goal = GOALS[p.goal] ?? GOALS.fitness;
  const floor = Math.max(female ? 1200 : 1500, bmr * 1.05);
  let kcal = Math.max(floor, tdee * goal[1]);
  if (p.custom?.kcal > 0) kcal = Math.max(1000, +p.custom.kcal);
  kcal = round(kcal / 10) * 10;
  const protein = p.custom?.p > 0 ? +p.custom.p : round(Math.min(2.2, goal[2]) * w);
  const fat = p.custom?.f > 0 ? +p.custom.f : round(kcal * 0.27 / 9);
  const carbs = p.custom?.c > 0 ? +p.custom.c : Math.max(round((kcal - protein * 4 - fat * 9) / 4), 50);
  return {
    kcal, p: protein, c: carbs, f: fat, fb: round(kcal / 1000 * 14), s: round(kcal * 0.10 / 4), sf: round(kcal * 0.10 / 9), na: 2300,
    water: round(w * 35 / 50) * 50, micro: microTargets(female ? 'female' : 'male', age), bmr: round(bmr), tdee: round(tdee),
    floorApplied: kcal === round(floor / 10) * 10 && tdee * goal[1] < floor,
  };
}

// ---------------- Foods, portions, totals ----------------
const MASS = { g: 1, kg: 1000, oz: 28.35, lb: 453.6, mg: 0.001 };
const VOL = { ml: 1, l: 1000 };
/** Grams for qty×unit of a food. Volume falls back to the food's cup density, else water. */
export function gramsFor(food, qty, unit) {
  if (MASS[unit]) return qty * MASS[unit];
  if (food.u[unit] != null) return qty * food.u[unit];
  if (VOL[unit]) return qty * VOL[unit] * (food.u.cup ? food.u.cup / 240 : 1);
  if (unit === 'cup') return qty * 240;
  if (unit === 'tbsp') return qty * 15;
  if (unit === 'tsp') return qty * 5;
  return qty * (food.u[food.d] ?? 100);
}
/** A logged item is self-contained so it still recalculates if the food table changes later. */
export function makeItem(food, qty, unit, extra = {}) {
  const u = unit && (food.u[unit] != null || MASS[unit] || VOL[unit] || ['cup', 'tbsp', 'tsp'].includes(unit)) ? unit : food.d;
  return recalc({ foodId: food.id, name: food.name, qty, unit: u, units: food.u, per100: { n: food.n, m: food.m || {} }, conf: food.conf || 'ref', src: food.src || 'db', ...extra });
}
export function recalc(item) {
  const food = { u: item.units, d: item.unit };
  item.grams = round(gramsFor(food, +item.qty || 0, item.unit), 1);
  const f = item.grams / 100;
  item.n = item.per100.n.map((v) => (v == null ? null : round(v * f, 2)));
  item.m = Object.fromEntries(Object.entries(item.per100.m || {}).map(([k, v]) => [k, round(v * f, 3)]));
  return item;
}
export function totals(items) {
  const n = MACROS.map(() => 0), m = {}, cover = {};
  for (const it of items) {
    it.n.forEach((v, i) => { n[i] += v || 0; });
    for (const mi of MICROS) if (it.m?.[mi.k] != null) { m[mi.k] = (m[mi.k] || 0) + it.m[mi.k]; cover[mi.k] = (cover[mi.k] || 0) + 1; }
  }
  return { n: n.map((v) => round(v, 1)), m, cover, count: items.length };
}

/** Open Food Facts product → food. Their values are per 100 g, sodium in g. */
export function offToFood(p) {
  const nm = p.nutriments || {}, g = (k) => (nm[k] == null || nm[k] === '' ? null : +nm[k]);
  const kcal = g('energy-kcal_100g') ?? (g('energy_100g') != null ? g('energy_100g') / 4.184 : null);
  if (kcal == null) return null;
  const micro = {};
  const add = (k, key, mult) => { const v = g(key); if (v != null) micro[k] = round(v * mult, 3); };
  add('ca', 'calcium_100g', 1000); add('fe', 'iron_100g', 1000); add('k', 'potassium_100g', 1000); add('mg', 'magnesium_100g', 1000);
  add('vc', 'vitamin-c_100g', 1000); add('vd', 'vitamin-d_100g', 1e6); add('va', 'vitamin-a_100g', 1e6); add('b12', 'vitamin-b12_100g', 1e6); add('zn', 'zinc_100g', 1000);
  const serving = +p.serving_quantity > 0 ? +p.serving_quantity : null;
  return {
    id: 'off:' + (p.code || p._id || p.product_name), name: [p.product_name, p.brands?.split(',')[0]].filter(Boolean).join(' · '), aliases: [],
    n: [kcal, g('proteins_100g') ?? 0, g('carbohydrates_100g') ?? 0, g('fat_100g') ?? 0, g('fiber_100g'), g('sugars_100g'), g('saturated-fat_100g'), g('sodium_100g') != null ? g('sodium_100g') * 1000 : null].map((v) => (v == null ? null : round(v, 2))),
    u: serving ? { g: 1, serving } : { g: 1 }, d: serving ? 'serving' : 'g', t: [], meal: 'bls', m: micro, conf: 'label', src: 'off',
    servingText: p.serving_size || null,
  };
}

/** Custom recipe → food: per-100 g values from its ingredients, plus a "serving" unit. */
export function recipeToFood(r, catalog) {
  const items = r.items.map((x) => { const f = findFood(catalog, x.foodId); return f ? makeItem(f, x.qty, x.unit) : null; }).filter(Boolean);
  const grams = items.reduce((a, i) => a + i.grams, 0) || 1, t = totals(items), k = 100 / grams;
  return { id: r.id, name: r.name, aliases: [r.name.toLowerCase()], n: t.n.map((v) => round(v * k, 2)),
    m: Object.fromEntries(Object.entries(t.m).filter(([key]) => t.cover[key] === items.length).map(([key, v]) => [key, round(v * k, 3)])),
    u: { g: 1, serving: round(grams / (r.servings || 1)) }, d: 'serving', t: [...new Set(items.flatMap((i) => findFood(catalog, i.foodId)?.t || []))], meal: 'bls', conf: 'recipe', src: 'recipe' };
}
export const findFood = (catalog, id) => catalog.find((f) => f.id === id);

// ---------------- Natural-language parsing ----------------
const NUMWORDS = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, fifteen: 15, twenty: 20, thirty: 30, forty: 40, fifty: 50, hundred: 100, half: 0.5, quarter: 0.25, couple: 2, few: 3, single: 1, dozen: 12 };
const UNITS = {
  cup: ['cup', 'cups'], bowl: ['bowl', 'bowls', 'katori'], plate: ['plate', 'plates', 'plateful'], glass: ['glass', 'glasses'],
  tbsp: ['tbsp', 'tablespoon', 'tablespoons', 'tbs', 'tblsp'], tsp: ['tsp', 'teaspoon', 'teaspoons'], g: ['g', 'gram', 'grams', 'gm', 'gms', 'gr'],
  kg: ['kg', 'kilo', 'kilos', 'kilogram', 'kilograms'], ml: ['ml', 'millilitre', 'millilitres', 'milliliter', 'milliliters', 'mls'], l: ['l', 'litre', 'litres', 'liter', 'liters'],
  oz: ['oz', 'ounce', 'ounces'], lb: ['lb', 'lbs', 'pound', 'pounds'], slice: ['slice', 'slices'], piece: ['piece', 'pieces', 'pcs', 'pc', 'nos'],
  scoop: ['scoop', 'scoops'], can: ['can', 'cans', 'tin'], handful: ['handful', 'handfuls'], bar: ['bar', 'bars'], serving: ['serving', 'servings', 'portion', 'portions'],
  ladle: ['ladle', 'ladles'], container: ['container', 'containers', 'tub', 'pot'], bottle: ['bottle', 'bottles'], mug: ['mug', 'mugs'], pint: ['pint', 'pints'],
  fillet: ['fillet', 'fillets'], patty: ['patty', 'patties'], cube: ['cube', 'cubes'], square: ['square', 'squares'], shot: ['shot', 'shots'], roll: ['roll', 'rolls'], bag: ['bag', 'bags', 'packet', 'packets'],
};
const UNIT_WORD = Object.fromEntries(Object.entries(UNITS).flatMap(([k, ws]) => ws.map((w) => [w, k])));
const SIZE = { small: 0.75, medium: 1, large: 1.3, big: 1.3, huge: 1.6 };
const PREP = ['boiled', 'fried', 'deep fried', 'grilled', 'baked', 'steamed', 'roasted', 'raw', 'scrambled', 'poached', 'sauteed', 'sautéed', 'air fried', 'toasted', 'homemade', 'restaurant'];
const FILLER = new Set(['i', 'had', 'ate', 'have', 'eaten', 'drank', 'drink', 'for', 'breakfast', 'lunch', 'dinner', 'snack', 'snacks', 'brunch', 'and', 'with', 'of', 'some', 'a', 'an', 'the', 'my', 'then', 'also', 'plus', 'little', 'bit', 'today', 'this', 'morning', 'evening', 'afternoon', 'night', 'just', 'it', 'was', 'were', 'about', 'around', 'like', 'on', 'side', 'in', 'cooked', 'fresh', 'hot', 'cold', 'sweet', 'spicy', 'extra', 'more', 'add', 'added', 'to', 'that', 'at', 'from', 'up', 'me', 'we', 'had,', 'ok', 'okay', 'um', 'uh', 'water', 'glasses', 'glass']);

function aliasIndex(catalog) {
  const idx = [];
  for (const f of catalog) for (const a of new Set([...(f.aliases || []), f.name.toLowerCase()])) idx.push([a.toLowerCase(), f]);
  return idx.sort((x, y) => y[0].length - x[0].length);
}
const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Quantity, unit and size from the words just before (or right after) a food mention. */
export function parseQty(text) {
  let s = ` ${text.toLowerCase().replace(/(\d)\s*-\s*(\d)/g, '$1 $2').replace(/(\d)([a-z])/g, '$1 $2')} `;
  let qty = null, unit = null, size = 1, vague = /\b(some|a bit|a little|bit of|little)\b/.test(s);
  const mixed = s.match(/(\d+)\s+(\d+)\s*\/\s*(\d+)/); // 1 1/2
  const frac = s.match(/(\d+)\s*\/\s*(\d+)/);
  const dec = s.match(/(\d+(?:\.\d+)?)/);
  if (mixed) qty = +mixed[1] + mixed[2] / mixed[3];
  else if (frac) qty = frac[1] / frac[2];
  else if (dec) qty = +dec[1];
  const words = s.trim().split(/[\s,]+/);
  if (qty == null) {
    let total = null;
    for (let i = 0; i < words.length; i++) {
      const w = words[i], v = NUMWORDS[w];
      if (v == null) continue;
      if (w === 'half' && total != null) { total += 0.5; continue; }           // "one and a half"
      if (w === 'hundred' && total != null) { total *= 100; continue; }
      if ((w === 'a' || w === 'an') && (words[i + 1] === 'half' || total != null)) continue;
      total = (total ?? 0) + (w === 'half' && words[i - 1] === 'a' && total == null ? 0.5 : v);
    }
    if (total != null) qty = total;
  }
  for (const w of words) {
    if (!unit && UNIT_WORD[w]) unit = UNIT_WORD[w];
    if (SIZE[w]) size = SIZE[w];
  }
  if (/\bhalf (an? )?avocado\b/.test(s)) { unit = 'half'; qty = 1; }
  return { qty, unit, size, vague };
}

/**
 * Parse a spoken or typed meal into items. Returns { meal, items, questions, unknown }.
 * Every number is an estimate the user can edit before saving.
 */
export function parseMeal(text, catalog = FOODS, now = new Date()) {
  const raw = text.toLowerCase().replace(/[’']/g, "'");
  const mealWord = raw.match(/\b(breakfast|lunch|dinner|snack|snacks|brunch|supper)\b/)?.[1];
  const meal = mealWord ? ({ snack: 'snacks', brunch: 'breakfast', supper: 'dinner' }[mealWord] ?? mealWord) : mealForHour(now.getHours());
  const idx = aliasIndex(catalog);
  const items = [], questions = [], unknown = [];
  let waterMl = 0;
  const chunks = raw.split(/,|;|\band then\b|\bthen\b|\balong with\b|\bplus\b|\band\b(?! a half)|\.(?!\d)/).map((c) => c.trim()).filter(Boolean);
  for (const chunk of chunks) {
    const wm = chunk.match(/(.*)\bwater\b/);
    if (wm && !/coconut water/.test(chunk)) { const q = parseQty(wm[1]); waterMl += (q.qty ?? 1) * (q.unit === 'ml' ? 1 : q.unit === 'l' ? 1000 : 250); continue; }
    // All food mentions in the chunk, longest alias first, non-overlapping.
    const taken = [];
    for (const [alias, food] of idx) {
      const re = new RegExp(`(^|[^a-z])${escRe(alias)}(?=$|[^a-z])`, 'g');
      let m;
      while ((m = re.exec(chunk))) {
        const start = m.index + m[1].length, end = start + alias.length;
        if (taken.some((t) => start < t.end && end > t.start)) continue;
        taken.push({ start, end, food, alias });
      }
    }
    taken.sort((a, b) => a.start - b.start);
    if (!taken.length) {
      const left = chunk.split(/\s+/).filter((w) => !FILLER.has(w) && !NUMWORDS[w] && !UNIT_WORD[w] && !SIZE[w] && !/^\d/.test(w));
      if (left.length) unknown.push(left.join(' '));
      continue;
    }
    taken.forEach((t, i) => {
      const before = chunk.slice(i ? taken[i - 1].end : 0, t.start), after = chunk.slice(t.end, taken[i + 1]?.start ?? chunk.length);
      let q = parseQty(before);
      if (q.qty == null && !q.unit) { const qa = parseQty(after.split(/\b(with|and)\b/)[0]); if (qa.qty != null) q = qa; }
      const prep = PREP.find((p) => before.includes(p) || after.split(/\bwith\b/)[0].includes(p) || t.alias.includes(p));
      const assumed = q.qty == null || q.vague;
      let unit = q.unit;
      if (unit && t.food.u[unit] == null && !MASS[unit] && !VOL[unit] && !['cup', 'tbsp', 'tsp'].includes(unit)) unit = null;
      const qty = round((q.qty ?? 1) * (unit && !['piece', 'large', 'small'].includes(unit) ? 1 : q.size), 2);
      const item = makeItem(t.food, qty, unit || t.food.d, { prep: prep || null, assumed });
      items.push(item);
      if (assumed) questions.push({ itemIndex: items.length - 1, text: `How much ${t.food.name.toLowerCase()}? I assumed ${describeQty(item)}.` });
      if (prep && /fried/.test(prep) && !/fried|fries|pakora|samosa|puri|vada|chips/.test(t.food.id + t.food.name.toLowerCase()))
        questions.push({ itemIndex: items.length - 1, text: `Was the ${t.food.name.toLowerCase()} cooked in much oil? Add oil if so (1 tbsp ≈ 120 kcal).`, addOil: true });
    });
  }
  for (const u of unknown) questions.push({ text: `I couldn't find "${u}". Search for it, or add it as a custom food.`, unknown: u });
  return { meal, items, questions, unknown, waterMl };
}
export function mealForHour(h) { return h < 11 ? 'breakfast' : h < 15 ? 'lunch' : h < 18 ? 'snacks' : 'dinner'; }
export function describeQty(item) {
  const q = round(item.qty, 2), u = item.unit;
  if (u === 'g') return `${q} g`;
  const plural = q !== 1 && !['g', 'ml', 'oz', 'lb', 'kg', 'tbsp', 'tsp'].includes(u) ? (u.endsWith('ch') || u.endsWith('sh') ? 'es' : u === 'patty' ? '' : 's') : '';
  const label = u === 'patty' && q !== 1 ? 'patties' : u + plural;
  return `${q === 0.5 ? '½' : q === 0.25 ? '¼' : q} ${label} (${round(item.grams)} g)`;
}

/**
 * Apply a spoken correction to an editable meal: "actually it was two cups of rice, not one",
 * "remove the coffee", "add one tablespoon of olive oil". Returns { items, said }.
 */
export function applyCorrection(items, text, catalog = FOODS) {
  const t = text.toLowerCase();
  const out = items.map((i) => ({ ...i }));
  // Food words said in the correction ("the coffee" also matches "Coffee with milk").
  const said0 = aliasIndex(catalog).filter(([a]) => new RegExp(`\\b${escRe(a)}\\b`).test(t)).map(([a]) => a);
  const mentioned = (it) => { const f = findFood(catalog, it.foodId); const names = [it.name.toLowerCase(), ...(f?.aliases || [])];
    return said0.some((a) => names.some((nm) => nm === a || new RegExp(`\\b${escRe(a)}\\b`).test(nm))); };
  if (/\b(remove|delete|take out|take off|drop|scratch|cancel|didn'?t have|no)\b/.test(t)) {
    const keep = out.filter((it) => !mentioned(it));
    if (keep.length < out.length) return { items: keep, said: `Removed ${out.filter(mentioned).map((i) => i.name.toLowerCase()).join(', ')}.` };
  }
  // "…, not one" → drop the trailing "not …" part so its number isn't read as the new amount.
  const cleaned = t.replace(/\b(not|instead of)\b[^,.]*$/, '').replace(/\b(actually|sorry|correction|change|make (it|that)|it was|it's|there (was|were)|update)\b/g, ' ');
  const parsed = parseMeal(cleaned, catalog).items;
  if (!parsed.length) return { items: out, said: "I didn't catch a food in that. Try again, or edit the list." };
  const said = [];
  for (const p of parsed) {
    const i = out.findIndex((x) => x.foodId === p.foodId);
    const adding = /\b(add|also|another|plus|extra)\b/.test(t);
    if (i >= 0 && !adding) { out[i] = recalc({ ...out[i], qty: p.qty, unit: p.unit, assumed: false }); said.push(`${out[i].name}: ${describeQty(out[i])}`); }
    else { out.push(p); said.push(`added ${p.name.toLowerCase()} (${describeQty(p)})`); }
  }
  return { items: out, said: said.join('; ') + '.' };
}

// ---------------- Gap analysis & suggestions ----------------
function allowed(food, profile) {
  const t = new Set(food.t || []), diet = profile.diet || 'none', al = new Set(profile.allergies || []);
  if (diet === 'vegetarian' && (t.has('meat') || t.has('fish') || t.has('egg') && !t.has('veg'))) return false;
  if (diet === 'vegetarian' && t.has('egg')) return false;
  if (diet === 'eggetarian' && (t.has('meat') || t.has('fish'))) return false;
  if (diet === 'vegan' && !t.has('vegan')) return false;
  if (diet === 'pescatarian' && t.has('meat')) return false;
  const map = { dairy: 'dairy', eggs: 'egg', nuts: 'nuts', peanuts: 'peanuts', gluten: 'gluten', soy: 'soy', fish: 'fish', shellfish: 'shellfish' };
  return ![...al].some((a) => t.has(map[a] || a));
}
/**
 * Compare today's totals with targets. Gaps are about what has been LOGGED today — never a diagnosis.
 * opts: { hour, profile, recentIds, trainedToday, foods }
 */
export function analyzeDay(tot, targets, opts = {}) {
  const n = tot.n, remaining = targets.kcal - n[0];
  const gaps = [];
  for (const [k, i, label, unit] of [['p', 1, 'protein', 'g'], ['fb', 4, 'fibre', 'g']]) {
    const left = targets[k] - n[i];
    if (left > targets[k] * 0.1) gaps.push({ k, i, label, unit, left: round(left), pct: left / targets[k] });
  }
  const microGaps = [];
  if (tot.count) for (const mi of MICROS) {
    const tgt = targets.micro?.[mi.k]; if (!tgt) continue;
    const covered = (tot.cover[mi.k] || 0) / tot.count;
    if (covered < 0.6) continue; // too little data to say anything
    const left = tgt - (tot.m[mi.k] || 0);
    if (left > tgt * 0.4) microGaps.push({ k: mi.k, label: mi.label, unit: mi.unit, left: round(left, mi.unit === 'g' ? 1 : 0), pct: left / tgt });
  }
  const over = [];
  for (const [k, i, label, unit] of [['s', 5, 'sugar', 'g'], ['sf', 6, 'saturated fat', 'g'], ['na', 7, 'sodium', 'mg']])
    if (n[i] > targets[k]) over.push({ k, label, unit, by: round(n[i] - targets[k]) });

  const parts = [];
  if (remaining >= 0) parts.push(`You have about ${round(remaining / 10) * 10} calories left today.`);
  else parts.push(`You're about ${round(-remaining / 10) * 10} calories over today's target.`);
  if (opts.trainedToday) parts.push(`You trained today and have logged ${round(n[1])} g of protein.`);
  if (gaps.length) parts.push(`You're ${gaps.map((g) => `${g.left} ${g.unit} below your ${g.label} target`).join(' and ')}.`);
  if (over.length) parts.push(`You're over your limit for ${over.map((o) => `${o.label} (by ${o.by} ${o.unit})`).join(' and ')}.`);
  if (!gaps.length && !over.length && remaining >= 0 && n[0] > 0) parts.push('Your protein and fibre are on track.');

  const suggestions = suggestFoods({ remaining, gaps, microGaps, over, targets }, opts);
  return { remaining: round(remaining), gaps, microGaps, over, message: parts.join(' '), suggestions,
    note: 'Gaps are based on the food you have logged today. They are not a diagnosis of a nutrient deficiency.' };
}

export function suggestFoods({ remaining, gaps, microGaps, over }, opts = {}) {
  const hour = opts.hour ?? new Date().getHours(), profile = opts.profile || {}, foods = opts.foods || FOODS;
  if (remaining < 60 && !gaps.length) return [];
  const slot = hour >= 5 && hour < 11 ? 'b' : (hour >= 11 && hour < 15) || (hour >= 18 && hour < 22) ? 'l' : 's';
  const overK = new Set(over.map((o) => o.k)), recent = new Set(opts.recentIds || []);
  const budget = Math.max(remaining, 80);
  const scored = [];
  for (const f of foods) {
    if (!allowed(f, profile) || f.id === 'sugar' || f.id === 'cola' || f.n[0] < 5) continue;
    if (!(f.meal || '').includes(slot) && !(f.meal || '').includes('s')) continue;
    let qty = 1, unit = f.d;
    if (unit === 'g') { unit = f.u.piece ? 'piece' : 'g'; qty = unit === 'g' ? 100 : 1; }
    const it = makeItem(f, qty, unit), kcal = it.n[0];
    if (kcal > budget + 40 || kcal < 30) continue;
    let score = 0;
    for (const g of gaps) score += Math.min(it.n[g.i], g.left) / g.left * (g.k === 'p' ? 3 : 2);
    for (const g of microGaps) score += Math.min(it.m[g.k] || 0, g.left) / g.left * 0.6;
    for (const [k, i, lim] of [['na', 7, 600], ['sf', 6, 6], ['s', 5, 15]]) if ((overK.has(k) || it.n[i] > lim) && it.n[i] > lim * 0.3) score -= 1.2;
    if (!gaps.length) score += 0.5 * (1 - Math.abs(kcal - Math.min(remaining, 400)) / 400);
    if (recent.has(f.id)) score += 0.4;
    if (f.conf === 'ref') score += 0.1;
    scored.push({ food: f, item: it, score });
  }
  scored.sort((a, b) => b.score - a.score);
  const out = [], seenTags = new Set();
  for (const s of scored) {
    const fam = s.food.name.split(/[ (]/)[0];
    if (seenTags.has(fam)) continue;
    seenTags.add(fam);
    const it = s.item, bits = [`${round(it.n[0])} kcal`];
    for (const g of gaps) bits.push(`${round(it.n[g.i])} ${g.unit} ${g.label}`);
    out.push({ foodId: s.food.id, name: s.food.name, qty: it.qty, unit: it.unit, text: `${s.food.name}, ${describeQty(it)}: ${bits.join(', ')}` });
    if (out.length === 3) break;
  }
  return out;
}

/** Day-level helpers for history and analytics. meals: [{ id, date: 'YYYY-MM-DD', meal, items }] */
export function dayTotals(meals, key) { return totals(meals.filter((m) => m.date === key).flatMap((m) => m.items)); }
export function rangeDays(endKey, days) {
  const out = [], d = new Date(endKey + 'T12:00:00');
  for (let i = days - 1; i >= 0; i--) { const x = new Date(d); x.setDate(d.getDate() - i); out.push(dayKey(x)); }
  return out;
}
