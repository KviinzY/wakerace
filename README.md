<div align="center">
  <img src="docs/logo.png" width="92" alt="WakeRace Logo" style="border-radius: 22px;" />
  <h1>WakeRace</h1>
  <p><strong>Wake up first. Or pay the price.</strong></p>
</div>

[![CI](https://github.com/KviinzY/wakerace/actions/workflows/ci.yml/badge.svg)](https://github.com/KviinzY/wakerace/actions/workflows/ci.yml)
[![Release](https://github.com/KviinzY/wakerace/actions/workflows/release.yml/badge.svg)](https://github.com/KviinzY/wakerace/releases/latest)
![Platforms](https://img.shields.io/badge/platforms-Android%20%7C%20iPhone%20%7C%20Web%20%7C%20Rust-F05A37)
[![License: MIT](https://img.shields.io/badge/license-MIT-169C6B.svg)](LICENSE)

**WakeRace v2.0** is a competitive multiplayer & offline solo morning alarm app for **Android**, **iPhone (Free Web App + Apple Shortcuts)**, and **Web**. Create or join shared alarm rooms (**2 to 20 players**), challenge friends with **Daily Dares, 1v1 Live Duels & UNO Reverse**, track **Daily Recaps, Streaks, Quests & Ranks**, and race head-to-head through **10 AI camera exercises** (`Push-ups`, `Chair Dips`, `Squats`, `Sit-ups`, `Jumping Jacks`, `Plank`, `High Knees`, `Lunges`, `Burpees`, `Wall Sit`), live object-detected photo proofs, sound & sensor challenges, and brain sprints.

If you finish last — or DNF before the deadline — **WakeRace enforces real consequences**: blocking distracting apps by category or locking your entire phone with an **Anti-Cheat Tamper Shield** (blocking Android Settings & Uninstall during active penalties), plus **Redemption Tasks** (e.g., 25 push-ups or 15 burpees), Wall of Shame badges, mandatory sleepy selfies, and **Tomorrow's Sabotage**.

*(Srpski: Takmičarska multiplayer alarm aplikacija za Android i iPhone. Svi u sobi imaju zajednički alarm — čim ugasiš zvono ulaziš u trku uživo sa kamerom, AI proverom sklekova i nameštenog kreveta, i kaznama za najsporije. Podrazumevani jezik je engleski sa brzim prebacivanjem na srpski u Podešavanjima.)*

---

## Download & Install (100% Free)

| Platform | How to Use / Install | Details |
| :--- | :--- | :--- |
| **Android** | **[`WakeRace-Android.apk`](https://github.com/KviinzY/wakerace/releases/latest)** | Download & install directly in 5 seconds (enable *"Install unknown apps"* if prompted). Includes native Kotlin `AlarmManager`, `UsageStatsManager`, and `SYSTEM_ALERT_WINDOW` lock overlay. |
| **iPhone (Free)** | **[Open Web App](https://kviinzy.github.io/wakerace/)** + **Apple Shortcuts** | Open **[`kviinzy.github.io/wakerace`](https://kviinzy.github.io/wakerace/)** in Safari → Share → **Add to Home Screen**. Copy your 2 Shortcut links from **Settings** so your iPhone alarm launches WakeRace automatically and Apple Shortcuts locks Instagram/TikTok whenever you lose! |
| **Web / Desktop** | **[GitHub Pages](https://kviinzy.github.io/wakerace/)** or [`WakeRace-Web.zip`](https://github.com/KviinzY/wakerace/releases/latest) | Instant browser build or self-hosted static zip. |
| **Multiplayer Server** | **[Deploy Free to Render](https://render.com/deploy?repo=https://github.com/KviinzY/wakerace)** or [`wakerace-server`](https://github.com/KviinzY/wakerace/releases/latest) | 1-click free cloud server for live multiplayer rooms across phones (`Dockerfile` + `render.yaml` included). |

---

## Host the Multiplayer Server (Already Live!)

The live multiplayer Rust server is already built-in by default at **`https://wakerace-server.onrender.com`** — players never need to enter a server link! Open the app, click **Play as Guest**, tap **Open Party (1-Click)**, and share the 6-character code.

Want to deploy your own private server instance in 1 click?
1. Click **[Deploy to Render](https://render.com/deploy?repo=https://github.com/KviinzY/wakerace)** (Free plan, zero credit card required).
2. *(Optional)* Add `GEMINI_API_KEY` for cloud Gemini Vision fallback alongside free on-device MediaPipe & peer photo voting.
3. Paste your custom URL in WakeRace **Settings → Backend Server URL** (or set GitHub variable `WAKERACE_SERVER_URL`).

---

## For iPhone Users

No paid developer account, PC sideloading, or 7-day re-signing needed:

1. **Install the App on Home Screen**: Open **`https://kviinzy.github.io/wakerace/`** in **Safari** → tap **Share** → **Add to Home Screen**. Sign in and join your friends' room with their invite code.
2. **Set Your Normal iPhone Alarm**: Set a regular iPhone **Clock alarm** (for example `07:00`) matching your room's shared wake-up time.
3. **Auto-Launch Into the Race**: Open the built-in Apple **Shortcuts** app → **Automation** → **`+`** → **Alarm** → **Is Stopped** → select **Run Immediately** → add action **Open URLs** (`https://kviinzy.github.io/wakerace/`).  
   The moment you stop your morning alarm, iPhone launches WakeRace automatically straight into your lobby/live race so you can film push-ups, made bed, and complete your tasks via Safari camera!
4. *(Optional — Free App Blocker)* Open **Settings** inside WakeRace and copy your personal status link (`/api/ios-shortcut/status/YOUR_NAME`). Then in **Shortcuts → Automation → App → Is Opened** (select Instagram, TikTok, YouTube) → **Run Immediately**:
   - **Get Contents of URL** (your status link)
   - **If** `Contents of URL` is `LOCKED` → **Go to Home Screen** (or **Lock Screen**).

---

## Screenshots

| Welcome & Sunrise Brand | Home & Multiplayer Party | Warm Sunrise Alarm | Customize Alarm & Sleep Cycles |
| :---: | :---: | :---: | :---: |
| ![Welcome](docs/screenshots/welcome_v2.png) | ![Home](docs/screenshots/home_v2.png) | ![Alarm Ringing](docs/screenshots/alarm_ring_v2.png) | ![Customize Alarm](docs/screenshots/alarm_builder_v2.png) |

| Friends & 1v1 Live Duels | Daily Recap, Quests & Rank | Penalties & Anti-Tamper Shield | Settings (EN / Srpski) |
| :---: | :---: | :---: | :---: |
| ![Friends](docs/screenshots/friends_v2.png) | ![Daily Recap](docs/screenshots/recap_v2.png) | ![Penalties](docs/screenshots/penalties_v2.png) | ![Settings](docs/screenshots/settings_v2.png) |

---

## Core Features

### Multiplayer Rooms & Auto-Synced Loser Rules
- **Custom Lobbies (2–20 Players)**: Open a room with a 6-character invite code and adjust lobby size cleanly with `- / +`.
- **Smart Auto-Rule**: Automatically syncs to lobby size — **Bottom 1 punished** when `< 5` players, **Bottom 2 punished** when `5+` players (+ all DNFs). Also supports Fixed Bottom N, DNF Only, and Trailing Winner grace timers.
- **Live Squad Standings Drawer**: Slide-over drawer during every race showing each friend's live progress, Dawn Mint `COMPLETED ✓` badges (`1ST`, `2ND`, `3RD`), and `DANGER` warnings.

### 12+ Customizable Morning Missions
- **10 AI Camera Pose Exercises (Dual-Angle Anti-Cheat)**: Push-ups, Chair Dips, Squats, Sit-ups, Jumping Jacks, Plank Hold, High Knees, Lunges, Burpees, and Wall Sit powered by MediaPipe `PoseLandmarker`.
  - **Works Front-Facing AND Side-Profile**: Set your phone steady on the floor directly in front of you (no need for knees/ankles to show) OR horizontally from the side.
  - **Strict Anti-Cheat**: Rejects holding the phone near your face, sitting in a chair, wrist drift across the frame, and phone shaking via accelerometer/`DeviceMotion`.
- **Live On-Device AI Object Detection & Photo Proofs**: Powered locally on-device by MediaPipe `ObjectDetector` (`efficientdet_lite0.tflite`) — draws a live Mint bounding box and auto-verifies when held steady (`Made Bed`, `Glass of Water`, `Brush Teeth`, `Bathroom Sink`) with zero API keys required, plus optional Gemini Vision & Peer Voting for custom/outdoor challenges.
- **Audio & Sensor Missions**: Hairdryer / Vacuum roar, Running Water, Scream Peak (dB), Clap Counter, Voice Wake Phrase, Bright Light Sensor (15s), Barcode / QR Scanner, Shake Phone, Pedometer Steps, GPS Move Outside.
- **Brain Sprints**: Math Sprint, Memory Tile Grid, Typing Speed Race, Stroop Color Reflex.

### Punishments, Rewards & Quality of Life
- **App Blocker & Redemption**: Block Instagram, TikTok, YouTube, WhatsApp, Games, or lock the **Entire Phone** (with Anti-Cheat Tamper Shield) for `1h`, `4h`, `Until Midnight`, or **Until Redemption Task Completed** (e.g., 25 push-ups).
- **Social Consequences**: 24h `"Snoozer of the Day"` Wall of Shame badge, Mandatory Sleepy Selfie, **Tomorrow's Sabotage** (winner picks extra task for tomorrow), Custom Room Dare Debt, and Weekly Stake Pot.
- **Earned Jokers**: Everyone starts with **0 Jokers** and earns **+1 Joker** for every **10 completed alarm challenges** (plus Weekend Free Day room voting).
- **Apple & Samsung Alarm Sounds**: Includes synthesized **Apple** (`Radar`, `Radial`, `Reflection`), **Samsung** (`Homecoming`, `Bixby Alarm`, `Morning Flower`), and Classic tones.
- **Fresh Morning Light UI & Dual Language**: Clean sunlit linen & Sunrise Coral design with smooth spring/slide transitions, **100% English by default** with instant **Serbian (`Srpski`)** toggle in Settings.
- **Friends Hub, 1v1 Live Duels & Global Daily Recap**: Add friends by 6-char code, send 1/day Mandatory dares (with No-Troll Active Hours & ≤30m cap), Custom Offers (Accept/Counter/Decline), 1v1 Live Duels, UNO Reverse payback, Hype/Roast activity feed, Day Grades (`S/A/B/C/F`), Daily Quests, XP/Rank Tiers (`Bronze–Diamond`), and 8 unlockable achievement badges.

---

## Architecture

- **`mobile/`**: React Native (Expo + TypeScript) targeting Android `.apk` and Web (`Fresh Morning Light` UI, MediaPipe Pose & Object detection, native Kotlin `WakeRaceBlocker` Expo config plugin + Apple Shortcuts bridge).
- **`crates/shared` & `crates/server`**: Rust (`Axum` + `SQLite` + `WebSockets` + optional Gemini Vision REST verification) multiplayer race engine and built-in 2–20 player Bot Simulator.
- **`supabase/schema.sql`**: Optional PostgreSQL + Realtime schema.

---

## Running Locally & Testing

```bash
# 1. Start the Rust multiplayer server (listens on http://127.0.0.1:8080)
cargo run -p wakerace-server

# 2. Run Rust tests & static lints
cargo test --workspace
cargo clippy --workspace --all-targets -- -D warnings

# 3. Start the mobile/web app
cd mobile
npm install
npx expo start        # Press 'w' for Web or scan QR with Expo Go

# 4. Run Mobile TypeScript checks, Vitest unit tests, and Web export
npm run typecheck
npm run test
npm run build:web
```

---

## Contributors

- **[@KviinzY](https://github.com/KviinzY)** — Creator & Product Owner

---

## License

MIT — see [LICENSE](LICENSE).
