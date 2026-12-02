// Ritual storage: everything lives on this phone (localStorage), with a one-time migration from RepVision.
import { FOOD_BY_ID } from './foods.js';

const OLD = 'rv.', NEW = 'ritual.';
const get = (k, d) => { try { const v = localStorage.getItem(NEW + k); return v ? JSON.parse(v) : d; } catch { return d; } };
const set = (k, v) => { try { localStorage.setItem(NEW + k, JSON.stringify(v)); return true; } catch { return false; } };

// One-time migration: copy RepVision data across (the old keys are kept as a fallback, never deleted).
try {
  if (!localStorage.getItem(NEW + 'data') && localStorage.getItem(OLD + 'data')) {
    localStorage.setItem(NEW + 'data', localStorage.getItem(OLD + 'data'));
    if (localStorage.getItem(OLD + 'settings')) localStorage.setItem(NEW + 'settings', localStorage.getItem(OLD + 'settings'));
    localStorage.setItem(NEW + 'migratedFrom', 'repvision');
  }
} catch {}

const genCode = () => Array.from({ length: 5 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[Math.floor(Math.random() * 32)]).join('');
export const settings = Object.assign({
  unit: 'kg', voice: true, style: 'motivating', frequency: 'standard', rate: 1, volume: 1, voiceURI: '', cloudVoice: false, aiUrl: '',
  rest: 90, model: 'lite', code: genCode(), smithBar: { kg: 3.9, lb: 8.6 }, barbell: { kg: 20, lb: 45 },
  setsPerExercise: 3, warmupMinutes: 6, stretchMinutes: 6, routineLevel: 2, hasBand: true,
}, get('settings', {}));
if (settings.style === 'hype') settings.style = 'motivating';
export const saveSettings = () => set('settings', settings);
saveSettings();

export let data = Object.assign({
  sets: [], prs: [], sessions: [], routinesDone: [], customRoutines: [], meals: [], water: {}, customFoods: [], recipes: [],
  favorites: [], weights: [], profile: { sex: 'male', age: 30, heightCm: 175, weightKg: 75, activity: 'moderate', goal: 'fitness', targetWeightKg: null, diet: 'none', allergies: [], cuisine: [], custom: {} },
}, get('data', {}));
export function saveData() { return set('data', data); }
export function replaceData(d) { data = d; saveData(); }
export function storageUsedKB() { try { return Math.round((localStorage.getItem(NEW + 'data') || '').length / 1024); } catch { return 0; } }

/** Meals are stored slim: foods from the built-in table keep only what totals need; the rest is restored on edit. */
export function slimItem(it) {
  const base = { foodId: it.foodId, name: it.name, qty: it.qty, unit: it.unit, grams: it.grams, n: it.n, m: it.m, conf: it.conf, src: it.src };
  if (it.prep) base.prep = it.prep;
  return FOOD_BY_ID[it.foodId] ? base : { ...base, units: it.units, per100: it.per100 };
}
export function hydrateItem(it) {
  const f = FOOD_BY_ID[it.foodId];
  return f && !it.per100 ? { ...it, units: f.u, per100: { n: f.n, m: f.m || {} } } : { ...it };
}
