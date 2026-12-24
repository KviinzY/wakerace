<div align="center">
  <img src="docs/logo.png" width="84" alt="WakeRace Logo" style="border-radius: 20px;" />
  <h1>WakeRace</h1>
  <p><strong>Wake up first. Or pay the price.</strong></p>

  <p>
    <a href="https://github.com/KviinzY/wakerace/releases/latest/download/WakeRace-Android.apk">
      <img src="https://img.shields.io/badge/Download_Android_APK-1--Tap_Install-F05A37?style=for-the-badge&logo=android&logoColor=white" height="44" alt="Download Android APK" />
    </a>
  </p>

  <p>
    <sub>
      <strong>Android:</strong> <a href="https://github.com/KviinzY/wakerace/releases/latest/download/WakeRace-Android.apk">Direct 1-tap APK download</a> ·
      <strong>iPhone / Web:</strong> <a href="https://kviinzy.github.io/wakerace/">kviinzy.github.io/wakerace</a> ·
      <a href="https://github.com/KviinzY/wakerace/releases/latest">All Releases</a>
    </sub>
  </p>
</div>

[![CI](https://github.com/KviinzY/wakerace/actions/workflows/ci.yml/badge.svg)](https://github.com/KviinzY/wakerace/actions/workflows/ci.yml)
[![Release](https://github.com/KviinzY/wakerace/actions/workflows/release.yml/badge.svg)](https://github.com/KviinzY/wakerace/releases/latest)
![Platforms](https://img.shields.io/badge/platforms-Android%20%7C%20iPhone%20%7C%20Web%20%7C%20Rust-F05A37)
[![License: MIT](https://img.shields.io/badge/license-MIT-169C6B.svg)](LICENSE)

**WakeRace** is a competitive multiplayer & 100% offline solo morning alarm app for **Android**, **iPhone (Free Web App + Apple Shortcuts)**, and **Web**. Create or join shared alarm parties (**2 to 20 players**), challenge friends with **Daily Mandatory Dares, Custom Offers, 1v1 Live Duels & UNO Reverse**, launch instant **Solo Quick Challenges** or **Random Daily Drops**, and track **Daily Recaps, Day Grades, Quests, XP/Ranks & Achievement Badges**.

When the alarm rings, silence it and immediately race through **10 AI Camera Exercises** (`Push-ups`, `Chair Dips`, `Squats`, `Sit-ups`, `Jumping Jacks`, `Plank Hold`, `High Knees`, `Lunges`, `Burpees`, `Wall Sit`), live on-device object-detected photo proofs (`Made Bed`, `Brush Teeth`, `Glass of Water`), audio/sensor tasks, and brain sprints. Finish last — or fail before the deadline — and **WakeRace enforces real consequences**: blocking distracting apps by category (**Social**, **Video**, **AI**, **Browsers**) or locking your **Entire Phone** with an **Anti-Cheat Tamper Shield** (blocking Android Settings & Uninstall while locked) until the timer expires or you complete a **Redemption Task** (e.g., 25 push-ups or 15 burpees).

*(Srpski: Takmičarska multiplayer i offline solo alarm aplikacija za Android i iPhone. Otvori sobu jednim klikom, trkaj se sa drugarima ili igraj Solo Brze Izazove i Nasumične Dnevne Dropove uz 10 AI kamera vežbi, Dnevni Recap, 1v1 Duele i realno zaključavanje aplikacija ili celog telefona. Engleski po defaultu uz instant prebacivanje na srpski u Podešavanjima.)*

---

## Download & Play Immediately (100% Free · Zero Setup)

> **Built-in 24/7 Multiplayer Server Included:** You do **not** need to host or configure any server. Download the app, tap **Play as Guest** (or **Solo Mode** completely offline), tap **Open Party (1-Click)**, and share your 6-character code with friends!

| Platform | How to Install / Play | Details |
| :--- | :--- | :--- |
| **Android** | **[1-Tap Download `WakeRace-Android.apk`](https://github.com/KviinzY/wakerace/releases/latest/download/WakeRace-Android.apk)** | Direct 5-second install (enable *"Install unknown apps"* if prompted). Includes native Kotlin exact alarms, real phone ringtones, `UsageStatsManager` app blocker, full-phone lock overlay, Anti-Tamper Shield, and built-in auto-updater. |
| **iPhone (Free)** | **[Open Web App](https://kviinzy.github.io/wakerace/)** + **Apple Shortcuts** | Open **[`kviinzy.github.io/wakerace`](https://kviinzy.github.io/wakerace/)** in Safari → Share → **Add to Home Screen**. Connects straight to the live server with zero paid developer account or sideloading needed. |
| **Web / Desktop** | **[Launch on GitHub Pages](https://kviinzy.github.io/wakerace/)** | Instant browser build ready to test and play right away. |

---

## Screenshots

| Welcome & Sunrise Brand | Home, Solo Hub & Quick Shortcut | Solo Quick Challenge & Mission Chain | Warm Sunrise Alarm |
| :---: | :---: | :---: | :---: |
| ![Welcome](docs/screenshots/welcome_v2.png) | ![Home](docs/screenshots/home_v2.png) | ![Solo Quick](docs/screenshots/solo_quick_v2.png) | ![Alarm Ringing](docs/screenshots/alarm_ring_v2.png) |

| Punishments & App Categories | Random Daily Drops & Pool | Friends & 1v1 Live Duels | Daily Recap, Quests & Rank |
| :---: | :---: | :---: | :---: |
| ![Punishments](docs/screenshots/punishments_v2.png) | ![Daily Drops](docs/screenshots/solo_daily_v2.png) | ![Friends](docs/screenshots/friends_v2.png) | ![Daily Recap](docs/screenshots/recap_v2.png) |

---

## Core Features

### Multiplayer Parties & Auto-Synced Loser Rules
- **1-Click Parties (2–20 Players)**: Tap **Open Party** to get a 6-character invite code and start racing with friends immediately.
- **Smart Auto-Rule**: Automatically scales with your lobby — **Bottom 1 punished** when `< 5` players, **Bottom 2 punished** when `5+` players (+ all DNFs). Also supports **Fixed Bottom 2**, **DNF Only**, and **Trailing Winner (>60s behind)**.
- **Live Squad Standings Drawer**: Slide-over race HUD showing live friend progress, `COMPLETED ✓` badges (`1ST`, `2ND`, `3RD`), and `DANGER` warnings.

### Friends System, 1v1 Live Duels & Daily Recap
- **1-Tap Shareable Friend Links & H2H Stats**: Share a clickable invite link directly to WhatsApp/Viber (or add by 6-char friend code / username), and track mutual streaks, today's reps, and W/L H2H history.
- **4 Challenge Modes & Real Phone Alerts**: **Mandatory Daily Dare** (1/day per friend, cannot decline, 15m–120m countdown with automatic punishment enforcement on expiry), **Custom Offer** (Accept / Counter-Offer / Decline), **1v1 Live Duel** (head-to-head speed race where loser gets locked), and **UNO Reverse** (+50% revenge payback when completed within 15 min) — delivered via real background phone notifications and highlighted urgent spotlight cards.
- **Optional Active Hours (No-Troll DND)**: Off by default (24/7 anytime) and easily toggled ON in Settings to restrict incoming mandatory dares to your preferred hours.
- **Activity Feed & Weekly Leaderboard**: React to friends' workouts with **Hype 🔥** or **Roast 🤡** and climb the weekly points leaderboard.
- **Global Daily Recap**: Automatic **Day Grades (`S / A / B / C / F`)**, 3 **Daily Quests**, **XP & Rank Tiers (`Bronze → Diamond`)**, 10-exercise breakdown, 7-day history chart, personal records, and **8 unlockable achievement badges**.

### 100% Offline Solo Hub — Alarms, Quick Challenges & Daily Drops
- **Solo Morning Alarms**: Full offline alarm clock with your real Android system ringtone, optimal sleep-cycle bedtimes, 5-minute Anti-Oversleep Wake-Up Check, and local punishments.
- **Manual Quick Challenge**: Jump straight in from the Home screen shortcut or Solo Hub — pick a 1-tap preset (**Core & Chest**, **Upper Burn**, **Legs & Cardio**, **Morning Start**) or build a custom chain and start live AI camera tracking immediately.
- **Random Daily Drops**: Surprise challenges trigger at hidden random times inside your chosen daily window so discipline lasts all day, not just at 07:00.

### 10 AI Camera Exercises & 25+ Customizable Morning Missions
- **10 On-Device AI Pose Exercises**: `Push-ups`, `Chair Dips`, `Squats`, `Sit-ups`, `Jumping Jacks`, `Plank Hold`, `High Knees`, `Lunges`, `Burpees`, and `Wall Sit Hold` powered by MediaPipe `PoseLandmarker` — works front-facing, side-profile, and close-range with anti-cheat motion checks and real-time audio coach cues.
- **Live On-Device AI Object Proofs**: Local MediaPipe `ObjectDetector` verifies `Made Bed`, `Brush Teeth`, and `Glass of Water` on-device with zero API keys required, plus peer photo voting for custom/outdoor proofs.
- **Audio, Sensor & Brain Sprints**: Hairdryer / Vacuum roar, Running Water, Clap Counter, Scream Peak (dB), Voice Wake Phrase, Bright Light Sensor, Barcode / QR Scanner, Shake Phone, Pedometer Steps, GPS Move Outside, Math Sprint, Memory Tile Grid, Typing Speed Race, and Stroop Color Reflex.

### Real Punishments, App Categories & Anti-Tamper Shield
- **1-Tap Category Presets & Specific Apps**: Block entire categories — **Social** (`Instagram`, `TikTok`, `Snapchat`, `Reddit`, `X`, `WhatsApp`, `Viber`, `Discord`, `Telegram`), **Video** (`YouTube`, `Netflix`, `Twitch`, `Spotify`), **AI** (`ChatGPT`, `Gemini`, `Claude`), and **Browsers** (`Chrome`, `Brave`) — or toggle any individual app.
- **Full Phone Lockdown & Anti-Tamper Shield**: Lock the entire phone (emergency calls stay available) for `30m / 1h / 2h / 4h` while blocking Android Settings & Uninstall so nobody can cheat an active punishment.
- **Redemption Tasks & Social Consequences**: Unlock early by completing a chosen redemption exercise (12 options, default 25 push-ups), plus optional Wake-Up Tax, Cold Shower Proof, Earlier Alarm Tomorrow, Public Room Roast, 24h `"Snoozer of the Day"` badge, Mandatory Morning Selfie, and **Tomorrow's Sabotage**.
- **Fresh Morning Light UI & Dual Language**: Clean sunlit linen & Sunrise Coral design with smooth spring animations, **English** by default with instant **Serbian (`Srpski`)** switch in Settings.

---

## For iPhone Users (Free Web App + Apple Shortcuts)

No paid developer account, PC sideloading, or 7-day re-signing needed:

1. **Add to Home Screen**: Open **`https://kviinzy.github.io/wakerace/`** in **Safari** → tap **Share** → **Add to Home Screen**.
2. **Set Your Normal iPhone Alarm**: Set a regular iPhone **Clock alarm** matching your room's wake-up time.
3. **Auto-Launch WakeRace**: Open Apple **Shortcuts** → **Automation** → **`+`** → **Alarm** → **Is Stopped** → **Run Immediately** → **Open URLs** (`https://kviinzy.github.io/wakerace/`). Stopping your morning alarm immediately opens WakeRace right into your live race!

---

## Architecture

- **`mobile/`**: React Native (Expo + TypeScript) targeting Android `.apk` and Web (`Fresh Morning Light` UI, MediaPipe Pose & Object detection, native Kotlin `WakeRaceBlocker` Expo config plugin).
- **`crates/shared` & `crates/server`**: Rust (`Axum` + `SQLite` + `WebSockets` + optional Gemini Vision REST verification) multiplayer race & friends engine.
- **`supabase/schema.sql`**: Optional PostgreSQL + Realtime schema.

<details>
<summary><strong>Advanced: Self-Host Your Own Private Server or Build Locally (Optional)</strong></summary>

WakeRace already connects automatically to the live 24/7 cloud server — you only need this if you want to run your own private instance or contribute code:

1. **1-Click Cloud Deploy**: Click **[Deploy to Render](https://render.com/deploy?repo=https://github.com/KviinzY/wakerace)** (Free tier) and paste your custom URL in **Settings → Backend Server URL**.
2. **Local Development**:
```bash
# 1. Start the Rust multiplayer server (http://127.0.0.1:8080)
cargo run -p wakerace-server

# 2. Run Rust tests & lints
cargo test --workspace
cargo clippy --workspace --all-targets -- -D warnings

# 3. Start & test the mobile/web app
cd mobile
npm install
npm run typecheck
npm run test
npx expo start
```

</details>

---

## License

MIT — see [LICENSE](LICENSE).
