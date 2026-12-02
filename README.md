# Ritual

Ritual is an AI personal fitness coach, workout tracker, nutrition assistant and recovery companion. It runs in Safari on iPhone, with no Mac or App Store needed. Open **alluriindustries.github.io/fitmaster**, then tap **Share › Add to Home Screen**.

## What it does

**Workout**
- **Planning:** tap **Start**, pick a muscle group, choose up to 10 exercises, and train them in that order. Exercises cover the MAXUM SX2's Smith machine, barbell rack, dual cable stacks, pull-up bar and dip handles.
- **Camera tracking:** the camera counts full-range reps, grades form and spots safety problems. All of this runs on the phone.
- **Set-by-set history:** before every set, Ritual shows and says what you did for that same set last time. The set table shows warm-up, working and drop sets, the date of that session, and one tap to reuse the weight and reps.
- **Progressive overload:** targets are conservative. Ritual adds a rep when the last set felt easy, and only adds weight after a rep ceiling, by no more than one increment or 5%. It holds or backs off when the set was a grind, form broke down, performance is declining, or you trained the same muscles hard in the last 48 hours.
- **Voice weight entry:** say "forty kilos", "plates sixty", "135 pounds" or "eighty for eight reps".
- **No-camera logging:** a set can always be logged by hand, and you rate how each set felt.

**Warm-up, stretching and recovery**
- **Before a workout:** Ritual recommends a warm-up for the muscles you're about to train. You can start it, customize it or skip it. Your first heavy lift also gets warm-up sets.
- **After a workout:** Ritual recommends stretches for the muscles you trained, ending with slow breathing.
- **Guided player:** every move has an animated demonstration, instructions, target muscles, a countdown timer, voice guidance, safety notes and completion tracking.
- **Standalone use:** warm-ups and stretches work without a workout. The routine builder lets you set muscles, length and difficulty, and save your own routines.

**Voice coach**
- **What it says:** it announces each exercise, reminds you of last time's numbers, gives form and safety cues, counts down, calls rest periods, encourages you without overdoing it, and summarizes the workout.
- **Settings:** voice, speed, volume, how much it talks, coaching style, and on or off.
- **Voice quality:** it uses the best voice on your iPhone. Download an Enhanced or Premium voice for the most natural sound. An optional cloud voice is available through the AI service, with the device voice as a fallback.

**Nutrition**
- **Logging:** log by voice ("for breakfast I had two boiled eggs, a banana and a coffee with milk"), photo, or search.
- **Corrections:** say "actually it was two cups of rice", "remove the coffee" or "add a tablespoon of olive oil".
- **Food data:**
  - A built-in table of common Indian, South Indian, North American, Asian and Mediterranean foods, with values approximated from USDA FoodData Central.
  - Packaged foods from Open Food Facts.
  - Your own custom foods and recipes, plus favourites, recent foods and copying yesterday's meals.
- **Dashboard:** calories, macronutrients, fibre, sugar, saturated fat, sodium, water, vitamins and minerals. Nutrients with no data are shown as missing, not as zero.
- **Targets:** personalised with the Mifflin-St Jeor equation, with safe minimums. You can set your own targets instead. Training calories are not added on top, so activity isn't counted twice.
- **Gap analysis:** shows what's left for the day and suggests realistic foods that fit your diet, allergies, preferred cuisines and the time of day. Gaps are about what you logged, not a diagnosis.
- **Analytics:** daily, weekly and monthly trends, protein on training days versus rest days, most-logged foods, and body weight.

**TV**
- **Browser:** tap the TV icon to show the live camera and stats on any TV or laptop browser.
- **AirPlay:** you can also use AirPlay Screen Mirroring.

## Privacy

Workouts, meals and your profile are stored only on your phone. Use **Profile › Save backup file** now and then. Photos and voice are never stored. The optional AI service keeps its API keys on the server; see `worker/README.md`.

## Development

- No build step: plain ES modules served by GitHub Pages.
- Tests: `node --test tests/*.mjs` covers the rep engine, nutrition parsing and targets, set history and progression, spoken weights, and routines.
- Main files:
  - `core.js`: rep counting, form and safety.
  - `workoutlog.js`: set history and progression.
  - `routines.js`: warm-up and stretching.
  - `nutrition.js` and `foods.js`: the food engine and food table.
  - `coach.js`: voice.
  - `app.js` and `*-ui.js`: the screens.

Ritual gives automated coaching and estimates. It doesn't replace a qualified coach, dietitian or medical advice.
