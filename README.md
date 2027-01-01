# Breezy TV

**Fast, zero-clutter Live TV & media player built for Fire TV and Android.**

Stream Live TV, FAST channels, and your own playlists effortlessly. Designed from the ground up for 10-foot Fire TV navigation with instant playback, smart categories, and zero setup required.

---

## Key Features

- **Zero-Setup Verified Live TV & FAST Networks:** Pre-loaded, individually toggleable playlists across Pluto TV (CA/US), Plex Live TV (CA/US), Samsung TV Plus (CA/US), The Roku Channel, Tubi Live TV, Free-TV Curated HD, m3u.codes official packs, and iptv-org categories—with compressed `.xml.gz` XMLTV EPG.
- **Multi-Protocol Add Server Wizard & `ServerSyncManager`:** Connect M3U Plus URLs, Xtream Codes API, Stalker/MAG portals, or local HDHomeRun tuners with duplicate normalization and pre-commit live link verification.
- **Native Amazon Fire TV Remote & 10-Foot UI:** Full native key remapping (D-Pad, Select, Back with double-Back exit guard, Menu, Guide, Play/Pause, Rewind/FF channel surf, CH+/CH-, Alexa Voice Search), predictable row-first navigation, high-contrast Gold focus highlight, and 16:9 Fire TV Home launcher banner (`tv_banner.webp` + Vector Drawable fallback).
- **In-Player Live TV Guide & Full-Screen Adaptive Video:** Pull up the Live TV Guide while watching without stopping your stream, fit full-screen without cropping on any TV/phone/foldable, and schedule Sleep Timers (30 / 60 / 90 / 120 / 180 min).
- **Firestick-Lean Storage & Cache Caps:** R8-minified APK with resource shrinking, English-only locale stripping, pure vector adaptive icons & splash screen, 25 MB LRU channel logo disk cache cap, automatic 2-hour expired EPG purge, and one-click **Clear Image & EPG Cache** under `Settings → System & Updates` and `Settings → About Breezy TV`.
- **Manual-Only Atomic GitHub Updater (`webdeveddy/breezy-tv`):** Zero background polling. Only runs when clicked under `Settings → System & Updates`, staging with SHA-256 / Git blob verification and atomic zero-corruption rollback.

---

## Local Development

```bash
npm install
npm run dev      # Express + Vite middleware on http://0.0.0.0:3000
npm run lint     # TypeScript strict check
npm run build    # Lean production bundle in dist/ (strips raw workspace artwork)
npm start        # Production Express server (node server.ts)
```

---

## Building the Minified Firestick-Ready Release APK (Universal + ABI Splits)

```bash
# 1. Build lean web bundle (drops sourcemaps & raw >1MB artwork)
npm run build

# 2. Wrap with Capacitor 6 + copy optimized Fire TV vector assets, WebP banner, R8 rules & manifest
npx cap init "Breezy TV" "tv.breezy.app" --web-dir=dist
npx cap add android
npx cap sync android
rm -rf android/app/src/main/res/drawable-port-* android/app/src/main/res/drawable-land-* \
       android/app/src/main/res/drawable/splash.png \
       android/app/src/main/res/mipmap-*/ic_launcher_foreground.png
cp -rf android-assets/res/* android/app/src/main/res/
cp -f android-assets/AndroidManifest.xml android/app/src/main/AndroidManifest.xml
cp -f android-assets/proguard-rules.pro android/app/proguard-rules.pro
cp -f android-assets/gradle/breezy-release-optimize.gradle android/app/breezy-release-optimize.gradle
cp -f android-assets/java/MainActivity.java android/app/src/main/java/tv/breezy/app/MainActivity.java
echo 'apply from: "breezy-release-optimize.gradle"' >> android/app/build.gradle

# 3. Compile minified release APKs (Universal + ultra-small Firestick armeabi-v7a & arm64-v8a splits)
cd android && ./gradlew assembleRelease -PsplitAbi=true
```

### Sideloading to Amazon Fire TV Stick over ADB

```bash
adb connect <FIRESTICK_IP>:5555
# Firestick Lite / HD / 4K (1st Gen, 32-bit ARM — smallest APK):
adb install -r android/app/build/outputs/apk/release/app-armeabi-v7a-release.apk
# Firestick 4K Max / Cube / Modern Android (64-bit ARM):
adb install -r android/app/build/outputs/apk/release/app-arm64-v8a-release.apk
# Launch on Fire TV:
adb shell monkey -p tv.breezy.app -c android.intent.category.LEANBACK_LAUNCHER 1
```

See [`store_metadata/firetv_listing.md`](./store_metadata/firetv_listing.md) for the complete Amazon Appstore / sideloading store listing, changelog template, and exact asset dimensions.
