# Swinging Sticks (雙棒擺)

A minimalist brushed-aluminium double-rotor kinetic desk sculpture for iPhone, iPad, Android phones and tablets, and desktop browsers.

- **Authentic Geometry & Studio Light**: Renders an analytical brushed-aluminium chevron A-frame stand, a matte-satin black plinth with soft tube reflections, and two off-center cylindrical aluminium rods in three collision-free depth planes via WebGL 2 (with an automatic Canvas 2D fallback).
- **Perpetual Electromagnetic Drive & Pure Inertia**: In Perpetual mode, a virtual sensing and drive coil hidden inside the black plinth gently tops up energy as the primary counterweight tail skims the base—sustaining anti-gravity hovers and chaotic 360° flips without diverging. Switch to Pure Inertia mode anytime in **?** to watch natural damping bring the rods to rest with zero idle CPU/GPU drain.
- **Direct Touch & Whisper Audio**: Grab, hold, pose, or flick either aluminium rod directly with a finger or mouse, accompanied by subtle Web Audio air-cut and ceramic micro-bearing whispers (`Space` rests/resumes, `N` nudges, `P` toggles perpetual drive, `M` toggles sound).
- **Real-Photo Optical Desk Backdrop & Framing Lock (`v002`)**: Import, drag-and-drop, or paste a photo of your own desk in **?** — the brushed-aluminium chevron stand, double rotors, and matte-satin black plinth reflect your room’s ambient light and cast seamless softbox shadows directly onto your photo. Align position, scale, and depth blur in Framing mode, then lock to touch and flick the rods right on your desk (stored 100% locally in `IndexedDB`).

## Page views

On the official site, [GoatCounter](https://www.goatcounter.com/help/privacy) counts online page visits under the fixed path `/swinging-sticks/`. The request uses a fixed title and a random cache buster. It excludes URL parameters, fragments, user input and actions. Local previews, offline launches and downloaded files skip counting.

## Updates and offline use

Browser tabs check for a new release each time you open or reload the page. An installed app keeps a separate copy. Use **? → Check for updates and install** in the installed app to upgrade it. If you have work in progress, reopen the app after finishing. Both modes can use their last complete copy offline. Clearing site data can remove cached versions.

To keep a version, download its offline HTML before updating. The saved file stays on that version even when connected to the internet. Keep the old file and download a new copy after updating the website.

With the page focused, use Ctrl+S, ⌘S or **? → Download offline HTML**. Open the saved file in a browser with JavaScript enabled. Download it again for updates.

For iPhone and iPad, use Safari’s Share menu and Add to Home Screen. For Android phones and tablets, open Chrome’s menu and choose Install or Add to Home screen. Launch once online to cache the app.

Automatic uses the browser’s primary language or English if unsupported. Choose from 18 languages. Only local preferences (language, sound, drive mode) and your optional local backdrop photo (`IndexedDB`) are stored in your browser.

## Version history

Open Help (?) and expand **Version history** while online. The three most recent older releases appear first. Choose **Open** to try a fixed version in a separate tab or **Download** to keep its standalone HTML. Each release has separate preferences. Your current tab and installed version stay in place.

## Development

Use Node.js 22.15+ or 24+ and Git. Run from the project root:

```sh
node tools/prepare-preview.mjs
node --test tools/verify.mjs
node tools/state-test.mjs
node tools/preview.mjs
```

Open [the preview](http://127.0.0.1:4173/). All 18 localized display names are configured in `tools/directory-names.json`.

## Author and license

I write under the pen name TaiOne, which sounds like Taiwan. If these little tools make your day a bit easier, I hope they’ll bring Taiwan a little closer to your heart.

[MIT License](LICENSE) · [Handoff](docs/HANDOFF.md)
