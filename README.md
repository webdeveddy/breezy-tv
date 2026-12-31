# Breezy TV

Production-ready 10-foot Fire TV / Android TV streaming application built with React, Vite, Express, TypeScript, Tailwind CSS, and adaptive `hls.js` playback.

## Features

- **Zero-Setup Verified Content & DefaultSourcesRegistry:** Pre-loaded, individually toggleable live playlists across Free-to-Air, Global Quick-Start, FAST channels (Pluto TV CA, Plex CA, Samsung TV Plus), and iptv-org category packs (News, Sports, Kids, Documentaries), plus custom M3U URLs, Xtream Codes API, and local HDHomeRun (`http://hdhomerun.local/lineup.m3u`).
- **Lightweight Compressed XMLTV EPG Pipeline:** Stream-decompresses `.xml.gz` EPG feeds (Canada with automatic Open-EPG backup, US, Pluto TV CA, Plex, Samsung TV Plus) off the main thread, parses only active playlist `tvg-id` entries, and respects per-program timezone offsets.
- **Stream Health & Multi-Player Resilience:** Asynchronous non-blocking M3U/M3U8 parser with automatic channel deduplication, failover mirrors, logo caching, dead-stream auto-flagging, `hls.js` exponential backoff retry, and one-click **Open in External Player** (`ACTION_VIEW` intents for VLC, Kodi, and MX Player).
- **Manual-Only Atomic GitHub Updater (`webdeveddy/breezy-tv`):** Zero background polling or startup checks. Only runs when triggered under `Settings → Updates`, scanning GitHub Releases and the `main` branch tree against `local_manifest.json`, staging into `update_staging/`, verifying HTTP 200 / byte size / SHA-256 / Git blob SHA-1 / syntax or APK header, swapping atomically with `active_backup/`, and rolling back cleanly on any failure or cancel.

## Local Development & Production Build

```bash
npm install
npm run dev      # Express + Vite middleware on http://0.0.0.0:3000
npm run lint     # TypeScript strict check
npm run build    # Production bundle in dist/
npm start        # Production Express server (node server.ts)
```

## Publishing Updates to `webdeveddy/breezy-tv` for the Manual Firestick Updater

1. **Publishing a New Compiled Fire TV APK Release:**
   - Bump the version tag (e.g., `v4.3.0`) and create a GitHub Release on `https://github.com/webdeveddy/breezy-tv/releases/new`.
   - Attach your signed `.apk` file (e.g., `breezy-tv-v4.3.0.apk`) and optionally paste its SHA-256 checksum (`sha256sum breezy-tv-v4.3.0.apk`) in the release notes.
   - On Fire TV, navigate to `Settings → Updates`, click **Check for Updates**, review the release notes & APK size, and press **Install Update**.
   - Ensure **Install Unknown Apps** (`REQUEST_INSTALL_PACKAGES`) is enabled for Breezy TV under `Settings → My Fire TV → Developer Options` so Android's `FileProvider` system installer can complete the upgrade.

2. **Pushing Config, Playlist, or UI Asset Updates (No Full Reinstall Required):**
   - Commit and push updated `.json`, `.m3u`, `.m3u8`, `.svg`, `.png`, `.jpg`, `.css`, or `.xml` files to the `main` branch of `webdeveddy/breezy-tv`.
   - When the user clicks **Check for Updates** in `Settings → Updates`, the updater compares remote Git blob SHAs against `local_manifest.json`, lists every modified/added file with exact byte sizes, verifies checksums + syntax in `update_staging/`, and commits atomically.

## Packaging & Sideloading to Amazon Fire TV Stick (Capacitor + ADB)

1. Wrap `dist/` into an Android TV / Fire OS APK using Capacitor:
   ```bash
   npm install @capacitor/core @capacitor/cli @capacitor/android
   npx cap init "Breezy TV" "tv.breezy.app" --web-dir=dist
   npm run build
   npx cap add android
   npx cap sync android
   cd android && ./gradlew assembleDebug
   ```
   *(Declare `android.software.leanback` (`required="false"`), `LEANBACK_LAUNCHER`, and `REQUEST_INSTALL_PACKAGES` + a `FileProvider` entry in `android/app/src/main/AndroidManifest.xml` for Fire TV launcher & APK updates.)*

2. Sideload over ADB:
   ```bash
   adb connect <FIRESTICK_IP>:5555
   adb install -r android/app/build/outputs/apk/debug/app-debug.apk
   adb shell monkey -p tv.breezy.app -c android.intent.category.LEANBACK_LAUNCHER 1
   ```
