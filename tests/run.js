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
  const env = Object.assign({}, process.env, { APPDATA: tmp, T: JSON.stringify({ app, ver, ext, data, pick: music, shots: process.env.SHOTS || shots }) });
  const r = spawnSync(require("electron"), ["--no-sandbox", path.join(__dirname, "panel.main.js")], { env, encoding: "utf8", timeout: 120000 });
  const lines = (r.stdout || "").split("\n").filter(l => /^(PASS|FAIL|CONSOLE)/.test(l)), failed = lines.filter(l => !l.startsWith("PASS"));
  console.log(`${app} ${ver}: ${lines.length - failed.length} passed, ${failed.length} failed`);
  failed.forEach(l => console.log("  " + l));
  if (failed.length || lines.length < 20) { bad++; if (lines.length < 20) console.log("  the panel did not finish its tests\n" + (r.stderr || "").slice(-800)); }
}
process.exit(bad ? 1 : 0);
