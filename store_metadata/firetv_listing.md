# Breezy TV — Amazon Appstore & Fire TV Sideloading Store Listing

## App Identity
- **App Name:** Breezy TV
- **Package ID:** `tv.breezy.app`
- **Category:** Entertainment / Video & Streaming
- **Tagline:** Fast, zero-clutter Live TV & media player built for Fire TV and Android.
- **License:** 100% Free & Open Source (MIT)
- **Repository:** `https://github.com/webdeveddy/breezy-tv`

---

## Short Description (Under 250 Characters)
Stream Live TV, FAST channels, and your own playlists effortlessly. Designed from the ground up for 10-foot Fire TV navigation with instant playback, smart categories, and zero setup required.

---

## Full Store & Sideloading Description
Breezy TV is a fast, lightweight, 100% open-source Live TV and media player built specifically for Amazon Fire TV Stick, Fire TV Cube, Android TV, tablets, foldables, and mobile phones.

Start watching right out of the box with verified, daily auto-updated FAST networks and official Free-to-Air broadcasters—or connect your own M3U Plus playlists, Xtream Codes accounts, Stalker/MAG portals, and local HDHomeRun tuners with pre-commit live link verification.

Every Firestick remote button is natively mapped for crisp, predictable 10-foot navigation, complete with high-visibility focus highlights, an In-Player Live TV Guide you can browse while watching, automatic sleep timers, and strict storage caps engineered for 8GB and 16GB Firesticks.

---

## Key Feature Bullets (Amazon Appstore / Release Notes)
- **Zero-Setup Verified Channels:** Instant access to Pluto TV, Plex Live TV, Samsung TV Plus, The Roku Channel, Tubi Live TV, Free-TV HD, and official Free-to-Air packs with compressed XMLTV EPG.
- **Bring Your Own Servers:** Built-in Add Server Wizard supporting M3U Plus, Xtream Codes API, Stalker/MAG Portals, and local HDHomeRun devices with live verification before saving.
- **True 10-Foot Firestick Remote Control:** Native mapping for D-Pad, Select, Back (with double-Back exit guard), Menu, Guide, Play/Pause, Rewind/Fast Forward channel surfing, CH+/CH-, and Alexa Voice Search.
- **In-Player Live TV Guide:** Open the schedule drawer while your current channel keeps playing uninterrupted, filter by smart categories, and jump straight to another stream.
- **Universal Full-Screen Adaptive Video:** Automatically fits full-screen without cropping on Fire TV, ultrawide phones, tablets, and foldables—with built-in Sleep Timer (30/60/90/120/180 min) and external player handoff.
- **Smart 2-Tier Categories:** 10 clean main categories with auto-hiding sub-category pills and a one-click toggle to Raw Server Groups.
- **Minimal Storage Footprint:** R8-minified APK with vector graphics, a strict 25 MB LRU channel logo disk cache cap, automatic 2-hour expired EPG purge, and a one-click Clear Image & EPG Cache button.
- **Manual-Only GitHub Atomic Updater:** Check for verified APK or config updates on demand with SHA-256 verification and automatic zero-corruption rollback—zero background polling.

---

## Exact Asset Dimensions & Requirements

| Asset | File Path | Exact Dimensions | Format & Target Size | Purpose |
| :--- | :--- | :--- | :--- | :--- |
| **Fire TV Launcher Banner** | `android-assets/res/drawable-xhdpi/tv_banner.webp` | `640 × 360 px` (16:9, xhdpi) | Compressed WebP (`< 25 KB`) | Amazon Fire TV Home Screen 16:9 App Tile |
| **Fire TV Vector Fallback** | `android-assets/res/drawable/tv_banner_vector.xml` | `320 × 180 dp` (16:9 vector) | Android Vector Drawable (`< 6 KB`) | Crisp density-independent banner fallback |
| **Adaptive Launcher Icon** | `android-assets/res/drawable/ic_launcher_foreground.xml` + `ic_launcher_background.xml` | `108 × 108 dp` (66dp safe zone) | Pure Android Vector Drawables (`< 5 KB`) | Mobile, Tablet & Fire TV Settings App Icon |
| **Android 12+ & Fire OS Splash** | `android-assets/res/drawable/splash_vector_logo.xml` | `288 × 288 dp` (160dp center) | Pure Android Vector Drawable (`< 4 KB`) | Zero-bitmap instant launch splash on `#0B0D12` |
| **Amazon Appstore Large Icon** | Generated from `banner.svg` / Vector | `512 × 512 px` (1:1) | 32-bit PNG (no rounded corners) | Amazon Appstore detail page icon |
| **Amazon Appstore Feature Graphic** | `public/tv-banner.webp` / source 16:9 | `1920 × 1080 px` (16:9) | PNG or JPEG | Amazon Fire TV Store Hero Banner |
| **TV Screenshots (3–10)** | Capture at 1080p landscape | `1920 × 1080 px` (16:9) | PNG or JPEG | Home, Live TV Guide, In-Player Guide, Settings |

---

## Version Changelog Template (GitHub Releases / Amazon Appstore)

```markdown
## Breezy TV v4.2.0 — Fire TV Polish & Ultra-Lean Storage Release

### What's New
- **New 16:9 Fire TV Launcher Banner:** High-contrast cyan-teal stacked-B & BREEZY TV banner (`tv_banner.webp`, <10 KB) plus crisp Vector Drawable fallback and zero-bitmap vector splash screen.
- **Full Native Firestick Remote Remapping:** Dedicated native mapping for D-Pad, Select, Back (double-Back exit guard), Guide, Menu, Play/Pause, Rewind/FF channel flip, CH+/CH-, and Alexa Voice Search.
- **In-Player Live TV Guide & Full-Screen Fit:** Browse what's on now and next without interrupting playback, with uncropped full-screen video fit across all screens.
- **Smaller APK & Smarter Firestick Storage:** Enabled R8 minification, resource shrinking, English-only resource stripping, Firestick ABI-split APKs (`armeabi-v7a` / `arm64-v8a`), 25 MB logo LRU cache cap, 2-hour EPG auto-purge, and one-click Cache Cleaner.
- **New About Breezy TV Screen:** View version, device mode, active cache usage, full feature summary, and launch manual GitHub updates from `Settings → About Breezy TV`.

### Downloads
- **Fire TV Stick Lite / HD / 4K (32-bit ARM — smallest):** `breezy-tv-firestick-armeabi-v7a.apk`
- **Fire TV Stick 4K Max / Cube / Modern Android (64-bit ARM):** `breezy-tv-firestick-arm64-v8a.apk`
- **Universal (All Fire TV & Android Devices):** `breezy-tv.apk`
- **Checksums:** Verify against `SHA256SUMS.txt`
```
