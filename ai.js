// Client for the optional Ritual AI service (see worker/). The API key lives in the service, never in this app.
import { settings } from './store.js';

export const aiReady = () => !!settings.aiUrl;
const base = () => settings.aiUrl.replace(/\/$/, '');

async function post(path, body, timeout = 30000) {
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), timeout);
  try {
    const r = await fetch(base() + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: ctl.signal });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || `The AI service answered ${r.status}.`);
    return j;
  } catch (e) {
    throw new Error(e.name === 'AbortError' ? 'The AI service took too long. Try again.' : e.message || 'Could not reach the AI service.');
  } finally { clearTimeout(t); }
}
/** { items: [{ name, qty, unit, grams, kcal, protein, carbs, fat, fiber, sugar, satfat, sodium, confidence, note }], questions: [], meal } */
export const aiParseMeal = (text) => post('/food/parse', { text, hour: new Date().getHours() });
export const aiPhotoMeal = (imageBase64, hint = '') => post('/food/photo', { image: imageBase64, hint, hour: new Date().getHours() }, 45000);
export async function aiHealth() {
  const r = await fetch(base() + '/health'); if (!r.ok) throw new Error(`Status ${r.status}`); return r.json();
}

/** Downscale a photo to ≤1024 px JPEG (smaller upload, faster answer). Returns base64 without the data: prefix. */
export function shrinkImage(file, max = 1024) {
  return new Promise((resolve, reject) => {
    const img = new Image(), url = URL.createObjectURL(file);
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.width, img.height)), c = document.createElement('canvas');
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL('image/jpeg', 0.82).split(',')[1]);
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("Couldn't read that image.")); };
    img.src = url;
  });
}
