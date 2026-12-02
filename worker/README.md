# Ritual AI service (optional)

This small service powers the Ritual features that need an AI model:

- **Photo food recognition:** take or upload a picture of a meal.
- **Smarter meal understanding:** handles dishes the built-in food table doesn't know.
- **Cloud coach voice (optional):** a more natural voice than the iPhone's built-in voices.

It runs on Cloudflare Workers, and Cloudflare's free plan is enough for one person. Your API keys stay inside the service and are never put in the app. Photos, text and audio pass through the service and are not stored.

Everything else in Ritual works without this service.

## Set it up from your iPhone (about 10 minutes)

1. **Get an Anthropic API key.**
   - Go to **console.anthropic.com** and sign up.
   - Add a payment method and **set a monthly spend limit** (Settings › Limits).
   - Open API Keys, then Create Key, and copy the key.
2. **Create the worker.**
   - Go to **dash.cloudflare.com** and sign up for free.
   - Open Workers & Pages and choose Create, then Create Worker. Name it `ritual-ai` and tap Deploy.
3. **Paste the code.**
   - Tap Edit code.
   - Replace everything with the contents of `worker/worker.js` from this repository. On github.com, open the file, tap Raw, then select all and copy.
   - Tap Deploy.
4. **Add the secrets.** In the worker, go to Settings › Variables and Secrets and add:
   - `ANTHROPIC_API_KEY`: your key, added as a **Secret**.
   - `ALLOWED_ORIGIN`: `https://alluriindustries.github.io`
   - *(optional)* `OPENAI_API_KEY`, as a Secret. This enables the cloud voice.
5. **Connect Ritual.**
   - Copy the worker's address. It looks like `https://ritual-ai.<you>.workers.dev`.
   - In Ritual, go to **Profile › AI service**, paste the address and tap **Test connection**.

## Costs and privacy

- **Cloudflare:** the free plan covers personal use.
- **Anthropic:** you pay per request, billed to your own account. Your spend limit caps the total.
- **Optional voice:** you pay OpenAI per spoken line. Repeated lines are cached, so they're only paid for once.
- **Privacy:** requests are only accepted from the Ritual site set in `ALLOWED_ORIGIN`. Nothing is logged or stored by this code.
