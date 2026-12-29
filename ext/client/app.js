"use strict";
(function () {
const nodeReq = window.cep_node ? window.cep_node.require : (typeof require === "function" ? require : null);
const fs = nodeReq && nodeReq("fs"), path = nodeReq && nodeReq("path");
const adobe = window.__adobe_cep__;
const ENV = adobe ? JSON.parse(adobe.getHostEnvironment()) : { appName: location.hash.slice(1) || "AEFT", appVersion: "0" };
const HOST = ENV.appName, MAJOR = parseInt(ENV.appVersion, 10) || 0;
const isAE = HOST === "AEFT";

function sysPath(type) {
  let p = decodeURIComponent(adobe.getSystemPath(type)).replace(/^file:\/+/, "");
  return /^[A-Za-z]:/.test(p) ? p : "/" + p;
}
const EXT = adobe ? sysPath("extension") : "";
const env = (nodeReq && nodeReq("process") || window.process || {}).env || {};
const DATA = fs ? dataFolder() : "";
function dataFolder() {
  const root = env.APPDATA || path.join(env.HOME || "", "Library/Application Support");
  const now = path.join(root, "qichu_edit"), before = path.join(root, "AvazHub"); // the panel's name before 2.3
  try { if (!fs.existsSync(now) && fs.existsSync(before)) fs.renameSync(before, now); }
  catch (e) { return before; } // in use right now: keep working there, move next time
  return now;
}
const SETTINGS = DATA && path.join(DATA, "settings.json");
const LISTS = ["soundDirs", "favSounds", "musicDirs", "favMusic", "favFx"];
let store = {};
function load() {
  let raw = {};
  try { raw = JSON.parse(fs.readFileSync(SETTINGS, "utf8")) || {}; } catch (e) {}
  // a damaged settings file must never stop the panel from opening
  LISTS.forEach(k => { store[k] = Array.isArray(raw[k]) ? raw[k].filter(x => typeof x === "string") : (store[k] || []); });
  // built-in sounds move with the panel folder, so their favourites have to follow
  if (EXT) store.favSounds = store.favSounds.map(x => x.replace(/^.*[\\/]extensions[\\/](?:qichu_edit|AvazHub)[\\/]sfx[\\/]/i, () => path.join(EXT, "sfx") + path.sep).replace("Whoosh tez.wav", "Whoosh fast.wav"));
  store.noWall = raw.noWall === undefined ? !!store.noWall : !!raw.noWall;
}
load();
try { if (fs) fs.mkdirSync(path.join(DATA, "comps"), { recursive: true }); } catch (e) { setTimeout(() => status("Cannot create " + DATA + ": " + e.message, true)); }
// After Effects and Premiere can be open together, so always change the newest copy on disk
function change(fn) {
  if (fs) load();
  fn(store);
  if (!fs) return;
  try {
    fs.writeFileSync(SETTINGS + ".tmp", JSON.stringify(store));
    fs.renameSync(SETTINGS + ".tmp", SETTINGS);
  } catch (e) { status("Settings were not saved: " + e.message, true); }
}

// Volumes and fades live in their own file: other qichu_edit versions rewrite settings.json without them
const MIX = DATA && path.join(DATA, "audio.json");
let mix = { music: { level: -24, in: 1, out: 2 }, sounds: { level: -13, in: 0, out: 0 } };
const clampTo = (v, lo, hi, or) => (typeof v === "number" && isFinite(v) ? Math.min(hi, Math.max(lo, v)) : or);
function loadMix() {
  let raw = {};
  try { raw = JSON.parse(fs.readFileSync(MIX, "utf8")) || {}; } catch (e) { return; }
  ["music", "sounds"].forEach(k => { const f = raw[k] || {}; mix[k] = { level: clampTo(f.level, -40, 6, mix[k].level), in: clampTo(f.in, 0, 5, mix[k].in), out: clampTo(f.out, 0, 5, mix[k].out) }; });
}
loadMix();
function changeMix(fn) {
  if (fs) loadMix();
  fn(mix);
  if (!fs) return;
  try { fs.writeFileSync(MIX + ".tmp", JSON.stringify(mix)); fs.renameSync(MIX + ".tmp", MIX); }
  catch (e) { status("Volume was not saved: " + e.message, true); }
}

function status(msg, err) { const s = document.getElementById("status"); s.textContent = msg; s.className = err ? "err" : ""; }

let busy = false;
const HOST_FILE = EXT + "/host/host.jsx";
// ASCII only: Cyrillic, Uzbek and emoji file names survive the trip into ExtendScript
const lit = v => JSON.stringify(v).replace(/[\u007f-\uffff]/g, c => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0"));
const LOAD = `$.evalFile(new File(${lit(HOST_FILE.replace(/%/g, "%25"))}))`;
function host(fn, params, seconds) {
  return new Promise((resolve, reject) => {
    if (!adobe) return reject(new Error("Works only inside an Adobe app."));
    if (busy) return reject(new Error("Wait for the previous action to finish."));
    busy = true;
    const timer = setTimeout(() => {
      busy = false;
      reject(new Error("No answer from the app. Close any open dialog there and try again."));
    }, (seconds || 40) * 1000);
    adobe.evalScript(`(typeof QichuEditHost === "undefined" ? ${LOAD} : 0); QichuEditHost.run(${lit(fn)},${lit(params || {})})`, raw => {
      clearTimeout(timer);
      busy = false;
      let r;
      try { r = JSON.parse(raw); } catch (e) { return reject(new Error("Adobe script error: " + raw)); }
      r.ok ? resolve(r.data) : reject(new Error(r.error));
    });
  });
}
// In-panel question: a native confirm() can open behind the Adobe window and look like a freeze
function ask(text, yes) {
  return new Promise(resolve => {
    const done = v => { box.remove(); resolve(v); };
    const box = el("div", { className: "ask" }, el("div", {}, el("p", { textContent: text }),
      row(btn("Cancel", () => done(false)), btn(yes, () => done(true), "on"))));
    document.body.append(box);
  });
}
function act(fn, params) {
  status("Working...");
  return host(fn, params).then(r => { status(typeof r === "string" ? r : "Done."); return r; })
    .catch(e => { status(e.message, true); throw e; });
}
const run = (fn, params) => act(fn, params).catch(() => {});

// ---------- DOM helpers ----------
function el(tag, props, ...kids) {
  const e = document.createElement(tag);
  Object.assign(e, props || {});
  kids.flat(Infinity).forEach(k => k != null && e.append(k));
  return e;
}
const row = (...k) => el("div", { className: "row" }, k);
const btn = (text, fn, cls) => el("button", { textContent: text, onclick: fn, className: cls || "" });
// how much of the slider track is coloured
const fill = i => i.style.setProperty("--p", (i.value - i.min) / (i.max - i.min) * 100 + "%");
function slider(label, min, max, step, value) {
  const input = el("input", { type: "range", min, max, step, value });
  const out = el("span", { textContent: value });
  input.oninput = () => { out.textContent = input.value; fill(input); };
  fill(input);
  const box = el("label", { className: "sl" }, el("span", { textContent: label }), input, out);
  return { box, input, get v() { return +input.value; } };
}
function chips(options, current, onPick) {
  const wrap = row();
  options.forEach(([val, text]) => {
    const b = btn(text, () => { [...wrap.children].forEach(c => (c.className = "")); b.className = "on"; onPick(val); }, val === current ? "on" : "");
    wrap.append(b);
  });
  return wrap;
}
function star(name, key, after) {
  const on = store[name].includes(key);
  return el("span", { className: "star" + (on ? " on" : ""), textContent: "★", onclick: ev => {
    ev.stopPropagation();
    change(st => { st[name] = st[name].filter(x => x !== key); if (!on) st[name].push(key); });
    after();
  } });
}
function fileUrl(p) {
  const u = encodeURI(p.replace(/\\/g, "/")).replace(/#/g, "%23").replace(/\?/g, "%3F");
  return u.startsWith("//") ? "file:" + u : "file:///" + u.replace(/^\//, ""); // \\\\server\\share or C:/...
}
// Runs frame(seconds) while the pointer is over a node, then rest()
function onHover(node, frame, rest) {
  let id = 0;
  const stop = () => { if (!id) return; cancelAnimationFrame(id); id = 0; rest(); };
  node.addEventListener("mouseenter", () => {
    const t0 = performance.now();
    const tick = now => { if (!node.isConnected) return (id = 0); id = requestAnimationFrame(tick); frame(Math.max(0, now - t0) / 1000); };
    cancelAnimationFrame(id); id = requestAnimationFrame(tick);
  });
  node.addEventListener("mouseleave", stop);
}
const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);

// ---------- Sounds ----------
const AUDIO = /\.(wav|mp3|aif|aiff|m4a|aac)$/i;
const EQ = '<i class="eq">' + "<span></span>".repeat(7) + "</i>";
let audio = null, card = null, pinned = false, hoverTimer = 0;
function stopAudio() {
  clearTimeout(hoverTimer);
  if (audio) { audio.onplaying = audio.onended = null; audio.pause(); audio = null; }
  if (card) { card.classList.remove("playing", "pinned"); card = null; }
  pinned = false;
}
// Hover plays a sound; a click keeps it playing after the pointer leaves (to set the volume), a second click stops it
function playSound(c, file, level, pin) {
  stopAudio();
  const mine = audio = new Audio(fileUrl(file));
  card = c; pinned = pin; c.classList.toggle("pinned", pin);
  mine.volume = gain(level);
  mine.onplaying = () => c.classList.add("playing");
  mine.onended = stopAudio;
  mine.play().catch(e => {
    if (audio !== mine || e.name === "AbortError") return;
    stopAudio();
    status(e.name === "NotAllowedError" ? "Click any sound once to turn on hover preview." : "Cannot preview this format, but you can still add it.", true);
  });
}
// leaving the panel quickly does not always reach the card
document.documentElement.addEventListener("mouseleave", () => { if (!pinned) stopAudio(); });
const LIBS = {
  music: { dirs: "musicDirs", favs: "favMusic", word: "tracks", builtin: "", title: "Music folder", level: -24, filter: "", fav: false },
  sounds: { dirs: "soundDirs", favs: "favSounds", word: "effects", builtin: "sfx", title: "SFX folder", level: -13, filter: "", fav: false }
};
// Reads folders without freezing the panel; results are kept until the list is refreshed
const MAX_FILES = 5000;
const cache = {};
async function scan(root) {
  const out = [], queue = [[root, 0]];
  while (queue.length && out.length < MAX_FILES) {
    const [dir, depth] = queue.shift();
    let list;
    try { list = await fs.promises.readdir(dir, { withFileTypes: true }); }
    catch (e) { if (dir === root) throw e; continue; }
    list.forEach(d => {
      const p = path.join(dir, d.name);
      if (d.isDirectory()) { if (depth < 6) queue.push([p, depth + 1]); }
      else if (AUDIO.test(d.name) && !d.name.startsWith("._")) out.push({ name: d.name, path: p, folder: path.basename(dir) });
    });
  }
  return out;
}
function pickFolder(title) {
  const r = window.cep.fs.showOpenDialogEx(false, true, title, "");
  const d = r && r.data && r.data[0];
  return d && path.normalize(/^file:/.test(d) ? decodeURIComponent(d).replace(/^file:\/+/, "") : d);
}
// the preview cannot go above 0 dB, the timeline can
const gain = db => Math.min(1, Math.pow(10, db / 20));
function library(view, id) {
  const lib = LIBS[id];
  const grid = el("div", { className: "grid" });
  const dirs = [path && lib.builtin ? path.join(EXT, lib.builtin) : "", ...store[lib.dirs]].filter(Boolean);
  const note = el("div", { className: "hint" });
  let all = [];
  const draw = () => {
    stopAudio();
    grid.textContent = "";
    const q = lib.filter.toLowerCase();
    const found = all.filter(s => (s.name + " " + s.folder).toLowerCase().includes(q) && (!lib.fav || store[lib.favs].includes(s.path)));
    found.slice(0, 300).forEach(s => {
      const c = el("div", { className: "card", title: "Click to keep it playing" },
        el("div", { className: "prev", innerHTML: EQ }),
        el("b", { textContent: s.name }), el("small", { textContent: s.folder }),
        star(lib.favs, s.path, draw));
      // audio objects are created only on demand: Chromium limits how many can exist at once
      c.onmouseenter = () => {
        if (pinned) return;
        clearTimeout(hoverTimer);
        hoverTimer = setTimeout(() => playSound(c, s.path, mix[id].level, false), 120); // not while the pointer just passes
      };
      c.onmouseleave = () => { clearTimeout(hoverTimer); if (!pinned) stopAudio(); };
      c.onclick = () => {
        if (pinned && card === c) return stopAudio();
        if (card !== c) return playSound(c, s.path, mix[id].level, true);
        pinned = true; c.classList.add("pinned");
      };
      c.append(btn("+ Add", ev => {
        ev.stopPropagation();
        const sound = { path: s.path, level: mix[id].level, fadeIn: mix[id].in, fadeOut: mix[id].out };
        if (isAE) return run("insertSound", sound);
        let probe = new Audio(), sent = false;
        const send = () => {
          if (sent) return;
          sent = true;
          run("insertSound", Object.assign(sound, { duration: isFinite(probe.duration) ? probe.duration : 10 }));
          probe.removeAttribute("src"); probe.load();
        };
        probe.onloadedmetadata = probe.onerror = send;
        setTimeout(send, 1500);
        probe.preload = "metadata"; probe.src = fileUrl(s.path);
      }));
      grid.append(c);
    });
    status(found.length + " " + lib.word + (found.length > 300 ? " (300 shown, use search)" : ""));
  };
  const search = el("input", { type: "text", placeholder: "Search...", value: lib.filter, oninput: e => { lib.filter = e.target.value; draw(); } });
  const favBtn = btn("★", () => { lib.fav = !lib.fav; favBtn.className = lib.fav ? "on" : ""; draw(); }, lib.fav ? "on" : "");
  view.append(row(search, favBtn, btn("+ Folder", () => {
    const d = pickFolder(lib.title);
    if (!d) return;
    if (store[lib.dirs].includes(d)) return status("This folder is already added.");
    change(st => st[lib.dirs].push(d)); show(id);
  }), btn("↻", () => { dirs.forEach(d => delete cache[d]); show(id); })));
  if (store[lib.dirs].length) view.append(row(store[lib.dirs].map(d => btn("✕ " + path.basename(d), () => {
    change(st => { st[lib.dirs] = st[lib.dirs].filter(x => x !== d); }); show(id);
  }))));
  const fades = [["Fade in, s", "in"], ["Fade out, s", "out"]].map(([label, k]) => {
    const f = slider(label, 0, 5, 0.1, mix[id][k]);
    f.input.onchange = () => changeMix(m => { m[id][k] = f.v; });
    return f.box;
  });
  // one volume for the whole tab, next to the file count
  const vol = el("input", { type: "range", min: -40, max: 6, step: 1, value: mix[id].level, title: "Volume for this tab. Double-click: " + lib.level + " dB" });
  const db = el("span"), showDb = () => { db.textContent = (vol.value > 0 ? "+" : "") + vol.value + " dB"; fill(vol); if (audio) audio.volume = gain(+vol.value); };
  const keep = () => { showDb(); changeMix(m => { m[id].level = +vol.value; }); };
  vol.oninput = showDb; vol.onchange = keep; vol.ondblclick = () => { vol.value = lib.level; keep(); };
  document.getElementById("mix").append("Volume", vol, db);
  showDb();
  view.append(el("div", { className: "fades" }, fades), note, grid);
  if (!fs) return;
  status("Reading folders...");
  Promise.all(dirs.map(d => cache[d] ? { files: cache[d] } : scan(d).then(files => ({ files: cache[d] = files }), () => ({ files: [], missing: d })))).then(parts => {
    if (!grid.isConnected) return; // the user already went to another tab
    const seen = new Set();
    all = [].concat(...parts.map(p => p.files)).filter(s => !seen.has(s.path) && seen.add(s.path));
    const missing = parts.filter(p => p.missing).map(p => p.missing);
    note.textContent = missing.length ? "Folder not found: " + missing.join(", ")
      : parts.some(p => p.files.length >= MAX_FILES) ? "Very large folder: only the first " + MAX_FILES + " files are listed."
      : all.length ? "" : "Click \"+ Folder\" and choose the folder with your files.";
    draw();
  });
}

// ---------- Saved comps ----------
const wait = ms => new Promise(r => setTimeout(r, ms));
async function saveComp(dir, text) {
  // characters and endings Windows does not allow in file names
  let base = text.replace(/[\\/:*?"<>|%\u0000-\u001f]/g, "_").trim().replace(/[. ]+$/, "").slice(0, 80);
  if (!base || /^(con|prn|aux|nul|com\d|lpt\d)$/i.test(base)) base = "_" + base;
  if (!await ask("Your project will be saved, closed and reopened, so its undo history is cleared. Large footage can take a while to copy.", "Save comp")) return;
  try {
    await act("prepareComp", { dir, base });
    const png = path.join(dir, base + ".png");
    for (let i = 0; i < 40 && !(fs.existsSync(png) && fs.statSync(png).size); i++) await wait(100);
    status("Saving, please wait...");
    const msg = await host("saveComp", { dir, base }, 1800);
    fs.writeFileSync(path.join(dir, base + ".json"), JSON.stringify({ ae: MAJOR }));
    if (current === "comps") show("comps");
    status(msg);
  } catch (e) { status(e.message, true); }
}
function comps(view) {
  const dir = DATA ? path.join(DATA, "comps") : "";
  const name = el("input", { type: "text", placeholder: "New name" });
  view.append(row(name, btn("Save open comp", () => {
    if (!name.value.trim()) return status("Enter a name.", true);
    saveComp(dir, name.value);
  })));
  const grid = el("div", { className: "grid" });
  view.append(grid);
  const files = fs && fs.existsSync(dir) ? fs.readdirSync(dir).filter(f => /\.aep$/i.test(f)) : [];
  files.forEach(f => {
    const base = f.slice(0, -4), png = path.join(dir, base + ".png");
    const prev = el("div", { className: "prev" });
    if (fs.existsSync(png)) prev.style.backgroundImage = `url("${fileUrl(png)}")`;
    const c = el("div", { className: "card", title: "Add" }, prev, el("b", { textContent: base }));
    let made = 0;
    try { made = JSON.parse(fs.readFileSync(path.join(dir, base + ".json"), "utf8")).ae || 0; } catch (e) {}
    if (made) c.append(el("small", { textContent: "AE " + (2000 + made) }));
    c.onclick = () => made > MAJOR && MAJOR
      ? status("Saved in After Effects 20" + made + ". Older versions cannot open it.", true)
      : run("insertComp", { path: path.join(dir, f), name: base });
    c.append(btn("Delete", ev => {
      ev.stopPropagation();
      ask("Delete \"" + base + "\" from the library?", "Delete").then(ok => {
        if (!ok) return;
        try {
          [".aep", ".png", ".json"].forEach(x => fs.existsSync(path.join(dir, base + x)) && fs.unlinkSync(path.join(dir, base + x)));
          fs.rmSync(path.join(dir, base + "_media"), { recursive: true, force: true });
          show("comps");
        } catch (e) { show("comps"); status("Could not delete everything: " + e.message, true); }
      });
    }));
    grid.append(c);
  });
  if (!files.length) view.append(el("div", { className: "hint", textContent: "No saved comps yet." }));
}

// ---------- Plugins FX ----------
let fxList = null, fxLoad = null;
// one shared request: coming back to the tab joins it, and it waits for a running action instead of failing
const loadFx = () => fxLoad || (fxLoad = (async () => {
  try { while (busy) await wait(100); fxList = await host("listFx"); } finally { fxLoad = null; }
})());
let fxFilter = "", fxFav = false;
function effects(view) {
  const grid = el("div", { className: "grid" });
  const draw = () => {
    grid.textContent = "";
    if (!fxList) return;
    const q = fxFilter.toLowerCase();
    const found = fxList.filter(f => (f.n + " " + f.c).toLowerCase().includes(q) && (!fxFav || store.favFx.includes(f.m)));
    found.sort((a, b) => store.favFx.includes(b.m) - store.favFx.includes(a.m));
    found.slice(0, 200).forEach(f => grid.append(el("div", { className: "card", title: f.n, onclick: () => run("applyFx", { match: f.m }) },
      el("b", { textContent: f.n }), el("small", { textContent: f.c }), star("favFx", f.m, draw))));
    status(found.length + " effects" + (found.length > 200 ? " (200 shown, use search)" : ""));
  };
  const search = el("input", { type: "text", placeholder: "Search effects...", value: fxFilter, oninput: e => { fxFilter = e.target.value; draw(); } });
  const favBtn = btn("★", () => { fxFav = !fxFav; favBtn.className = fxFav ? "on" : ""; draw(); }, fxFav ? "on" : "");
  view.append(row(search, favBtn, btn("↻", () => { fxList = null; show("effects"); })),
    el("div", { className: "hint", textContent: isAE ? "Select a layer, then click an effect." : "Select a clip, then click an effect." }), grid);
  if (fxList) return draw();
  status("Loading effects...");
  loadFx().then(() => { if (grid.isConnected) draw(); })
    .catch(e => { if (grid.isConnected) status(e.message, true); });
}

// ---------- Text presets ----------
const TEXT = [
  ["Fade letters", 1, { opacity: 0 }],
  ["Rise letters", 1, { opacity: 0, position: [0, 60, 0] }],
  ["Rise words", 3, { opacity: 0, position: [0, 90, 0] }],
  ["Slide lines", 4, { opacity: 0, position: [-200, 0, 0] }],
  ["Pop letters", 1, { opacity: 0, scale: [0, 0, 100] }],
  ["Zoom out words", 3, { opacity: 0, scale: [220, 220, 100] }],
  ["Blur in", 1, { opacity: 0, blur: [60, 60] }],
  ["Rotate in", 1, { opacity: 0, rotation: 90, position: [0, 40, 0] }],
  ["Tracking", 1, { opacity: 0, tracking: 60 }],
  ["Typewriter", 1, { opacity: 0 }],
  ["Drop in", 1, { opacity: 0, position: [0, -120, 0] }],
  ["Blur words", 3, { opacity: 0, blur: [80, 0], position: [60, 0, 0] }]
];
// A small loop of the preset on the card: the same start values, scaled down
function textPreview(based, props, hard) {
  const parts = based === 1 ? [..."qichu"] : based === 3 ? ["qichu ", "edit"] : ["qichu", "edit"];
  const box = el("div", { className: "prev demo" + (based === 4 ? " lines" : "") }, parts.map(p => el("span", { textContent: p })));
  const k = 0.22, [x, y] = props.position || [0, 0], [sx, sy] = props.scale || [100, 100];
  const from = {
    opacity: 0, letterSpacing: props.tracking ? props.tracking * k + "px" : "0px",
    transform: `translate(${x * k}px,${y * k}px) rotate(${props.rotation || 0}deg) scale(${sx / 100},${sy / 100})`,
    filter: props.blur ? `blur(${Math.max(...props.blur) * 0.1}px)` : "blur(0px)"
  };
  const to = { opacity: 1, letterSpacing: "0px", transform: "none", filter: "blur(0px)" };
  let runs = [];
  return { box, stop: () => { runs.forEach(a => a.cancel()); runs = []; }, play() {
    this.stop();
    runs = [...box.children].map((n, i) => {
      const at = i * (based === 1 ? 0.09 : 0.15), end = hard ? at + 0.001 : at + 0.3;
      return n.animate([{ ...from, offset: 0 }, { ...from, offset: at, easing: "cubic-bezier(.2,.8,.2,1)" }, { ...to, offset: end }, { ...to, offset: 1 }].slice(at ? 0 : 1),
        { duration: 1500, iterations: Infinity });
    });
  } };
}
function textTab(view) {
  const dur = slider("Duration (s)", 0.2, 4, 0.1, 1.2);
  view.append(dur.box, el("div", { className: "hint", textContent: "Select a text layer. The animation starts at the time indicator." }),
    el("div", { className: "grid" }, TEXT.map(([name, based, props]) => {
      const hard = name === "Typewriter", demo = textPreview(based, props, hard);
      return el("div", { className: "card", onclick: () => run("textPreset", { name, based, props, duration: dur.v, hard }), onmouseenter: () => demo.play(), onmouseleave: () => demo.stop() },
        demo.box, el("b", { textContent: name }));
    })));
}

// ---------- Glass ----------
function glass(view) {
  const w = slider("Width", 50, 3840, 10, 700), h = slider("Height", 50, 2160, 10, 260),
    r = slider("Roundness %", 0, 100, 1, 50), blur = slider("Blur", 0, 150, 1, 40), op = slider("Tint %", 0, 80, 1, 12);
  const tint = el("input", { type: "color", value: "#ffffff" }), stroke = el("input", { type: "color", value: "#ffffff" });
  const set = (a, b, c) => () => [[w, a], [h, b], [r, c]].forEach(([s, v]) => { s.input.value = v; s.input.oninput(); });
  view.append(row(btn("Pill", set(700, 180, 100)), btn("Circle", set(400, 400, 100)), btn("Square", set(400, 400, 20)), btn("Card", set(700, 420, 15))),
    w.box, h.box, r.box, blur.box, op.box, row("Color", tint, "Stroke", stroke),
    el("div", { className: "hint", textContent: "Move, scale or rotate the Surface layer and the blur follows it." }),
    btn("Add glass", () => run("glass", { w: w.v, h: h.v, round: r.v, blur: blur.v, tintOpacity: op.v, tint: rgb(tint.value), stroke: rgb(stroke.value) }), "main"));
}

// ---------- Backgrounds ----------
const BG = [
  ["Ocean", "#0b1f4d #1459c7 #19b5d6 #071232"], ["Sunset", "#ff7a3d #ffb347 #c8367a #3b1456"],
  ["Aurora", "#061a23 #15c39a #6a3df0 #0a2a4a"], ["Neon night", "#12002b #ff2fa8 #2b6bff #05010f"],
  ["Fire", "#2a0500 #ff4d00 #ffb000 #140000"], ["Mint", "#d8fff0 #7ce0c3 #b6d9ff #f4fffb"],
  ["Peach", "#ffe3d1 #ffb3a7 #ffd9a0 #fff4ec"], ["Lavender", "#c9b8ff #f3c4fb #9ec5ff #efe9ff"],
  ["Graphite", "#0e0f13 #2b2e38 #171920 #3b3f4c"], ["Cobalt", "#001a66 #0047ff #00a2ff #000a33"],
  ["Forest", "#06170d #1f6b3a #9bbf4a #0b2a1c"], ["Cherry", "#24030a #a50f2d #ff5d6c #12000a"],
  ["Gold", "#1a1204 #b8860b #ffd66b #3a2a08"], ["Ice", "#eef7ff #b9d8f5 #8fb3e8 #ffffff"],
  ["Synthwave", "#1b0b3b #ff3f81 #ff9e2c #2a1070"], ["Midnight", "#000000 #10152b #1c0f2e #05060a"]
].map(([name, c]) => ({ name, hex: c.split(" ") }));
let bgAnim = true;
function backgrounds(view) {
  const speed = slider("Motion speed", 0.05, 1, 0.05, 0.2), grain = slider("Grain %", 0, 20, 1, 3);
  view.append(chips([[true, "Animated"], [false, "Static"]], bgAnim, v => (bgAnim = v)), speed.box, grain.box,
    el("div", { className: "grid" }, BG.map(b => {
      const prev = el("div", { className: "prev" }), [a, c, d, e] = b.hex;
      // the four colour spots drift from their places, wider as the first second passes
      const paint = t => {
        const m = Math.min(1, t) * 28, w = t * (0.6 + speed.v * 5);
        const at = (x, y, i) => `${(x + m * Math.sin(w + i * 1.7)).toFixed(1)}% ${(y + m * Math.cos(w * 0.8 + i * 2.3)).toFixed(1)}%`;
        prev.style.background = `radial-gradient(at ${at(20, 20, 0)},${a},transparent 70%),radial-gradient(at ${at(80, 25, 1)},${c},transparent 70%),radial-gradient(at ${at(25, 80, 2)},${d},transparent 70%),radial-gradient(at ${at(80, 75, 3)},${e},transparent 70%),${a}`;
      };
      paint(0);
      const node = el("div", { className: "card", onclick: () => run("background", { name: b.name, colors: b.hex.map(rgb), animate: bgAnim, speed: speed.v, grain: grain.v }) }, prev, el("b", { textContent: b.name }));
      onHover(node, t => paint(bgAnim ? t : 0), () => paint(0));
      return node;
    })));
}

// the curve colours of the hub gradient
function ink(g, w) {
  const c = g.createLinearGradient(0, 0, w, 0);
  c.addColorStop(0, "#7b5cff"); c.addColorStop(.55, "#d04be0"); c.addColorStop(1, "#ff7ac0");
  return c;
}
// ---------- Bounce ----------
const BOUNCE = [["Soft", .04, 2, 6], ["Spring", .07, 3, 5], ["Stiff", .04, 4, 9], ["Elastic", .1, 2.5, 3.5], ["Jelly", .08, 4.5, 4], ["Pop", .06, 3.5, 7]];
function bounce(view) {
  const amp = slider("Amplitude", 0.01, 0.2, 0.01, 0.07), freq = slider("Frequency", 0.5, 8, 0.1, 3), decay = slider("Decay", 1, 15, 0.5, 5);
  const cv = el("canvas", { width: 300, height: 110 }), g = cv.getContext("2d");
  // t: seconds of the hover preview, the dot runs along the curve
  const draw = (t, [a, f, d] = [amp.v, freq.v, decay.v]) => {
    const y = x => x < 60 ? 100 - 55 * x / 60 : 45 - 300 * a * Math.sin(f * (x - 60) / 160 * 2 * Math.PI) / Math.exp(d * (x - 60) / 160);
    g.clearRect(0, 0, 300, 110); g.strokeStyle = ink(g, 300); g.lineWidth = 2.5; g.beginPath(); g.moveTo(0, 100);
    for (let x = 1; x <= 300; x++) g.lineTo(x, y(x));
    g.stroke();
    if (t >= 0) { const x = Math.min(300, t % 2.3 * 160); g.fillStyle = "#fff"; g.beginPath(); g.arc(Math.min(293, Math.max(7, x)), y(x), 6, 0, 7); g.fill(); }
  };
  [amp, freq, decay].forEach(s => s.input.addEventListener("input", () => draw()));
  onHover(cv, t => draw(t), () => draw());
  view.append(cv, row(BOUNCE.map(([n, a, f, d]) => {
    const b = btn(n, () => { [[amp, a], [freq, f], [decay, d]].forEach(([s, v]) => { s.input.value = v; s.input.oninput(); }); draw(); });
    onHover(b, t => draw(t, [a, f, d]), () => draw());
    return b;
  })), amp.box, freq.box, decay.box,
    el("div", { className: "hint", textContent: "Select a keyframed property (e.g. Position)." }),
    btn("Add bounce", () => run("bounce", { amp: amp.v, freq: freq.v, decay: decay.v }), "main"),
    btn("Remove bounce", () => run("removeBounce"), "main"));
  draw();
}

// ---------- Flow ----------
let curve = [0.25, 0.1, 0.25, 1];
const CURVES = [["Ease", [.25, .1, .25, 1]], ["Ease In", [.55, 0, 1, .45]], ["Ease Out", [0, .55, .45, 1]], ["In Out", [.65, 0, .35, 1]],
  ["Strong Out", [.16, 1, .3, 1]], ["Strong InOut", [.87, 0, .13, 1]], ["Overshoot", [.34, 1.56, .64, 1]], ["Anticipate", [.36, -.4, .66, 1]], ["Cinematic", [.7, 0, .15, 1]]];
function flow(view) {
  const S = 160, P = 60, cv = el("canvas", { width: S + P * 2, height: S + P * 2 }), g = cv.getContext("2d");
  const xy = (x, y) => [P + x * S, P + (1 - y) * S];
  const text = el("div", { className: "hint" });
  let drag = -1;
  // t: seconds of the hover preview: a dot on the curve and one that moves with this easing below it
  const draw = (t, shown = curve) => {
    const [a, b, c, d] = shown, p0 = xy(0, 0), p1 = xy(a, b), p2 = xy(c, d), p3 = xy(1, 1);
    g.clearRect(0, 0, cv.width, cv.height);
    g.strokeStyle = "rgba(190,150,255,.25)"; g.lineWidth = 1; g.strokeRect(P, P, S, S);
    g.strokeStyle = "#8d93a8"; g.beginPath(); g.moveTo(...p0); g.lineTo(...p1); g.moveTo(...p3); g.lineTo(...p2); g.stroke();
    g.strokeStyle = ink(g, cv.width); g.lineWidth = 3.5; g.beginPath(); g.moveTo(...p0); g.bezierCurveTo(...p1, ...p2, ...p3); g.stroke();
    g.fillStyle = "#fff"; [p1, p2].forEach(p => { g.beginPath(); g.arc(p[0], p[1], 6, 0, 7); g.fill(); });
    if (t >= 0) {
      const time = Math.min(1, Math.max(0, t % 1.7 - 0.2) / 1.1), bez = (p, q, u) => 3 * (1 - u) * (1 - u) * u * p + 3 * (1 - u) * u * u * q + u * u * u;
      let lo = 0, hi = 1;
      for (let i = 0; i < 24; i++) { const m = (lo + hi) / 2; bez(a, c, m) < time ? (lo = m) : (hi = m); }
      const v = bez(b, d, lo), spot = (x, y, r) => { g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); };
      g.fillStyle = "#ff7ac0"; spot(...xy(time, v), 7); spot(P + v * S, P + S + 38, 9);
    }
    text.textContent = "cubic-bezier(" + shown.map(v => +v.toFixed(2)).join(", ") + ")";
  };
  const move = e => {
    if (drag < 0) return;
    const r = cv.getBoundingClientRect();
    const k = cv.width / r.width;
    curve[drag] = Math.min(1, Math.max(0, ((e.clientX - r.left) * k - P) / S));
    curve[drag + 1] = Math.min(1.35, Math.max(-0.35, 1 - ((e.clientY - r.top) * k - P) / S));
    draw();
  };
  cv.onpointerdown = e => {
    const r = cv.getBoundingClientRect(), x = (e.clientX - r.left) * cv.width / r.width, y = (e.clientY - r.top) * cv.width / r.width;
    const dist = i => Math.hypot(...xy(curve[i], curve[i + 1]).map((v, k) => v - [x, y][k]));
    drag = dist(0) < dist(2) ? 0 : 2; cv.setPointerCapture(e.pointerId); move(e);
  };
  onHover(cv, t => draw(t), () => draw());
  cv.onpointermove = move; cv.onpointerup = cv.onpointercancel = () => (drag = -1);
  view.append(cv, text, row(CURVES.map(([n, c]) => {
    const b = btn(n, () => { curve = c.slice(); draw(); });
    onHover(b, t => draw(t, c), () => draw());
    return b;
  })),
    el("div", { className: "hint", textContent: "Select at least 2 neighbouring keyframes in the timeline." }),
    btn("Apply", () => run("flow", { c: curve }), "main"));
  draw();
}

// ---------- Morphing ----------
const ring = (n, fn) => Array.from({ length: n }, (_, i) => fn(i / n * Math.PI * 2 - Math.PI / 2, i));
const SHAPES = {
  "Circle": ring(96, a => [Math.cos(a), Math.sin(a)]),
  "Square": [[0, -1], [1, -1], [1, 1], [-1, 1], [-1, -1]],
  "Triangle": [[0, -1], [.866, .5], [-.866, .5]],
  "Star": ring(10, (a, i) => { const r = i % 2 ? .45 : 1; return [r * Math.cos(a), r * Math.sin(a)]; }),
  "Hexagon": ring(6, a => [Math.cos(a), Math.sin(a)]),
  "Heart": Array.from({ length: 96 }, (_, i) => { const t = i / 96 * Math.PI * 2; return [Math.pow(Math.sin(t), 3), -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) / 16]; }),
  "Shield": [[0, -1], [.85, -.7], [.75, .25], [0, 1], [-.75, .25], [-.85, -.7]],
  "Drop": ring(96, a => { const t = a + Math.PI / 2; return [.9 * Math.sin(t) * Math.sin(t / 2), -Math.cos(t)]; })
};
// Resample any outline to N evenly spaced points, same direction, starting at the top
function resample(pts, N) {
  const len = [0];
  for (let i = 1; i <= pts.length; i++) len.push(len[i - 1] + Math.hypot(pts[i % pts.length][0] - pts[i - 1][0], pts[i % pts.length][1] - pts[i - 1][1]));
  const total = len[pts.length];
  let out = [], k = 0;
  for (let i = 0; i < N; i++) {
    const d = total * i / N;
    while (len[k + 1] < d) k++;
    const f = (d - len[k]) / ((len[k + 1] - len[k]) || 1), a = pts[k], b = pts[(k + 1) % pts.length];
    out.push([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]);
  }
  let area = 0;
  for (let i = 0; i < N; i++) area += out[i][0] * out[(i + 1) % N][1] - out[(i + 1) % N][0] * out[i][1];
  if (area < 0) out.reverse();
  let start = 0;
  for (let i = 1; i < N; i++) {
    const score = p => Math.atan2(Math.abs(p[0]), -p[1]);
    if (score(out[i]) < score(out[start])) start = i;
  }
  return out.slice(start).concat(out.slice(0, start));
}
function flatten(s) {
  const out = [], n = s.v.length;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, p0 = s.v[i], p3 = s.v[j];
    const curveSeg = s.closed || j;
    const p1 = curveSeg ? [p0[0] + s.o[i][0], p0[1] + s.o[i][1]] : p0, p2 = curveSeg ? [p3[0] + s.i[j][0], p3[1] + s.i[j][1]] : p3;
    for (let k = 0; k < 24; k++) {
      const t = k / 24, u = 1 - t;
      out.push([0, 1].map(d => u * u * u * p0[d] + 3 * u * u * t * p1[d] + 3 * u * t * t * p2[d] + t * t * t * p3[d]));
    }
  }
  const xs = out.map(p => p[0]), ys = out.map(p => p[1]);
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2;
  const r = Math.max(Math.max(...xs) - cx, Math.max(...ys) - cy) || 1;
  return out.map(p => [(p[0] - cx) / r, (p[1] - cy) / r]);
}
let sequence = [{ name: "Circle", pts: SHAPES["Circle"] }, { name: "Star", pts: SHAPES["Star"] }];
function morph(view) {
  const list = row();
  const draw = () => {
    list.textContent = "";
    sequence.forEach((s, i) => list.append(btn((i + 1) + ". " + s.name + " ✕", () => { sequence.splice(i, 1); draw(); }, "on")));
    if (!sequence.length) list.append(el("span", { className: "hint", textContent: "The sequence is empty." }));
  };
  const size = slider("Size (px)", 50, 900, 10, 300), dur = slider("Transition (s)", 0.1, 3, 0.1, 0.7), hold = slider("Hold (s)", 0, 3, 0.1, 0.4);
  const color = el("input", { type: "color", value: "#5b7cff" });
  view.append(el("div", { className: "hint", textContent: "Add shapes (they morph in this order):" }),
    row(Object.keys(SHAPES).map(n => btn("+ " + n, () => { sequence.push({ name: n, pts: SHAPES[n] }); draw(); }))),
    row(btn("Load from selected layers", () => act("readShapes").then(l => {
      l.forEach(s => sequence.push({ name: s.name, pts: flatten(s) })); draw();
    }).catch(() => {}))), list, size.box, dur.box, hold.box, row("Color", color),
    btn("Create morph", () => {
      if (sequence.length < 2) return status("Add at least 2 shapes.", true);
      run("morph", { duration: dur.v, hold: hold.v, color: rgb(color.value),
        shapes: sequence.map(s => resample(s.pts, 160).map(p => [+(p[0] * size.v / 2).toFixed(2), +(p[1] * size.v / 2).toFixed(2)])) });
    }, "main"));
  draw();
}

// ---------- Wallpaper ----------
const wall = document.getElementById("wall");
wall.onerror = () => (wall.style.display = "none");
function setWall(on) {
  document.body.classList.toggle("nowall", !on);
  on ? Promise.resolve(wall.play()).catch(() => {}) : wall.pause();
}
document.getElementById("wallbtn").onclick = () => { change(st => { st.noWall = !st.noWall; }); setWall(!store.noWall); };
document.addEventListener("visibilitychange", () => setWall(!store.noWall && !document.hidden));
setWall(!store.noWall);

// ---------- Tabs ----------
const TABS = [["music", "Music", v => library(v, "music"), true], ["sounds", "SFX", v => library(v, "sounds"), true], ["comps", "Comps", comps], ["effects", "Plugin FX", effects, true],
  ["text", "Text", textTab], ["glass", "Glass", glass], ["bg", "Backgrounds", backgrounds], ["bounce", "Bounce", bounce], ["flow", "Flow", flow], ["morph", "Morph", morph]]
  .filter(t => isAE || t[3]);
let current = "";
function show(id) {
  const tab = TABS.find(t => t[0] === id) || TABS[0];
  current = tab[0];
  stopAudio();
  [...document.getElementById("tabs").children].forEach(b => (b.className = b.dataset.id === tab[0] ? "on" : ""));
  const view = document.getElementById("view");
  view.textContent = ""; view.scrollTop = 0; document.getElementById("mix").textContent = ""; status("");
  document.getElementById("title").textContent = tab[1];
  try { tab[2](view); } catch (e) { status(e.message, true); }
}
const ICONS = {
  music: ["#ff375f", '<path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/>'],
  sounds: ["#00b8a9", '<path d="M3 10v4M7 6v12M11 3v18M15 8v8M19 5v14M22 11v2"/>'],
  comps: ["#ff9f0a", '<path d="M3 7a2 2 0 0 1 2-2h4l2 3h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>'],
  effects: ["#bf5af2", '<path d="M5 19 16 8M14 4v2M19 9h2M18 4l-1 1M7 4v4M5 6h4M19 14v4M17 16h4"/>'],
  text: ["#0a84ff", '<path d="M5 6V4h14v2M12 4v16M9 20h6"/>'],
  glass: ["#64d2ff", '<rect x="3" y="3" width="13" height="13" rx="4"/><rect x="8" y="8" width="13" height="13" rx="4"/>'],
  bg: ["#30d158", '<rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="8.5" cy="9.5" r="1.5"/><path d="m4 18 5-5 4 4 3-3 4 4"/>'],
  bounce: ["#ff453a", '<path d="M3 20c3-16 7-16 8 0 1-9 5-9 6 0 1-4 3-4 4 0"/>'],
  flow: ["#5e5ce6", '<path d="M4 20C14 20 10 4 20 4"/><circle cx="4" cy="20" r="2"/><circle cx="20" cy="4" r="2"/>'],
  morph: ["#ff6482", '<circle cx="8" cy="8" r="5"/><path d="m16 11 1.8 3.7 4 .6-3 2.8.8 4-3.6-2-3.6 2 .8-4-3-2.8 4-.6z"/>']
};
TABS.forEach(([id, label]) => {
  const b = btn("", () => show(id));
  const icon = el("i", { innerHTML: '<svg viewBox="0 0 24 24">' + ICONS[id][1] + "</svg>" });
  icon.style.backgroundColor = ICONS[id][0];
  b.append(icon, el("span", { textContent: id === "effects" ? "FX" : id === "bg" ? "BG" : label }));
  b.title = label; b.dataset.id = id;
  document.getElementById("tabs").append(b);
});
// ---------- Dock magnification ----------
const dock = document.getElementById("tabs");
dock.addEventListener("mousemove", e => {
  dock.classList.add("magnify");
  [...dock.children].forEach(b => {
    // measure the button, not the icon: the button never moves, so there is no jitter
    const r = b.getBoundingClientRect();
    const d = Math.hypot(e.clientX - (r.left + r.width / 2), e.clientY - (r.top + r.height / 2));
    const k = Math.max(0, 1 - d / (r.width * 2.2));
    const wave = (1 - Math.cos(k * Math.PI)) / 2;
    b.firstElementChild.style.transform = `translateY(${-wave * 0.45}rem) scale(${1 + wave * 0.5})`;
  });
});
dock.addEventListener("mouseleave", () => {
  dock.classList.remove("magnify");
  [...dock.children].forEach(b => (b.firstElementChild.style.transform = ""));
});

// The panel opens first; the host script is loaded fresh so an updated version always wins
window.addEventListener("unhandledrejection", e => status("Error: " + (e.reason && e.reason.message || e.reason), true));
show(TABS[0][0]);
if (adobe) adobe.evalScript(LOAD);
})();
