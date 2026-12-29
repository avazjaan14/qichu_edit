// Runs the panel in Electron 12 (Chromium 89), about the age of the engine in After Effects 2022, with real files.
"use strict";
const { spawnSync } = require("child_process"), fs = require("fs"), path = require("path"), os = require("os");
const ext = path.join(__dirname, "..", "ext"), ding = path.join(ext, "sfx", "Ding.wav");
let bad = 0;
for (const [app, ver] of [["AEFT", "22.6.0"], ["AEFT", "27.0.1"], ["PPRO", "22.0"]]) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "qichu_edit-")), data = path.join(tmp, "qichu_edit"), music = path.join(tmp, "music"), shots = path.join(tmp, "shots");
  [data, path.join(music, "sub"), shots].forEach(d => fs.mkdirSync(d, { recursive: true }));
  ["50% O‘zbek #1.wav", "Музыка.wav", "what & 'q'.wav", "sub/a.wav"].forEach(f => fs.copyFileSync(ding, path.join(music, f)));
  fs.writeFileSync(path.join(data, "settings.json"), '{"soundDirs":null,"favFx":"broken"'); // a damaged file must not matter
  fs.writeFileSync(path.join(data, "old-marker.txt"), "x"); fs.renameSync(data, path.join(tmp, "AvazHub")); // start as an update from the old name
  // downloads as they come from a template shop
  const dl = path.join(tmp, "Downloads"), ae = path.join(tmp, "ae", "Presets", "Text", "Animate In"); [dl, ae].forEach(d => fs.mkdirSync(d, { recursive: true }));
  fs.writeFileSync(path.join(ae, "Typewriter.ffx"), "x");
  const zip = (name, files) => { const d = fs.mkdtempSync(path.join(tmp, "z-")); Object.keys(files).forEach(f => { fs.mkdirSync(path.dirname(path.join(d, f)), { recursive: true }); fs.writeFileSync(path.join(d, f), files[f]); }); const out = path.join(dl, name); spawnSync("python3", ["-c", "import shutil,sys;shutil.make_archive(sys.argv[1][:-4],'zip',sys.argv[2])", out, d]); return out; };
  const inner = zip("inner.zip", { "Inner.aep": "x" });
  const packs = [zip("Envato pack #1.zip", { "Presets/Slide Ў.ffx": "x", "Project/Titles 50%.aep": "x", "Project/(Footage)/a.png": "x", "__MACOSX/Presets/._Slide Ў.ffx": "x" }), zip("double.zip", { "Main.zip": fs.readFileSync(inner) }), zip("mogrt.zip", { "a.mogrt": "x" })];
  ["Loose.ffx", "Bare.aep"].forEach(f => { fs.writeFileSync(path.join(dl, f), "x"); packs.push(path.join(dl, f)); });
  // GNU tar cannot read zip; the tar of Windows can
  const bin = path.join(tmp, "bin"); fs.mkdirSync(bin); fs.writeFileSync(path.join(bin, "tar"), '#!/bin/sh\nexec unzip -q "$2" -d "$4"\n', { mode: 0o755 });
  const env = Object.assign({}, process.env, { PATH: bin + ":" + process.env.PATH, HOME: tmp, APPDATA: tmp, T: JSON.stringify({ app, ver, ext, data, pick: music, packs, shots: process.env.SHOTS || shots }) });
  const r = spawnSync(require("electron"), ["--no-sandbox", path.join(__dirname, "panel.main.js")], { env, encoding: "utf8", timeout: 120000 });
  const lines = (r.stdout || "").split("\n").filter(l => /^(PASS|FAIL|CONSOLE)/.test(l)), failed = lines.filter(l => !l.startsWith("PASS"));
  console.log(`${app} ${ver}: ${lines.length - failed.length} passed, ${failed.length} failed`);
  failed.forEach(l => console.log("  " + l));
  if (failed.length || lines.length < 20) { bad++; if (lines.length < 20) console.log("  the panel did not finish its tests\n" + (r.stderr || "").slice(-800)); }
}
process.exit(bad ? 1 : 0);
