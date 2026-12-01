# RepVision (web)

An AI form coach that runs in Safari on iPhone. No Mac and no App Store needed.

It does the following:
- Watches you through the camera and counts full-range reps. Half reps are flagged and not counted.
- Grades your form on every rep and talks you through the set.
- Warns you about fatigue and unsafe situations.
- Saves your personal records.
- Streams the workout live to a TV.

Exercises: squat, push-up, bicep curl, shoulder press, deadlift, lunge.

## Use it on iPhone

1. Open the site in **Safari** (not inside another app's browser).
2. Tap **Share › Add to Home Screen**. It then opens full-screen like an app, and iOS keeps its saved data.
3. Allow camera access when asked.

## Put it on a TV

- **Any TV or laptop browser:** open the link shown in the **Live on TV** tab, or open the site and type the 5-letter code. The phone sends its camera and live stats directly to that screen.
- **Apple TV / AirPlay TV:** use Screen Mirroring from Control Center.

## How it works

| File | What it does |
|---|---|
| `core.js` | Analysis engine with no browser code: joint angles, rep counter, form checks, safety monitor, personal records, next-set advice and coach lines |
| `app.js` | The app itself. Camera (`getUserMedia`), MediaPipe Pose Landmarker (on-device, about 30 fps), the Web Speech voice coach, saving to this phone (`localStorage`), and screens. The live TV link uses WebRTC through PeerJS |
| `tests/core.test.mjs` | Engine tests. Run with `node --test tests/core.test.mjs` |

The camera video is processed on the phone. It is only sent anywhere when you connect a TV, and then it goes directly to that TV over WebRTC.

## Data

Workouts are stored in this phone's browser. Use **Settings › Save backup file** now and then.
