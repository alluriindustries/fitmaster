// Ritual voice coach: natural-sounding speech (best on-device voice, or an optional cloud voice through the
// Ritual AI service), with priorities, throttling, varied phrasing, and speech recognition for dictation.

export const STYLES = { calm: 'Calm', motivating: 'Motivating', drill: 'Drill sergeant' };
export const FREQUENCY = { essential: 'Essential only', standard: 'Standard', detailed: 'Detailed' };

/** Rank device voices: Premium/Enhanced/Siri voices sound far more natural than compact ones. */
export function rankVoices(voices) {
  const good = ['ava', 'samantha', 'allison', 'susan', 'zoe', 'evan', 'nathan', 'tom', 'daniel', 'karen', 'moira', 'serena', 'oliver', 'tessa', 'aaron', 'nicky'];
  const score = (v) => (/premium/i.test(v.name) ? 100 : 0) + (/enhanced/i.test(v.name) ? 60 : 0) + (/siri/i.test(v.name) ? 50 : 0) +
    (good.some((g) => v.name.toLowerCase().startsWith(g)) ? 20 : 0) + (/^en[-_](US|CA)/i.test(v.lang) ? 8 : /^en/i.test(v.lang) ? 4 : -100) +
    (v.localService ? 2 : 0) - (/compact|eloquence|bad news|bells|boing|bubbles|cellos|whisper|zarvox|trinoids|organ|albert|fred|junior|ralph|kathy|grandpa|grandma|rocko|shelley|sandy|flo|reed|eddy/i.test(v.name) ? 80 : 0);
  return voices.filter((v) => /^en/i.test(v.lang)).sort((a, b) => score(b) - score(a));
}

/**
 * Lines: { text, prio, key } with prio 0 count · 1 guidance · 2 form cue · 3 safety.
 * `level` says which lines play at each coaching frequency.
 */
export class Coach {
  constructor(getSettings, onLine) {
    this.get = getSettings; this.onLine = onLine || (() => {});
    this.last = {}; this.cur = null; this.audio = null; this.cache = new Map(); this.used = new Map();
  }
  get synth() { return typeof speechSynthesis !== 'undefined' ? speechSynthesis : null; }
  voices() { return this.synth ? rankVoices(this.synth.getVoices()) : []; }
  unlock() { try { const u = new SpeechSynthesisUtterance(' '); u.volume = 0; this.synth?.speak(u); } catch {} }

  /** Pick a phrasing variant not used recently, so the coach doesn't repeat itself. */
  vary(key, options) {
    const n = this.used.get(key) ?? -1, next = (n + 1 + Math.floor(Math.random() * Math.max(1, options.length - 1))) % options.length;
    this.used.set(key, next);
    return options[next];
  }
  allowed(prio, level) {
    const f = this.get().frequency || 'standard';
    if (level === 'detail') return f === 'detailed';
    if (level === 'standard') return f !== 'essential' || prio >= 2;
    return true; // essential
  }
  say(text, prio = 1, key = text, level = 'essential') {
    if (!text) return;
    if (prio > 0) this.onLine(text);
    const s = this.get();
    if (!s.voice || !this.allowed(prio, level)) return;
    const now = Date.now();
    if (prio !== 0 && this.last[key] && now - this.last[key] < 8000) return;
    if (this.busy() && this.cur != null) {
      if (prio === 3 || (prio === 0 && this.cur < 3)) this.stop();
      else if (prio < this.cur) return;
    }
    this.last[key] = now; this.cur = prio;
    if (s.cloudVoice && s.aiUrl) this.cloud(text, prio).catch(() => this.device(text, prio));
    else this.device(text, prio);
  }
  busy() { return (this.synth?.speaking) || (this.audio && !this.audio.paused); }
  device(text, prio) {
    if (!this.synth) return;
    const s = this.get(), u = new SpeechSynthesisUtterance(text);
    const v = this.voices().find((x) => x.voiceURI === s.voiceURI) || this.voices()[0];
    if (v) { u.voice = v; u.lang = v.lang; }
    u.rate = (s.rate || 1) * (prio === 0 ? 1.08 : 1);
    u.pitch = 1; u.volume = s.volume ?? 1;
    u.onend = () => { if (!this.busy()) this.cur = null; };
    setTimeout(() => this.synth.speak(u), this.synth.speaking ? 60 : 0);
  }
  /** Cloud voice through the Ritual AI service; cached so repeated lines play instantly. */
  async cloud(text, prio) {
    const s = this.get();
    let url = this.cache.get(text);
    if (!url) {
      const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), prio === 0 ? 900 : 2500);
      const r = await fetch(`${s.aiUrl.replace(/\/$/, '')}/tts`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text, voice: s.cloudVoiceName || 'alloy' }), signal: ctl.signal });
      clearTimeout(timer);
      if (!r.ok) throw new Error('tts ' + r.status);
      url = URL.createObjectURL(await r.blob());
      if (this.cache.size > 80) { const [k, v] = this.cache.entries().next().value; URL.revokeObjectURL(v); this.cache.delete(k); }
      this.cache.set(text, url);
    }
    this.audio?.pause();
    this.audio = new Audio(url); this.audio.volume = s.volume ?? 1; this.audio.playbackRate = s.rate || 1;
    this.audio.onended = () => { this.cur = null; };
    await this.audio.play();
  }
  /** Warm the cache for lines we know are coming (next exercise intro, rest-over). */
  prefetch(texts) {
    const s = this.get();
    if (!(s.cloudVoice && s.aiUrl)) return;
    for (const t of texts) if (!this.cache.has(t)) this.cloud(t, 1).then(() => this.audio?.pause()).catch(() => {});
  }
  stop() { try { this.synth?.cancel(); } catch {} this.audio?.pause(); this.cur = null; }
}

// ---------- Speech recognition (dictation) ----------
export const canListen = () => typeof window !== 'undefined' && !!(window.SpeechRecognition || window.webkitSpeechRecognition);
/** Listen once. Calls onText(partial, final). Returns stop(). */
export function listen({ onText, onEnd, onError, lang = 'en-US', continuous = false }) {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) { onError?.('unsupported'); return () => {}; }
  const r = new SR();
  r.lang = lang; r.interimResults = true; r.continuous = continuous; r.maxAlternatives = 1;
  let finalText = '';
  r.onresult = (e) => {
    let interim = '';
    for (let i = e.resultIndex; i < e.results.length; i++) {
      if (e.results[i].isFinal) finalText += e.results[i][0].transcript + ' ';
      else interim += e.results[i][0].transcript;
    }
    onText?.((finalText + interim).trim(), false);
  };
  r.onerror = (e) => onError?.(e.error);
  r.onend = () => { onText?.(finalText.trim(), true); onEnd?.(finalText.trim()); };
  try { r.start(); } catch (e) { onError?.(String(e)); }
  return () => { try { r.stop(); } catch {} };
}

// ---------- Spoken numbers & weights ----------
const SMALL = { zero: 0, oh: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fourty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
/** "one hundred and fifteen point five" → 115.5. Leaves digits as they are. */
export function wordsToNumbers(text) {
  const words = text.toLowerCase().replace(/-/g, ' ').split(/\s+/);
  const out = [];
  let cur = null, frac = null, half = false;
  const flush = () => { if (cur != null) out.push(String(cur + (frac != null ? +('0.' + frac) : 0) + (half ? 0.5 : 0))); cur = null; frac = null; half = false; };
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    if (w in SMALL) { if (frac != null) frac += String(SMALL[w]); else cur = (cur ?? 0) + SMALL[w]; continue; }
    if (w === 'hundred' && cur != null) { cur *= 100; continue; }
    if (w === 'thousand' && cur != null) { cur *= 1000; continue; }
    if ((w === 'point' || w === 'dot') && cur != null) { frac = ''; continue; }
    if (w === 'and' && cur != null && /^(a|one)$/.test(words[i + 1] || '') && words[i + 2] === 'half') { half = true; i += 2; continue; }
    if (w === 'and' && cur != null && (words[i + 1] in SMALL)) continue;
    if (w === 'half' && cur == null) { out.push('0.5'); continue; }
    flush(); out.push(w);
  }
  flush();
  return out.join(' ').replace(/(\d+)\s+point\s+(\d+)/g, '$1.$2');
}
/**
 * Parse a spoken weight: "forty kilos", "135 pounds", "plates 40", "stack twenty five", "bodyweight",
 * "total sixty three point nine", "eighty for eight reps". Returns { value, unit, total, bodyweight, reps } or null.
 */
export function parseWeight(text) {
  const t = wordsToNumbers(text.toLowerCase());
  if (/\b(body ?weight|no weight|nothing|none|just me)\b/.test(t)) return { value: 0, bodyweight: true, unit: null, total: false, reps: repsIn(t) };
  const reps = repsIn(t);
  const cleaned = reps != null ? t.replace(/\b(for|times|x)?\s*\d+(\.\d+)?\s*(reps?|repetitions?|times)\b/, ' ') : t;
  const m = cleaned.match(/(\d+(?:\.\d+)?)/);
  if (!m) return reps != null ? { value: null, reps } : null;
  const unit = /\b(kg|kgs|kilo|kilos|kilogram|kilograms)\b/.test(cleaned) ? 'kg' : /\b(lb|lbs|pound|pounds)\b/.test(cleaned) ? 'lb' : null;
  return { value: +m[1], unit, total: /\b(total|including|with the bar|all in)\b/.test(cleaned), bodyweight: false, reps };
}
function repsIn(t) {
  const m = t.match(/(\d+)\s*(reps?|repetitions?|times)\b/) || t.match(/\bfor\s+(\d+)\b/);
  return m ? +m[1] : null;
}
