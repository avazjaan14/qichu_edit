<img src="docs/logo.png" alt="qichu logo" width="160">

# Qichu Edit

One free panel with everyday motion design tools for **After Effects** and **Premiere Pro** on Windows.

[O'zbekcha](README.uz.md)

![Qichu Edit panel: SFX, Text, Bounce and Flow](docs/panel.png)

## What is inside

| Tab | What it does | After Effects | Premiere Pro |
|---|---|:-:|:-:|
| Music, SFX | Browse your folders, hear a sound by pointing at it, click to add it at the playhead with a set volume and fades | ✓ | ✓ |
| Plugin FX | Search installed effects, keep favourites, apply in one click | ✓ | ✓ |
| Comps | Save a composition with its footage and reuse it in any project | ✓ | |
| Text | 28 text animations, your own saved ones, the presets of After Effects, and imported .zip, .ffx and .aep packs | ✓ | |
| Glass | Blurred glass card that follows its layer | ✓ | |
| Backgrounds | 16 gradients, animated or static | ✓ | |
| Bounce, Flow | 23 springy motions and 35 easing curves for selected keyframes | ✓ | |

## Install

1. Download `Qichu-Edit-x.x-Setup.exe` from **Releases**.
2. Close After Effects and Premiere Pro.
3. Run the file and confirm the administrator prompt. The installer has no code signing certificate, so Windows may show a blue warning: **More info → Run anyway**.
4. Open the app and choose **Window → Extensions → Qichu Edit**.

To uninstall: Windows Settings → Apps → Qichu Edit. Saved comps and favourites stay in `%APPDATA%\qichu_edit`.

## Good to know

- **Unsigned panel.** The installer turns on Adobe's `PlayerDebugMode` setting for the Windows accounts signed in at that moment. Adobe apps then load any unsigned panel, not only this one, and the setting stays on after uninstalling. To turn it off, delete the `PlayerDebugMode` value under `HKEY_CURRENT_USER\Software\Adobe\CSXS.11` to `CSXS.16`.
- **Comps → Save open comp** saves, closes and reopens your project, which clears its undo history.
- **Privacy.** The panel makes no network requests; the Envato button only opens your browser. It reads the folders and files you add and writes only to your projects and `%APPDATA%\qichu_edit`.
- **Future.** Qichu Edit is a CEP panel. Adobe plans to turn CEP off by default in After Effects in December 2028 and remove it from December 2029.

## What has been tested

| | Status |
|---|---|
| After Effects 2022 (22.6), 2025 (25.6) | The self-test in `tests/after-effects-selftest.jsx` passed shortly before 1.0, and the panel itself was used by hand. The one-click sounds and the newest Flow curves came after that and are covered by automated tests only |
| Premiere Pro 2022 (22.6) | Tried by hand: sounds, volume, fades and effects |
| Panel interface | Automated tests in Chromium 89 |
| Installer | Installed and opened on one Windows computer |
| Other versions | Not tested yet, reports are welcome |

## Report a problem

Open an issue with your After Effects or Premiere Pro version and a screenshot of the red message at the bottom of the panel.

## Build it yourself

```
npm ci
npm test
makensis -INPUTCHARSET UTF8 installer/setup.nsi
```

`npm test` needs a display (`xvfb-run -a npm test` on a Linux server). The installer needs [NSIS](https://nsis.sourceforge.io) 3 and appears in `dist/`.

| Folder | Content |
|---|---|
| `ext/client` | Panel interface (HTML, CSS, JavaScript) |
| `ext/host` | ExtendScript that runs inside After Effects and Premiere Pro |
| `installer` | NSIS installer |
| `tests` | Automated tests, and a self-test to run inside After Effects |
| `tools` | Script that renders the background video |

Pushing a tag such as `v1.0` builds the installer and publishes it as a release.

## License

Code, sounds and the background video: [MIT](LICENSE). The qichu name and logo are not covered by it. The Inter font: [SIL Open Font License 1.1](ext/client/fonts/OFL-Inter.txt).

After Effects and Premiere Pro are trademarks of Adobe. This project is not affiliated with or endorsed by Adobe.
