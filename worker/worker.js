// Ritual AI service — a Cloudflare Worker that keeps API keys on the server.
//   GET  /health        → which features are configured
//   POST /food/parse    { text, hour }          → { meal, items[], questions[] }
//   POST /food/photo    { image (base64 JPEG), hint, hour } → same shape
//   POST /tts           { text, voice }         → audio/mpeg (optional, needs OPENAI_API_KEY)
// Secrets (Cloudflare → Worker → Settings → Variables and secrets):
//   ANTHROPIC_API_KEY  required for food features
//   OPENAI_API_KEY     optional, enables the cloud coach voice
//   ALLOWED_ORIGIN     e.g. https://alluriindustries.github.io (requests from other sites are refused)
//   CLAUDE_MODEL       optional, defaults to claude-sonnet-5-5
// Nothing is stored: photos, text and audio pass through and are discarded.

const SCHEMA = `Return ONLY a JSON object, no prose, exactly in this shape:
{"meal":"breakfast"|"lunch"|"dinner"|"snacks"|null,
 "items":[{"name":"common English food name, e.g. masala dosa","qty":number,"unit":"household unit, e.g. piece, cup, bowl, tbsp, slice, g","grams":number,
   "kcal":number,"protein":number,"carbs":number,"fat":number,"fiber":number,"sugar":number,"satfat":number,"sodium":number,
   "confidence":0..1,"note":"short assumption, e.g. 'assumed 1 tsp ghee'"}],
 "questions":["short clarifying question, only when the answer would change calories a lot"]}
Nutrient values are for the whole portion (grams, sodium in mg).`;

const RULES = `You estimate food portions and nutrition for a fitness app's food log.
- List each distinct food separately (rice, dal and curry are three items). Include drinks.
- Estimate realistic household portions. Use typical home-recipe values unless it is clearly restaurant or packaged food.
- Know Indian and South Indian, North American, Asian, Mediterranean, vegetarian and vegan dishes.
- Set confidence below 0.6 when the food, the portion, or hidden oil, sauce or sugar is uncertain, and say why in note.
- Ask a question only when essential (e.g. cooking oil amount, sauce, sugar in a drink). At most 3 questions.
- Never invent foods that were not described or are not visible. If there is no food, return an empty items list.
- These are estimates, not exact values.`;

export default {
  async fetch(req, env) {
    const origin = req.headers.get('origin') || '';
    const allowed = (env.ALLOWED_ORIGIN || '').split(',').map((s) => s.trim()).filter(Boolean);
    const okOrigin = !allowed.length || allowed.includes(origin);
    const cors = { 'access-control-allow-origin': okOrigin && origin ? origin : allowed[0] || '*', 'access-control-allow-methods': 'GET,POST,OPTIONS', 'access-control-allow-headers': 'content-type', vary: 'origin' };
    const json = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: { ...cors, 'content-type': 'application/json' } });
    if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
    if (origin && !okOrigin) return json({ error: 'This service only answers the Ritual app.' }, 403);
    const url = new URL(req.url);

    try {
      if (url.pathname === '/health') return json({ ok: true, food: !!env.ANTHROPIC_API_KEY, tts: !!env.OPENAI_API_KEY });

      if (req.method !== 'POST') return json({ error: 'Not found' }, 404);
      const body = await req.json().catch(() => ({}));

      if (url.pathname === '/food/parse') {
        if (!env.ANTHROPIC_API_KEY) return json({ error: 'Food AI is not configured on the service.' }, 503);
        const text = String(body.text || '').slice(0, 1500);
        if (!text.trim()) return json({ error: 'No text.' }, 400);
        return json(await claude(env, [{ type: 'text', text: `Local hour: ${+body.hour || 12}. The user said: """${text}"""\n\n${SCHEMA}` }]));
      }

      if (url.pathname === '/food/photo') {
        if (!env.ANTHROPIC_API_KEY) return json({ error: 'Food AI is not configured on the service.' }, 503);
        const image = String(body.image || '');
        if (!image || image.length > 2_000_000) return json({ error: 'Photo missing or too large.' }, 400);
        const hint = String(body.hint || '').slice(0, 300);
        return json(await claude(env, [
          { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: image } },
          { type: 'text', text: `Local hour: ${+body.hour || 12}. Identify every food and drink in this photo and estimate portions from visual cues (plate size, utensils, hands).${hint ? ` The user adds: """${hint}"""` : ''}\n\n${SCHEMA}` },
        ]));
      }

      if (url.pathname === '/tts') {
        if (!env.OPENAI_API_KEY) return json({ error: 'Cloud voice is not configured.' }, 503);
        const text = String(body.text || '').slice(0, 600);
        if (!text.trim()) return json({ error: 'No text.' }, 400);
        const voice = /^[a-z]{3,10}$/.test(body.voice || '') ? body.voice : 'alloy';
        // Cache identical lines (rep counts, "Rest's over", intros) so they cost nothing and play instantly next time.
        const cacheKey = new Request(`https://ritual-tts.cache/${voice}/${encodeURIComponent(text)}`);
        const cache = caches.default, hit = await cache.match(cacheKey);
        if (hit) return new Response(hit.body, { headers: { ...cors, 'content-type': 'audio/mpeg', 'x-cache': 'hit' } });
        const r = await fetch('https://api.openai.com/v1/audio/speech', {
          method: 'POST', headers: { authorization: `Bearer ${env.OPENAI_API_KEY}`, 'content-type': 'application/json' },
          body: JSON.stringify({ model: env.TTS_MODEL || 'gpt-4o-mini-tts', voice, input: text, response_format: 'mp3',
            instructions: 'You are a calm, experienced personal trainer in the gym with the user. Warm, clear, conversational, natural pauses. Not over-excited.' }),
        });
        if (!r.ok) return json({ error: `Voice service error ${r.status}` }, 502);
        const audio = await r.arrayBuffer();
        await cache.put(cacheKey, new Response(audio, { headers: { 'content-type': 'audio/mpeg', 'cache-control': 'public, max-age=2592000' } }));
        return new Response(audio, { headers: { ...cors, 'content-type': 'audio/mpeg' } });
      }
      return json({ error: 'Not found' }, 404);
    } catch (e) {
      return json({ error: e.message || 'Service error' }, 500);
    }
  },
};

async function claude(env, content) {
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'x-api-key': env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify({ model: env.CLAUDE_MODEL || 'claude-sonnet-5-5', max_tokens: 1500, system: RULES, messages: [{ role: 'user', content }] }),
  });
  if (!r.ok) throw new Error(`AI error ${r.status}: ${(await r.text()).slice(0, 200)}`);
  const j = await r.json();
  const text = (j.content || []).filter((c) => c.type === 'text').map((c) => c.text).join('');
  const m = text.match(/\{[\s\S]*\}/);
  if (!m) throw new Error('The AI returned an unexpected answer. Try again.');
  const out = JSON.parse(m[0]);
  const num = (v) => (v == null || v === '' || isNaN(+v) ? null : Math.max(0, +v));
  return {
    meal: ['breakfast', 'lunch', 'dinner', 'snacks'].includes(out.meal) ? out.meal : null,
    items: (out.items || []).slice(0, 20).map((i) => ({ name: String(i.name || '').slice(0, 80), qty: num(i.qty) ?? 1, unit: String(i.unit || 'serving').slice(0, 20), grams: num(i.grams) ?? 100,
      kcal: num(i.kcal), protein: num(i.protein), carbs: num(i.carbs), fat: num(i.fat), fiber: num(i.fiber), sugar: num(i.sugar), satfat: num(i.satfat), sodium: num(i.sodium),
      confidence: Math.min(1, num(i.confidence) ?? 0.5), note: String(i.note || '').slice(0, 140) })).filter((i) => i.name),
    questions: (out.questions || []).slice(0, 3).map((q) => String(q).slice(0, 160)),
  };
}
