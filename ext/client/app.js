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
const LISTS = ["soundDirs", "favSounds", "musicDirs", "favMusic", "favFx", "textPacks"];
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
// 2.5 kept a Pexels key here; the Video tab is gone, so the key goes too
try { if (fs) fs.unlinkSync(path.join(DATA, "video.json")); } catch (e) {}
try { if (fs) ["comps", "text"].forEach(d => fs.mkdirSync(path.join(DATA, d), { recursive: true })); } catch (e) { setTimeout(() => status("Cannot create " + DATA + ": " + e.message, true)); }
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

let busy = false, calls = 0;
// commands that can safely run a second time
const REPEAT = ["openPack", "listFx", "readText"];
const LOST = raw => raw === undefined || raw === null || raw === "" || raw === "undefined" || raw === "null";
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
      over = true; busy = false;
      reject(new Error("No answer from the app. Close any open dialog there and try again."));
    }, (seconds || 40) * 1000);
    const id = Date.now() + "-" + ++calls, ready = `(typeof QichuEditHost === "undefined" ? ${LOAD} : 0); `;
    const script = `${ready}QichuEditHost.run(${lit(fn)},${lit(params || {})},${lit(id)})`;
    let over = false, repeated = false, asked = 0;
    // no answer came back: ask for it again until After Effects is free
    const again = () => setTimeout(() => over || adobe.evalScript(`${ready}QichuEditHost.result(${lit(id)})`, raw => {
      if (over) return;
      if (raw === "none" && !repeated && REPEAT.includes(fn)) { repeated = true; return adobe.evalScript(script, answer); }
      if (raw === "none") return finish(JSON.stringify({ ok: false, error: "The app was busy and did not run this. Close any open dialog there and try again." }));
      if (!LOST(raw) && !/^busy:/.test(raw)) return finish(raw);
      if (++asked > 60) return finish(JSON.stringify({ ok: false, error: LOST(raw) ? "No answer from the app. Close any open dialog there and try again." : "The app stopped at: " + raw.slice(5) + " [" + fn + "]" }));
      again();
    }), 500);
    const answer = raw => { if (!over) LOST(raw) ? again() : finish(raw); };
    adobe.evalScript(script, answer);
    function finish(raw) {
      over = true;
      clearTimeout(timer);
      busy = false;
      let r;
      try { r = JSON.parse(raw); } catch (e) { return reject(new Error("Adobe script error: " + raw)); }
      r.ok ? resolve(r.data) : reject(new Error(r.error));
    }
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
let audio = null, card = null, adding = false, hoverTimer = 0;
function stopAudio() {
  clearTimeout(hoverTimer);
  if (audio) { audio.onplaying = audio.onended = null; audio.pause(); audio = null; }
  if (card) { card.classList.remove("playing"); card = null; }
}
// Hover plays a sound, a click adds it
function playSound(c, file, level) {
  stopAudio();
  const mine = audio = new Audio(fileUrl(file));
  card = c;
  mine.volume = gain(level);
  mine.onplaying = () => c.classList.add("playing");
  mine.onended = stopAudio;
  mine.play().catch(e => {
    if (audio !== mine || e.name === "AbortError") return;
    stopAudio();
    status(e.name === "NotAllowedError" ? "Click anywhere in the panel once to turn on hover preview." : "Cannot preview this format, but you can still add it.", true);
  });
}
// leaving the panel quickly does not always reach the card
document.documentElement.addEventListener("mouseleave", stopAudio);
const LIBS = {
  music: { dirs: "musicDirs", favs: "favMusic", word: "tracks", builtin: "", title: "Music folder", level: -24, filter: "", fav: false },
  sounds: { dirs: "soundDirs", favs: "favSounds", word: "effects", builtin: "sfx", title: "SFX folder", level: -13, filter: "", fav: false }
};
// Reads folders without freezing the panel; results are kept until the list is refreshed
const MAX_FILES = 5000;
const cache = {};
async function scan(root, wanted = AUDIO) {
  const out = [], queue = [[root, 0]];
  while (queue.length && out.length < MAX_FILES) {
    const [dir, depth] = queue.shift();
    let list;
    try { list = await fs.promises.readdir(dir, { withFileTypes: true }); }
    catch (e) { if (dir === root) throw e; continue; }
    list.forEach(d => {
      const p = path.join(dir, d.name);
      if (d.isDirectory()) { if (depth < 6) queue.push([p, depth + 1]); }
      else if (wanted.test(d.name) && !d.name.startsWith("._")) out.push({ name: d.name, path: p, folder: path.basename(dir) });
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
      const c = el("div", { className: "card", title: s.folder + ": click to add" },
        el("div", { className: "prev", innerHTML: EQ }),
        el("b", { textContent: s.name }),
        star(lib.favs, s.path, draw));
      // audio objects are created only on demand: Chromium limits how many can exist at once
      c.onmouseenter = () => {
        clearTimeout(hoverTimer);
        hoverTimer = setTimeout(() => playSound(c, s.path, mix[id].level), 120); // not while the pointer just passes
      };
      c.onmouseleave = () => { clearTimeout(hoverTimer); stopAudio(); };
      c.onclick = () => {
        if (busy || adding) return; // a double click must not add it twice
        const sound = { path: s.path, level: mix[id].level, fadeIn: mix[id].in, fadeOut: mix[id].out };
        if (isAE) return run("insertSound", sound);
        adding = true;
        let probe = new Audio(), sent = false;
        const send = () => {
          if (sent) return;
          sent = true; adding = false;
          run("insertSound", Object.assign(sound, { duration: isFinite(probe.duration) ? probe.duration : 10 }));
          probe.removeAttribute("src"); probe.load();
        };
        probe.onloadedmetadata = probe.onerror = send;
        setTimeout(send, 1500);
        probe.preload = "metadata"; probe.src = fileUrl(s.path);
      };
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
// characters and endings Windows does not allow in file names
function cleanName(text) {
  let base = text.replace(/[\\/:*?"<>|%\u0000-\u001f]/g, "_").trim().replace(/[. ]+$/, "").slice(0, 80);
  if (!base || /^(con|prn|aux|nul|com\d|lpt\d)$/i.test(base)) base = "_" + base;
  return base;
}
async function saveComp(dir, text, tab) {
  const base = cleanName(text);
  if (!await ask("Your project will be saved, closed and reopened, so its undo history is cleared. Large footage can take a while to copy.", "Save comp")) return;
  try {
    await act("prepareComp", { dir, base });
    const png = path.join(dir, base + ".png");
    for (let i = 0; i < 40 && !(fs.existsSync(png) && fs.statSync(png).size); i++) await wait(100);
    status("Saving, please wait...");
    const msg = await host("saveComp", { dir, base }, 1800);
    fs.writeFileSync(path.join(dir, base + ".json"), JSON.stringify({ ae: MAJOR }));
    if (current === tab) show(tab);
    status(msg);
  } catch (e) { status(e.message, true); }
}
function compCard(dir, f, tab) {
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
        show(tab);
      } catch (e) { show(tab); status("Could not delete everything: " + e.message, true); }
    });
  }));
  return c;
}
function comps(view) {
  const dir = DATA ? path.join(DATA, "comps") : "";
  const name = el("input", { type: "text", placeholder: "New name" });
  view.append(row(name, btn("Save open comp", () => {
    if (!name.value.trim()) return status("Enter a name.", true);
    saveComp(dir, name.value, "comps");
  })));
  const grid = el("div", { className: "grid" });
  view.append(grid);
  const files = fs && fs.existsSync(dir) ? fs.readdirSync(dir).filter(f => /\.aep$/i.test(f)) : [];
  files.forEach(f => grid.append(compCard(dir, f, "comps")));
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
  ["Blur words", 3, { opacity: 0, blur: [80, 0], position: [60, 0, 0] }],
  ["Random fade", 1, { opacity: 0 }, "random"],
  ["Random pop", 1, { opacity: 0, scale: [0, 0, 100] }, "random"],
  ["Random rise", 1, { opacity: 0, position: [0, 80, 0], blur: [20, 20] }, "random"],
  ["Reverse rise", 1, { opacity: 0, position: [0, 60, 0] }, "reverse"],
  ["Fade words", 3, { opacity: 0 }],
  ["Pop words", 3, { opacity: 0, scale: [0, 0, 100] }],
  ["Drop words", 3, { opacity: 0, position: [0, -120, 0], rotation: -12 }],
  ["Lines from right", 4, { opacity: 0, position: [200, 0, 0] }],
  ["Rise lines", 4, { opacity: 0, position: [0, 80, 0] }],
  ["Skew in", 1, { opacity: 0, skew: 45, position: [-70, 0, 0] }],
  ["Swing in", 1, { opacity: 0, rotation: -70, position: [-20, -60, 0] }],
  ["Spin pop", 1, { opacity: 0, rotation: 180, scale: [0, 0, 100] }],
  ["Grow up", 1, { opacity: 0, scale: [100, 0, 100] }],
  ["Unfold", 1, { opacity: 0, scale: [0, 100, 100] }],
  ["Zoom blur", 1, { opacity: 0, scale: [350, 350, 100], blur: [40, 40] }],
  ["Wide tracking", 1, { opacity: 0, tracking: 140, blur: [30, 0] }]
];
// A small loop of the preset on the card: the same start values, scaled down
function textPreview(based, props, mode) {
  const parts = based === 1 ? [..."qichu"] : based === 3 ? ["qichu ", "edit"] : ["qichu", "edit"];
  const box = el("div", { className: "prev demo" + (based === 4 ? " lines" : "") }, parts.map(p => el("span", { textContent: p })));
  const k = 0.22, [x, y] = props.position || [0, 0], [sx, sy] = props.scale || [100, 100];
  const from = {
    opacity: 0, letterSpacing: props.tracking ? props.tracking * k + "px" : "0px",
    transform: `translate(${x * k}px,${y * k}px) rotate(${props.rotation || 0}deg) skewX(${-(props.skew || 0)}deg) scale(${sx / 100},${sy / 100})`,
    filter: props.blur ? `blur(${Math.max(...props.blur) * 0.1}px)` : "blur(0px)"
  };
  const to = { opacity: 1, letterSpacing: "0px", transform: "none", filter: "blur(0px)" };
  let runs = [];
  return { box, stop: () => { runs.forEach(a => a.cancel()); runs = []; }, play() {
    this.stop();
    const nodes = [...box.children], last = nodes.length - 1;
    runs = nodes.map((n, order) => {
      const i = mode === "reverse" ? last - order : mode === "random" ? [2, 0, 4, 1, 3][order % 5] : order, hard = mode === "hard";
      const at = i * (based === 1 ? 0.09 : 0.15), end = hard ? at + 0.001 : at + 0.3;
      return n.animate([{ ...from, offset: 0 }, { ...from, offset: at, easing: "cubic-bezier(.2,.8,.2,1)" }, { ...to, offset: end }, { ...to, offset: 1 }].slice(at ? 0 : 1),
        { duration: 1500, iterations: Infinity });
    });
  } };
}
const TEXT_DIR = DATA && path.join(DATA, "text"), PACKS = TEXT_DIR && path.join(TEXT_DIR, "packs");
const PRESET = /\.ffx$/i, PROJECT = /\.aep$/i;
const ENVATO = "https://app.envato.com/search?itemType=video-templates&term=text+animation+after+effects";
let textView = "ready", textFilter = "", pack = null;
const adobePresets = () => { try { return path.join(path.dirname(sysPath("hostApplication")), "Presets", "Text"); } catch (e) { return ""; } };
const freeName = (base, ext) => { let n = base, i = 2; while (fs.existsSync(path.join(TEXT_DIR, n + ext))) n = base + " " + i++; return path.join(TEXT_DIR, n + ext); };

// What a saved animation looks like on its card: read from its first animator, or from the layer's own movement
function sketch(d) {
  const flat = l => l.reduce((a, x) => a.concat(x.k ? flat(x.k) : x), []), props = {}, first = d.animators[0];
  if (first) {
    const all = flat(first.k), get = m => all.find(x => x.m === m), val = m => { const x = get(m); return x && (x.keys ? x.keys[0].v : x.v); };
    [["opacity", "ADBE Text Opacity"], ["position", "ADBE Text Position 3D"], ["scale", "ADBE Text Scale 3D"], ["blur", "ADBE Text Blur"], ["tracking", "ADBE Text Tracking Amount"],
      ["rotation", "ADBE Text Rotation"], ["skew", "ADBE Text Skew"]].forEach(([k, m]) => { const v = val(m); if (v !== undefined && v !== null) props[k] = v; });
    if (Object.keys(props).length) {
      const based = val("ADBE Text Range Type2") || 1;
      return textPreview(based > 2 ? based : 1, props, val("ADBE Text Randomize Order") ? "random" : "");
    }
  }
  d.transform.forEach(x => {
    if (!x.keys) return;
    const a = x.keys[0].v, z = x.rest;
    if (x.m === "ADBE Opacity") props.opacity = a;
    if (x.m === "ADBE Scale") props.scale = a.map((v, i) => z[i] ? v / z[i] * 100 : 100);
    if (x.m === "ADBE Rotate Z") props.rotation = Math.max(-360, Math.min(360, a - x.keys[x.keys.length - 1].v));
    if (x.m === "ADBE Position") props.position = a.map((v, i) => Math.max(-300, Math.min(300, v - z[i])));
  });
  return textPreview(4, props, "");
}

async function saveLayer(name) {
  let found;
  try { found = await act("readText"); } catch (e) { return; }
  const own = found.filter(d => !d.linked);
  if (!own.length) {
    if (await ask("This animation is tied to other layers or to the template's own controls, so only the whole comp keeps it working. Save the comp?", "Save comp")) saveComp(TEXT_DIR, name, "text");
    else status("Not saved.");
    return;
  }
  try {
    own.forEach(d => fs.writeFileSync(freeName(cleanName(name), ".anim"), JSON.stringify(d)));
    const skipped = own.reduce((n, d) => n + d.skipped, 0), tied = found.length - own.length;
    textView = "mine"; textFilter = ""; pack = null;
    if (current === "text") show("text");
    status("Saved " + own.length + " animation(s)." + (skipped ? " " + skipped + " value(s) cannot be saved this way." : "") + (tied ? " " + tied + " tied to other layers were left out: use Save comp for them." : ""));
  } catch (e) { status("Could not save: " + e.message, true); }
}

// Windows 10 and 11 bring tar, which also unpacks zip and refuses paths that point outside the folder
const unzip = (zip, dir) => new Promise((ok, no) => {
  const win = env.SystemRoot || env.windir;
  nodeReq("child_process").execFile(win ? path.join(win, "System32", "tar.exe") : "tar", ["-xf", zip, "-C", dir], { windowsHide: true, maxBuffer: 1 << 26 },
    e => e ? no(new Error("Could not unpack " + path.basename(zip) + ". Unpack it yourself, then import the .aep or .ffx file.")) : ok());
});
async function importText(files) {
  let presets = 0, projects = 0; const notes = [];
  for (const file of files) {
    const base = cleanName(path.basename(file).replace(/\.[^.]+$/, ""));
    try {
      if (PRESET.test(file)) { fs.copyFileSync(file, freeName(base, ".ffx")); presets++; }
      else if (PROJECT.test(file)) { change(st => { if (!st.textPacks.includes(file)) st.textPacks.push(file); }); projects++; }
      else if (/\.zip$/i.test(file)) {
        status("Unpacking " + path.basename(file) + "...");
        let dir = path.join(PACKS, base.slice(0, 40).trim()), i = 2;
        while (fs.existsSync(dir)) dir = path.join(PACKS, base.slice(0, 40).trim() + " " + i++);
        fs.mkdirSync(dir, { recursive: true });
        try {
          await unzip(file, dir);
          let inside = await scan(dir, /\.(ffx|aep)$/i);
          if (!inside.length) { // a zip inside the zip
            for (const z of await scan(dir, /\.zip$/i)) await unzip(z.path, path.dirname(z.path));
            inside = await scan(dir, /\.(ffx|aep)$/i);
          }
          if (!inside.length) {
            const mogrt = (await scan(dir, /\.mogrt$/i)).length;
            throw new Error(mogrt ? path.basename(file) + " holds .mogrt files. Those go into Premiere Pro: Graphics Templates panel." : "No .ffx or .aep inside " + path.basename(file) + ".");
          }
          inside.forEach(x => PRESET.test(x.name) ? presets++ : projects++);
        } catch (e) { fs.rmSync(dir, { recursive: true, force: true }); throw e; }
      } else throw new Error("Choose .zip, .ffx or .aep files.");
    } catch (e) { notes.push(e.message); }
  }
  if (presets || projects) { textView = "mine"; textFilter = ""; pack = null; }
  if (current === "text") show("text");
  status([presets && presets + " preset(s)", projects && projects + " template(s)"].filter(Boolean).join(", ") + (presets || projects ? " added. " : "") + notes.join(" "), !!notes.length);
}

function textTab(view) {
  const grid = el("div", { className: "grid" }), hint = el("div", { className: "hint" }), name = el("input", { type: "text", placeholder: "Name to save as" });
  const pick = v => { textView = v; textFilter = ""; pack = null; show("text"); };
  const named = fn => () => name.value.trim() ? fn(name.value) : status("Enter a name first.", true);
  view.append(row([["ready", "Ready"], ["mine", "Mine"], ["adobe", "Adobe"]].map(([v, t]) => btn(t, () => pick(v), v === textView ? "on" : ""))));
  if (textView === "mine") view.append(row(name, btn("Save layer", named(saveLayer)), btn("Save comp", named(n => saveComp(TEXT_DIR, n, "text")))));
  if (textView === "mine" && !pack) view.append(row(btn("+ Import", () => {
      const r = window.cep.fs.showOpenDialogEx(true, false, "Presets or templates: .zip, .ffx, .aep", path.join(env.USERPROFILE || env.HOME || "", "Downloads"), ["zip", "ffx", "aep"]);
      const files = (r && r.data || []).map(f => path.normalize(/^file:/.test(f) ? decodeURIComponent(f).replace(/^file:\/+/, "") : f));
      if (files.length) importText(files);
    }), btn("Envato ↗", () => { window.cep.util.openURLInDefaultBrowser(ENVATO); status("Download a template there, then press + Import and choose the .zip."); })));
  const demoCard = (title, small, demo, onclick, ...more) => el("div", { className: "card", title, onclick, onmouseenter: () => demo.play(), onmouseleave: () => demo.stop() },
    demo.box, el("b", { textContent: title }), small ? el("small", { textContent: small }) : null, more);
  const still = (text, title, small, onclick, ...more) => el("div", { className: "card", title, onclick },
    el("div", { className: "prev demo", textContent: text }), el("b", { textContent: title }), el("small", { textContent: small }), more);
  const remover = (label, fn) => btn("Delete", ev => {
    ev.stopPropagation();
    ask("Delete \"" + label + "\" from the library?", "Delete").then(ok => {
      if (!ok) return;
      try { fn(); show("text"); } catch (e) { show("text"); status("Could not delete: " + e.message, true); }
    });
  });

  if (pack) {
    view.append(row(btn("← Back", () => { pack = null; show("text"); }), pack.main.length && pack.main.length < pack.all.length
      ? btn(pack.every ? "Main comps only" : "Show all " + pack.all.length, () => { pack.every = !pack.every; show("text"); }) : null), hint, grid);
    hint.textContent = pack.name + ": click a title to add it to your comp. Open shows it, so you can save its animation to Mine.";
    (pack.every || !pack.main.length ? pack.all : pack.main).forEach(c => grid.append(still("T", c.name, c.dur.toFixed(1) + " s", () => run("usePack", { id: c.id }),
      btn("Open", ev => { ev.stopPropagation(); run("usePack", { id: c.id, open: true }); }))));
    return;
  }
  if (textView === "ready") {
    const dur = slider("Duration (s)", 0.2, 4, 0.1, 1.2);
    hint.textContent = "Select a text layer. The animation starts at the time indicator.";
    TEXT.forEach(([title, based, props, mode]) => grid.append(demoCard(title, "", textPreview(based, props, title === "Typewriter" ? "hard" : mode),
      () => run("textPreset", { name: title, based, props, duration: dur.v, hard: title === "Typewriter", random: mode === "random", reverse: mode === "reverse" }))));
    view.append(dur.box, hint, grid);
    return;
  }
  // Mine and Adobe are read from disk
  let all = [];
  const draw = () => {
    grid.textContent = "";
    const q = textFilter.toLowerCase(), found = all.filter(x => (x.name + " " + x.folder).toLowerCase().includes(q));
    found.slice(0, 300).forEach(x => { try { grid.append(x.card()); } catch (e) { grid.append(still("!", x.name, "Damaged file", () => status("This file cannot be read.", true), remover(x.name, () => fs.unlinkSync(x.path)))); } });
    const said = document.getElementById("status").textContent;
    if (all.length && (!said || /^\d+ animations/.test(said))) status(found.length + " animations" + (found.length > 300 ? " (300 shown, use search)" : ""));
  };
  view.append(row(el("input", { type: "text", placeholder: "Search...", value: textFilter, oninput: e => { textFilter = e.target.value; draw(); } })), hint, grid);
  if (!fs) return;
  const preset = (f, own) => ({ name: f.name.replace(PRESET, ""), folder: f.folder, path: f.path, card() {
    return still("qichu", this.name, own ? "Preset" : f.folder, () => run("applyPreset", { path: f.path }), own ? remover(this.name, () => fs.unlinkSync(f.path)) : []);
  } });
  const openPack = (file, title) => (status("Opening the template..."), host("openPack", { path: file }, 300)).then(r => { pack = { name: title, main: r.main, all: r.all, every: r.main.length < 2 }; if (current === "text") show("text"); }).catch(e => status(e.message, true));
  const project = (f, forget) => ({ name: f.name.replace(PROJECT, ""), folder: f.folder, path: f.path, card() {
    return still("T", this.name, "Template", () => openPack(f.path, this.name), forget ? remover(this.name, forget) : []);
  } });
  const done = list => {
    if (!grid.isConnected) return;
    all = list;
    hint.textContent = textView === "adobe" ? (all.length ? "Presets that come with After Effects. Select a text layer, then click." : "The After Effects text presets were not found on this computer.")
      : all.length ? "Select a text layer, then click an animation."
      : "Nothing here yet. Select an animated text layer and press Save layer, or import a pack from Envato.";
    draw();
  };
  if (textView === "adobe") {
    const dir = adobePresets();
    scan(dir, PRESET).catch(() => []).then(l => done(l.map(f => preset(f, false))));
    return;
  }
  const top = f => f.endsWith(".anim") || PRESET.test(f) || PROJECT.test(f);
  const mine = fs.readdirSync(TEXT_DIR).filter(top).map(f => {
    const file = path.join(TEXT_DIR, f), base = f.replace(/\.[^.]+$/, "");
    if (PRESET.test(f)) return preset({ name: f, folder: "", path: file }, true);
    if (PROJECT.test(f)) return { name: base, folder: "", path: file, card: () => compCard(TEXT_DIR, f, "text") };
    return { name: base, folder: "", path: file, card() {
      const d = JSON.parse(fs.readFileSync(file, "utf8"));
      return demoCard(base, d.length ? d.length.toFixed(1) + " s" : "Loop", sketch(d), () => run("applyText", d), remover(base, () => fs.unlinkSync(file)));
    } };
  });
  scan(PACKS, /\.(ffx|aep)$/i).catch(() => []).then(l => done(mine
    .concat(store.textPacks.map(f => project({ name: path.basename(f), folder: "", path: f }, () => change(st => { st.textPacks = st.textPacks.filter(x => x !== f); }))))
    .concat(l.map(f => {
      const own = path.join(PACKS, path.relative(PACKS, f.path).split(path.sep)[0]); // the folder of the whole download
      return PRESET.test(f.name) ? preset(f, true) : project(f, () => fs.rmSync(own, { recursive: true, force: true }));
    }))));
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
// name, amplitude, frequency, decay
const BOUNCE = [
  ["Spring", "spring", [["Gentle", .03, 1.2, 3], ["Soft", .04, 2, 6], ["Spring", .07, 3, 5], ["Stiff", .04, 4, 9], ["Elastic", .1, 2.5, 3.5], ["Jelly", .08, 4.5, 4], ["Pop", .06, 3.5, 7], ["Rubber", .14, 2, 2.5], ["Heavy", .09, 1.2, 4]]],
  ["Overshoot", "once", [["Light", .03, 1.5, 9], ["Overshoot", .05, 2, 9], ["Strong", .08, 2.5, 9], ["Slow back", .05, 1, 4]]],
  ["Drop", "drop", [["Ball", .1, 2.5, 3], ["Basketball", .14, 2, 2], ["Ping-pong", .08, 5, 3.5], ["Thud", .05, 3, 8]]],
  ["Shake", "shake", [["Shake", .05, 5, 5], ["Rattle", .03, 8, 3], ["Earthquake", .1, 4, 2]]],
  ["Endless", "spring", [["Swing", .06, .7, 0], ["Hover", .03, .5, 0], ["Buzz", .012, 8, 0]]]
];
const WAVE = {
  spring: (t, f, d) => Math.sin(f * t * 2 * Math.PI) / Math.exp(d * t),
  drop: (t, f, d) => -Math.abs(Math.sin(f * t * Math.PI)) / Math.exp(d * t),
  once: (t, f, d) => f * 2 * Math.PI * t / Math.exp(d * t),
  shake: (t, f, d) => (0.6 * Math.sin(f * t * 2 * Math.PI) + 0.4 * Math.sin(f * t * 5.4 * Math.PI)) / Math.exp(d * t)
};
function bounce(view) {
  const amp = slider("Amplitude", 0.01, 0.2, 0.002, 0.07), freq = slider("Frequency", 0.5, 8, 0.1, 3), decay = slider("Decay", 0, 15, 0.5, 5);
  const cv = el("canvas", { width: 300, height: 110 }), g = cv.getContext("2d");
  let kind = "spring";
  // t: seconds of the hover preview, the dot runs along the curve
  const draw = (t, [a, f, d, k] = [amp.v, freq.v, decay.v, kind]) => {
    const y = x => x < 60 ? 100 - 55 * x / 60 : 45 - 300 * a * WAVE[k]((x - 60) / 160, f, d);
    g.clearRect(0, 0, 300, 110); g.strokeStyle = ink(g, 300); g.lineWidth = 2.5; g.beginPath(); g.moveTo(0, 100);
    for (let x = 1; x <= 300; x++) g.lineTo(x, y(x));
    g.stroke();
    if (t >= 0) { const x = Math.min(300, t % 2.3 * 160); g.fillStyle = "#fff"; g.beginPath(); g.arc(Math.min(293, Math.max(7, x)), y(x), 6, 0, 7); g.fill(); }
  };
  [amp, freq, decay].forEach(s => s.input.addEventListener("input", () => draw()));
  onHover(cv, t => draw(t), () => draw());
  const all = [];
  view.append(cv, el("div", { className: "hint", textContent: "Select a property with at least 2 keyframes, e.g. Position." }),
    row(btn("Add bounce", () => run("bounce", { amp: amp.v, freq: freq.v, decay: decay.v, kind }), "main"), btn("Remove", () => run("removeBounce"))), ...BOUNCE.map(([title, k, list]) => el("div", { className: "group" }, el("span", { textContent: title }), row(list.map(([n, a, f, d]) => {
    const b = btn(n, () => {
      kind = k; [[amp, a], [freq, f], [decay, d]].forEach(([s, v]) => { s.input.value = v; s.input.oninput(); });
      all.forEach(x => (x.className = x === b ? "on" : "")); draw();
    }, n === "Spring" ? "on" : "");
    onHover(b, t => draw(t, [a, f, d, k]), () => draw());
    all.push(b);
    return b;
  })))), amp.box, freq.box, decay.box);

  draw();
}

// ---------- Flow ----------
// name, curve, second curve for every other segment (pairs), true when the second segment goes back
const CURVES = [
  ["Speed graphs", [["Hold", "hold"], ["Linear", "linear"], ["Easy Ease", [.333, 0, .667, 1]], ["Easy Ease In", [.167, .167, .667, 1]], ["Easy Ease Out", [.333, 0, .833, .833]],
    ["There & back", [.36, 0, .17, 1], [.83, 0, .64, 1], true], ["Fast slow fast", [.02, .45, .3, .98], [.7, .02, .98, .55]], ["Late snap", [.95, 0, .78, 1]],
    ["Fast start", [.02, .45, .3, 1]], ["Whip", [1, 0, 0, 1]], ["Throw & return", [.95, .02, .8, .92], [.2, .08, .05, .98], true], ["Snap & drift", [.08, 0, .2, 1], [.31, 0, .72, 1]]]],
  ["Smooth", [["Ease", [.25, .1, .25, 1]], ["Ease In", [.55, 0, 1, .45]], ["Ease Out", [0, .55, .45, 1]], ["In Out", [.65, 0, .35, 1]], ["Quint Out", [.23, 1, .32, 1]], ["Quint InOut", [.83, 0, .17, 1]], ["Cinematic", [.7, 0, .15, 1]]]],
  ["Snappy", [["Strong Out", [.16, 1, .3, 1]], ["Strong InOut", [.87, 0, .13, 1]], ["Expo Out", [.19, 1, .22, 1]], ["Expo In", [.95, .05, .795, .035]], ["Circ Out", [.075, .82, .165, 1]], ["Circ InOut", [.785, .135, .15, .86]]]],
  ["App style", [["Material", [.4, 0, .2, 1]], ["Material 3", [.2, 0, 0, 1]], ["M3 Enter", [.05, .7, .1, 1]], ["M3 Exit", [.3, 0, .8, .15]], ["Sheet", [.32, .72, 0, 1]]]],
  ["Overshoot", [["Overshoot", [.34, 1.56, .64, 1]], ["Back Out", [.175, .885, .32, 1.275]], ["Back In", [.6, -.28, .735, .045]], ["Back InOut", [.68, -.55, .265, 1.55]], ["Anticipate", [.36, -.4, .66, 1]]]]
];
// curve: four numbers, "hold" or "linear"
let ease = { c: [0.25, 0.1, 0.25, 1], c2: null, back: false };
const LINE = [1 / 3, 1 / 3, 2 / 3, 2 / 3];
const points = c => Array.isArray(c) ? c : LINE;
const bez = (p, q, u) => 3 * (1 - u) * (1 - u) * u * p + 3 * (1 - u) * u * u * q + u * u * u;
function valueAt(c, time) {
  if (c === "hold") return time < 1 ? 0 : 1;
  const [a, b, x, d] = points(c);
  let lo = 0, hi = 1;
  for (let i = 0; i < 24; i++) { const m = (lo + hi) / 2; bez(a, x, m) < time ? (lo = m) : (hi = m); }
  return bez(b, d, lo);
}
// the speed graph as After Effects shows it: [time, speed]
function speeds(c) {
  if (c === "hold") return [[0, 0], [1, 0]];
  const [a, b, x, d] = points(c).map((v, i) => i === 0 ? Math.max(.01, v) : i === 2 ? Math.min(.99, v) : v), slope = (p, q, u) => 3 * (1 - u) * (1 - u) * p + 6 * (1 - u) * u * (q - p) + 3 * u * u * (1 - q);
  return Array.from({ length: 81 }, (_, i) => { const u = i / 80; return [bez(a, x, u), slope(b, d, u) / Math.max(1e-4, slope(a, x, u))]; });
}
// where the moving dot is at "time" 0..1 of the whole preview
function dotAt(e, time) {
  if (!e.c2) return valueAt(e.c, time);
  const first = time < .5, v = valueAt(first ? e.c : e.c2, first ? time * 2 : time * 2 - 1);
  return e.back ? (first ? v : 1 - v) : first ? v / 2 : .5 + v / 2;
}
const clock = t => Math.min(1, Math.max(0, t % 1.7 - 0.2) / 1.1);
function speedCard(name, e, pick, apply) {
  const W = 120, H = 62, cv = el("canvas", { width: W, height: H + 14 }), g = cv.getContext("2d");
  const parts = e.c2 ? [speeds(e.c), speeds(e.c2).map(([x, y]) => [x, e.back ? -y : y])] : [speeds(e.c)];
  const top = Math.min(7, Math.max(1.6, ...parts.flat().map(p => p[1]))), low = Math.max(-7, Math.min(0, ...parts.flat().map(p => p[1])));
  const y = v => 4 + (H - 8) * (1 - (Math.max(low, Math.min(top, v)) - low) / (top - low));
  const draw = t => {
    g.clearRect(0, 0, W, H + 14);
    g.strokeStyle = "rgba(190,150,255,.28)"; g.lineWidth = 1; g.beginPath(); g.moveTo(0, y(0)); g.lineTo(W, y(0)); if (e.c2) { g.moveTo(W / 2, 0); g.lineTo(W / 2, H); } g.stroke();
    g.strokeStyle = ink(g, W); g.lineWidth = 2.2; g.lineJoin = "round"; g.beginPath();
    parts.forEach((p, k) => p.forEach(([x, v], i) => { const px = (k + x) * W / parts.length; k || i ? g.lineTo(px, y(v)) : g.moveTo(px, y(v)); }));
    g.stroke();
    g.fillStyle = t >= 0 ? "#ff7ac0" : "rgba(255,255,255,.35)"; g.beginPath(); g.arc(14 + (t >= 0 ? dotAt(e, clock(t)) : 0) * (W - 28), H + 7, 4.5, 0, 7); g.fill();
  };
  const c = el("div", { className: "card curve", title: name + ": click to choose, double-click to apply", onclick: () => pick(c), ondblclick: apply }, cv, el("b", { textContent: name }));
  onHover(c, draw, () => draw());
  draw();
  return c;
}
function flow(view) {
  const S = 128, P = 76, cv = el("canvas", { width: S + P * 2, height: S + P * 2 }), g = cv.getContext("2d");
  const xy = (x, y) => [P + x * S, P + (1 - y) * S];
  const text = el("div", { className: "hint" }), cards = [];
  let drag = -1;
  // t: seconds of the hover preview: a dot on the curve and one that moves with this easing below it
  const draw = (t, e = ease) => {
    const [a, b, c, d] = points(e.c), p0 = xy(0, 0), p1 = xy(a, b), p2 = xy(c, d), p3 = xy(1, 1);
    const line = (q, style, w) => {
      g.strokeStyle = style; g.lineWidth = w; g.beginPath(); g.moveTo(...p0);
      if (q === "hold") { g.lineTo(...xy(1, 0)); g.lineTo(...p3); } else { const [k, l, m, n] = points(q); g.bezierCurveTo(...xy(k, l), ...xy(m, n), ...p3); }
      g.stroke();
    };
    g.clearRect(0, 0, cv.width, cv.height);
    g.strokeStyle = "rgba(190,150,255,.25)"; g.lineWidth = 1; g.strokeRect(P, P, S, S);
    if (e.c2) line(e.c2, "rgba(255,255,255,.4)", 2);
    if (Array.isArray(e.c)) { g.strokeStyle = "#8d93a8"; g.lineWidth = 1; g.beginPath(); g.moveTo(...p0); g.lineTo(...p1); g.moveTo(...p3); g.lineTo(...p2); g.stroke(); }
    line(e.c, ink(g, cv.width), 3.5);
    if (Array.isArray(e.c)) { g.fillStyle = "#fff"; [p1, p2].forEach(p => { g.beginPath(); g.arc(p[0], p[1], 6, 0, 7); g.fill(); }); }
    if (t >= 0) {
      const time = clock(t), spot = (x, y, r) => { g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); };
      g.fillStyle = "#ff7ac0"; if (!e.c2) spot(...xy(time, valueAt(e.c, time)), 7); spot(P + dotAt(e, time) * S, P + S + 38, 9);
    }
    const show4 = q => Array.isArray(q) ? q.map(v => +v.toFixed(2)).join(", ") : q;
    text.textContent = e.c2 ? "1st: " + show4(e.c) + "   2nd: " + show4(e.c2) : Array.isArray(e.c) ? "cubic-bezier(" + show4(e.c) + ")" : show4(e.c);
  };
  const mark = on => cards.forEach(x => x.classList.toggle("chosen", x === on));
  const move = e => {
    if (drag < 0) return;
    const r = cv.getBoundingClientRect(), k = cv.width / r.width, c = points(ease.c).slice();
    c[drag] = Math.min(1, Math.max(0, ((e.clientX - r.left) * k - P) / S));
    c[drag + 1] = Math.min(1.56, Math.max(-0.56, 1 - ((e.clientY - r.top) * k - P) / S));
    ease = { c, c2: null, back: false }; mark(null); draw();
  };
  cv.onpointerdown = e => {
    const c = points(ease.c), r = cv.getBoundingClientRect(), x = (e.clientX - r.left) * cv.width / r.width, y = (e.clientY - r.top) * cv.width / r.width;
    const dist = i => Math.hypot(...xy(c[i], c[i + 1]).map((v, k) => v - [x, y][k]));
    drag = dist(0) < dist(2) ? 0 : 2; cv.setPointerCapture(e.pointerId); move(e);
  };
  onHover(cv, t => draw(t), () => draw());
  cv.onpointermove = move; cv.onpointerup = cv.onpointercancel = () => (drag = -1);
  const apply = () => run("flow", { c: points(ease.c), c2: ease.c2, kind: Array.isArray(ease.c) ? "" : ease.c });
  view.append(cv, text, btn("Apply", apply, "main"),
    el("div", { className: "hint", textContent: "Select at least 2 neighbouring keyframes. Two-part curves need 3: the second part goes to every other pair of keys." }));
  CURVES.forEach(([title, list]) => view.append(el("div", { className: "head", textContent: title }), el("div", { className: "grid curves" }, list.map(([n, c, c2, back]) => {
    const e = { c, c2: c2 || null, back: !!back }, card = speedCard(n, e, x => { ease = e; mark(x); draw(); }, apply);
    onHover(card, t => draw(t, e), () => draw());
    if (JSON.stringify(e) === JSON.stringify(ease)) card.classList.add("chosen");
    cards.push(card);
    return card;
  }))));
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
  ["text", "Text", textTab], ["glass", "Glass", glass], ["bg", "Backgrounds", backgrounds], ["bounce", "Bounce", bounce], ["flow", "Flow", flow]]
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
  flow: ["#5e5ce6", '<path d="M4 20C14 20 10 4 20 4"/><circle cx="4" cy="20" r="2"/><circle cx="20" cy="4" r="2"/>']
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
    // in a low panel the dock scrolls sideways and would cut icons that rise out of it
    b.firstElementChild.style.transform = innerHeight <= 480 ? `scale(${1 + wave * 0.12})` : `translateY(${-wave * 0.45}rem) scale(${1 + wave * 0.5})`;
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
