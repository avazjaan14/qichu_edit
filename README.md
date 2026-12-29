<img src="docs/logo.png" alt="qichu logo" width="160">

# qichu_edit

One free panel with everyday motion design tools for **After Effects** and **Premiere Pro** on Windows.

[O'zbekcha](README.uz.md)

![qichu_edit panel: SFX, Text, Bounce and Backgrounds](docs/panel.png)

## What is inside

| Tab | What it does | After Effects | Premiere Pro |
|---|---|:-:|:-:|
| Music, SFX | Browse your folders, hear a sound by pointing at it, add at the playhead with a set volume and fades | ✓ | ✓ |
| Plugin FX | Search installed effects, keep favourites, apply in one click | ✓ | ✓ |
| Comps | Save a composition with its footage and reuse it in any project | ✓ | |
| Video | Search free Pexels videos and add them to the timeline. Envato opens in your browser, and what you download is added by itself | ✓ | ✓ |
| Text | 28 text animations, your own saved ones, the presets of After Effects, and imported .zip, .ffx and .aep packs | ✓ | |
| Glass | Blurred glass card that follows its layer | ✓ | |
| Backgrounds | 16 gradients, animated or static | ✓ | |
| Bounce, Flow | Springy motion and easing curves for selected keyframes | ✓ | |
| Morph | Morph between ready-made shapes or your own | ✓ | |

## Install

1. Download `qichu_edit-Setup-x.x.x.exe` from **Releases**.
2. Close After Effects and Premiere Pro.
3. Run the file and confirm the administrator prompt. The installer has no code signing certificate, so Windows may show a blue warning: **More info → Run anyway**.
4. Open the app and choose **Window → Extensions → qichu_edit**.

To uninstall: Windows Settings → Apps → qichu_edit. Saved comps and favourites stay in `%APPDATA%\qichu_edit`.

## Good to know

- **Unsigned panel.** The installer turns on Adobe's `PlayerDebugMode` setting for the Windows accounts signed in at that moment. Adobe apps then load any unsigned panel, not only this one, and the setting stays on after uninstalling. To turn it off, delete the `PlayerDebugMode` value under `HKEY_CURRENT_USER\Software\Adobe\CSXS.11` to `CSXS.16`.
- **Comps → Save open comp** saves, closes and reopens your project, which clears its undo history.
- **Pexels** needs a free personal API key: the Video tab takes you to the page where you get it. The key is kept as plain text in `%APPDATA%\qichu_edit\video.json`. "Sign out" removes it.
- **Envato** lets only its own site and listed assistants search and download, so the panel opens the site instead. While **Auto-add** is on, every new video or zip in your downloads folder is copied to the video folder and added to the timeline. You need your own Envato subscription.
- **Privacy.** The panel goes online only in the Video tab: your search words and key go to Pexels, and pictures and videos come from it. It reads the folders you add, watches the downloads folder only while Auto-add is on, and writes only to your projects, the video folder and `%APPDATA%\qichu_edit`.
- **Future.** qichu_edit is a CEP panel. Adobe plans to turn CEP off by default in After Effects in December 2028 and remove it from December 2029.

## What has been tested

| | Status |
|---|---|
| After Effects 2022 (22.6) | All After Effects commands passed the self-test in 2.0.0. Volume, fades, the text library, the Video tab and the new Bounce kinds came later and are covered by automated tests only |
| Panel interface | Automated tests in Chromium 89 |
| Installer | Installed and opened on one Windows computer |
| Other After Effects versions, Premiere Pro | Not tested yet, reports are welcome |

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

Pushing a tag such as `v2.5.0` builds the installer and publishes it as a release.

## License

Code, sounds and the background video: [MIT](LICENSE). The qichu name and logo are not covered by it. The Inter font: [SIL Open Font License 1.1](ext/client/fonts/OFL-Inter.txt).

After Effects and Premiere Pro are trademarks of Adobe. This project is not affiliated with or endorsed by Adobe.
