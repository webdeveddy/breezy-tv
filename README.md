# Breezy TV

Production-ready 10-foot Fire TV / Android TV streaming application built with React, Vite, TypeScript, Tailwind CSS, and adaptive `hls.js` playback.

## Features

- **10-Foot Stitch UI/UX:** High-contrast `#0B0D12` / `#00D4FF` palette, 5% overscan safe margins, collapsible left navigation rail, and GPU-accelerated focus rings across Home, Title Detail & Episodes, Live TV EPG Guide, Movies, Series, Favorites, Search, and Settings.
- **Deterministic D-Pad & Media Remote Support:** Throttled spatial arrow navigation, predictable Back stepping (`Player → Detail → Browse → Nav Rail`), exact focus restoration, and media keys (`MediaPlayPause`, `MediaRewind`, `MediaFastForward`).
- **Low-Latency Adaptive HLS Engine (`hls.js`):** Tuned Firestick RAM buffer ceilings (`maxMaxBufferLength: 45s`, `backBufferLength: 15s`), Web Worker demuxing, exponential backoff network recovery, multi-CDN source failover, auto-hiding 4s OSD, 10s/30s seek, Quality/Audio/Subtitle/Aspect controls, local Continue Watching (>92% auto-clear), and Next Episode auto-play countdown.
- **Firestick Memory & Speed Optimizations:** Route-level `React.lazy` code splitting with TV skeletons, off-main-thread Web Worker search (`catalogWorker.ts`), `VirtualRow` horizontal DOM windowing, and `TvImage` async decoding + cache.

## Local Development & Production Build

```bash
npm install
npm run dev      # Starts on http://0.0.0.0:3000
npm run lint     # TypeScript strict check
npm run build    # Production bundle in dist/
```

## Packaging & Sideloading to Amazon Fire TV Stick (Capacitor + ADB)

1. Wrap `dist/` into an Android TV / Fire OS APK using Capacitor (run locally after syncing from GitHub):
   ```bash
   npm install @capacitor/core @capacitor/cli @capacitor/android
   npx cap init "Breezy TV" "tv.breezy.app" --web-dir=dist
   npm run build
   npx cap add android
   npx cap sync android
   cd android && ./gradlew assembleDebug
   ```
   *(In `android/app/src/main/AndroidManifest.xml`, ensure `android.software.leanback` (`required="false"`) and the `LEANBACK_LAUNCHER` intent category are declared for the Fire TV launcher.)*

2. Enable **ADB Debugging** & **Apps from Unknown Sources** on the Firestick (`Settings → My Fire TV → Developer Options`), then sideload:
   ```bash
   adb connect <FIRESTICK_IP>:5555
   adb install -r android/app/build/outputs/apk/debug/app-debug.apk
   adb shell monkey -p tv.breezy.app -c android.intent.category.LEANBACK_LAUNCHER 1
   ```

3. Verify 60fps D-pad frame times and memory stability over ADB:
   ```bash
   adb shell dumpsys gfxinfo tv.breezy.app framestats
   adb shell dumpsys meminfo tv.breezy.app
   ```
