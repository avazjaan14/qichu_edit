// Saves text animations from a stand-in for After Effects and puts them on another layer.
// The stand-in is strict on purpose: adding a property makes every older reference invalid.
"use strict";
const fs = require("fs"), path = require("path"), A = require("assert");
const src = fs.readFileSync(path.join(__dirname, "../ext/host/host.jsx"), "utf8");
const enumOf = (...n) => Object.fromEntries(n.map((k, i) => [k, 6000 + i]));
const PropertyType = enumOf("PROPERTY", "INDEXED_GROUP", "NAMED_GROUP"), KeyframeInterpolationType = enumOf("LINEAR", "BEZIER", "HOLD");
const PropertyValueType = enumOf("NO_VALUE", "OneD", "TwoD", "ThreeD", "TwoD_SPATIAL", "ThreeD_SPATIAL", "COLOR", "CUSTOM_VALUE", "TEXT_DOCUMENT", "LAYER_INDEX");
const V = PropertyValueType, leaf = (m, t, v) => ({ m, t, v, d: v, keys: [], x: "" }), named = (m, ...k) => ({ m, k }), indexed = (m, make) => ({ m, k: [], make });
const PROPS = { "ADBE Text Opacity": [V.OneD, 100], "ADBE Text Position 3D": [V.ThreeD_SPATIAL, [0, 0, 0]], "ADBE Text Scale 3D": [V.ThreeD, [100, 100, 100]], "ADBE Text Blur": [V.TwoD, [0, 0]] };
const selector = () => ({ ...named("ADBE Text Selector", leaf("ADBE Text Percent Start", V.OneD, 0), leaf("ADBE Text Percent End", V.OneD, 100), leaf("ADBE Text Index Start", V.OneD, 0),
  named("ADBE Text Range Advanced", leaf("ADBE Text Range Units", V.OneD, 1), leaf("ADBE Text Range Type2", V.OneD, 1), leaf("ADBE Text Randomize Order", V.OneD, 0))), units: true });
const animator = () => named("ADBE Text Animator", indexed("ADBE Text Selectors", m => m === "ADBE Text Selector" ? selector() : m === "ADBE Text Expressible Selector" ? named(m, leaf("ADBE Text Expressible Amount", V.ThreeD, [100, 100, 100])) : null),
  { m: "ADBE Text Animator Properties", k: [], add: m => leaf(m, ...PROPS[m]) });
const effect = m => /Blur|Slider/.test(m) ? named(m, leaf(m + "-0001", V.OneD, 0), leaf(m + "-0002", V.CUSTOM_VALUE, null)) : null;
let gen = 0;
class P {
  constructor(n, up, i) { Object.assign(this, { n, up, propertyIndex: i, g: gen }); }
  ok() { if (this.g !== gen) throw new Error("After Effects error: Object is invalid"); return this.n; }
  get matchName() { return this.ok().m; }
  get name() { return this.ok().name || this.n.m; } set name(v) { this.ok().name = v; }
  get enabled() { return !this.ok().off; } set enabled(v) { this.ok().off = !v; }
  get propertyType() { const n = this.ok(); return n.make ? PropertyType.INDEXED_GROUP : n.k ? PropertyType.NAMED_GROUP : PropertyType.PROPERTY; }
  get numProperties() { return this.ok().k.length; }
  property(q) { const k = this.ok().k, i = typeof q === "number" ? q - 1 : k.findIndex(x => x.m === q); return k[i] ? new P(k[i], this, i + 1) : null; }
  canAddProperty(m) { return !!this.ok().make(m); }
  addProperty(m) { const n = this.ok(), c = (n.make || n.add)(m); if (!c) throw new Error("cannot add"); n.k.push(c); gen++; return new P(c, this, n.k.length); }
  hidden() { const s = this.up && this.up.n; if (s && s.units) { const byIndex = s.k[3].k[0].v === 2; if (byIndex ? /Percent/.test(this.n.m) : /Index/.test(this.n.m)) throw new Error("After Effects error: hidden property"); } }
  get propertyValueType() { return this.ok().t; }
  get value() { const n = this.ok(), v = n.keys.length ? n.keys[n.keys.length - 1].v : n.v; return Array.isArray(v) ? [...v] : v; }
  setValue(v) { this.hidden(); this.check(v); this.ok().v = v; }
  check(v) { const t = this.n.t; if (t === V.TEXT_DOCUMENT) return; if (t === V.CUSTOM_VALUE || Array.isArray(v) !== Array.isArray(this.n.d)) throw new Error("wrong type " + this.n.m); if ([].concat(v).some(x => typeof x !== "number" || !isFinite(x))) throw new Error("not a number"); }
  get isModified() { const n = this.ok(); return n.keys.length > 0 || JSON.stringify(n.v) !== JSON.stringify(n.d); }
  get numKeys() { return this.ok().keys.length; }
  removeKey(i) { this.ok().keys.splice(i - 1, 1); }
  setValueAtTime(t, v) { this.hidden(); this.check(v); const k = this.ok().keys; k.push({ t, v, a: KeyframeInterpolationType.LINEAR, b: KeyframeInterpolationType.LINEAR, ei: this.ease(0, 16), eo: this.ease(0, 16), si: [0, 0, 0], so: [0, 0, 0] }); k.sort((x, y) => x.t - y.t); }
  ease(s, i) { const n = this.n.t === V.TwoD ? 2 : this.n.t === V.ThreeD ? 3 : 1; return Array.from({ length: n }, () => ({ speed: s, influence: i })); }
  key(i) { return this.ok().keys[i - 1]; }
  keyTime(i) { return this.key(i).t; } keyValue(i) { return this.key(i).v; }
  keyInInterpolationType(i) { return this.key(i).a; } keyOutInterpolationType(i) { return this.key(i).b; }
  keyInTemporalEase(i) { return this.key(i).ei; } keyOutTemporalEase(i) { return this.key(i).eo; }
  keyInSpatialTangent(i) { return this.key(i).si; } keyOutSpatialTangent(i) { return this.key(i).so; }
  setInterpolationTypeAtKey(i, a, b) { Object.assign(this.key(i), { a, b }); }
  setTemporalEaseAtKey(i, a, b) { A.equal(a.length, this.ease(0, 0).length, "ease size " + this.n.m); Object.assign(this.key(i), { ei: a, eo: b, a: KeyframeInterpolationType.BEZIER, b: KeyframeInterpolationType.BEZIER }); }
  setSpatialTangentsAtKey(i, a, b) { if (!/SPATIAL/.test(Object.keys(V).find(k => V[k] === this.n.t))) throw new Error("not spatial"); Object.assign(this.key(i), { si: a, so: b }); }
  get canSetExpression() { return true; } get expression() { return this.ok().x; } set expression(x) { this.ok().x = x; } get expressionEnabled() { return !!this.ok().x; } get expressionError() { return ""; }
  get dimensionsSeparated() { return !!this.ok().split; } set dimensionsSeparated(v) { this.ok().split = v; }
}
class TextLayer extends P {
  constructor(name, pos) {
    super(named("layer",
      named("ADBE Text Properties", { ...leaf("ADBE Text Document", V.TEXT_DOCUMENT, { text: name }) }, named("ADBE Text More Options", leaf("ADBE Text Anchor Point Option", V.OneD, 1)), indexed("ADBE Text Animators", m => m === "ADBE Text Animator" ? animator() : null)),
      indexed("ADBE Effect Parade", effect),
      named("ADBE Transform Group", leaf("ADBE Anchor Point", V.ThreeD_SPATIAL, [0, 0, 0]), leaf("ADBE Position", V.ThreeD_SPATIAL, pos), leaf("ADBE Position_0", V.OneD, pos[0]), leaf("ADBE Position_1", V.OneD, pos[1]), leaf("ADBE Position_2", V.OneD, 0),
        leaf("ADBE Scale", V.ThreeD, [100, 100, 100]), leaf("ADBE Rotate Z", V.OneD, 0), leaf("ADBE Opacity", V.OneD, 100))));
    this.n.name = name; this.inPoint = 0; this.selected = false; this.threeDLayer = this.motionBlur = false;
  }
  ok() { return this.n; }
  applyPreset(f) { this.up2 = [this.comp.selectedLayers.map(l => l.n.name).join(), f.fsName]; this.n.k[0].k[0].v = { text: "PRESET WORDS" }; }
}
class CompItem { constructor(id, ...l) { this.id = id; this.name = "Comp " + id; this.time = 0; this.duration = 5; this.l = l; this.usedIn = []; l.forEach(x => (x.comp = this)); }
  get numLayers() { return this.l.length; } layer(i) { return this.l[i - 1]; } get selectedLayers() { return this.l.filter(x => x.selected); } openInViewer() { app.project.activeItem = this; }
  get layers() { return { add: it => { const x = { source: it, selected: false }; this.l.unshift(x); return x; } }; } }
class FolderItem { constructor(...k) { this.k = k; this.comment = ""; } get numItems() { return this.k.length; } item(i) { return this.k[i - 1]; } }
class FootageItem {} class ImportOptions { constructor(f) { this.f = f; } } class KeyframeEase { constructor(s, i) { A(i >= 0.1 && i <= 100); this.speed = s; this.influence = i; } }
class File { constructor(p) { this.fsName = p; this.exists = true; } }
const app = { project: { activeItem: null, items: [], get numItems() { return this.items.length; }, item(i) { return this.items[i - 1]; } }, beginUndoGroup() {}, endUndoGroup() {}, beginSuppressDialogs() {}, endSuppressDialogs() {} };
const G = { app, File, CompItem, FolderItem, FootageItem, TextLayer, ImportOptions, KeyframeEase, PropertyType, PropertyValueType, KeyframeInterpolationType };
const H = new Function(...Object.keys(G), src + "\nreturn QichuEditHost;")(...Object.values(G));
const call = (f, p) => { const r = JSON.parse(H.run(f, p)); if (!r.ok) throw new Error(r.error); return r.data; };
const get = (l, ...p) => p.reduce((a, q) => a.property(q), l), T = "ADBE Text Properties", AN = "ADBE Text Animators", TR = "ADBE Transform Group";
const near = (a, b) => [].concat(a).forEach((x, i) => A(Math.abs(x - [].concat(b)[i]) < 1e-6, a + " vs " + b));

// a layer with an animator in Index units, an effect, moving position and scale, and an expression
const s = new TextLayer("Source", [960, 540, 0]), c1 = new CompItem(1, s); app.project.activeItem = c1; s.selected = true;
A.throws(() => call("readText"), /has no animation/);
get(s, T, AN).addProperty("ADBE Text Animator").name = "My animator";
const an = () => get(s, T, AN, 1);
an().property("ADBE Text Animator Properties").addProperty("ADBE Text Opacity"); get(an(), "ADBE Text Animator Properties", 1).setValue(0);
an().property("ADBE Text Animator Properties").addProperty("ADBE Text Position 3D"); get(an(), "ADBE Text Animator Properties", 2).setValue([0, 80, 0]);
an().property("ADBE Text Selectors").addProperty("ADBE Text Selector");
const sel = get(an(), "ADBE Text Selectors", 1); get(sel, "ADBE Text Range Advanced", "ADBE Text Range Units").setValue(2); get(sel, "ADBE Text Range Advanced", "ADBE Text Range Type2").setValue(3);
sel.property("ADBE Text Index Start").setValueAtTime(3, 0); sel.property("ADBE Text Index Start").setValueAtTime(4, 9); sel.property("ADBE Text Index Start").setTemporalEaseAtKey(2, [new KeyframeEase(0, 80)], [new KeyframeEase(0, 33)]);
an().property("ADBE Text Selectors").addProperty("ADBE Text Expressible Selector"); get(an(), "ADBE Text Selectors", 2, "ADBE Text Expressible Amount").expression = "textIndex*10";
s.property("ADBE Effect Parade").addProperty("ADBE Gaussian Blur 2").name = "Soft"; get(s, "ADBE Effect Parade", 1, 1).setValue(12);
const pos = get(s, TR, "ADBE Position"); [[2, [100, 540, 0]], [3, [960, 540, 0]], [5, [960, 540, 0]], [6, [2000, 540, 0]]].forEach(([t, v]) => pos.setValueAtTime(t, v)); pos.setSpatialTangentsAtKey(1, [0, 0, 0], [50, 0, 0]);
const sc = get(s, TR, "ADBE Scale"); sc.setValueAtTime(2, [0, 0, 100]); sc.setValueAtTime(3, [100, 100, 100]); sc.setTemporalEaseAtKey(2, [1, 2, 3].map(() => new KeyframeEase(10, 70)), [1, 2, 3].map(() => new KeyframeEase(0, 33)));
get(s, TR, "ADBE Opacity").setValue(50); // standing still: must not travel
s.motionBlur = true;

const saved = JSON.parse(JSON.stringify(call("readText")));
A.equal(saved.length, 1); const d = saved[0]; A.equal(d.linked, 0); A.equal(d.skipped, 0); near(d.first, 2); near(d.length, 4);

const t = new TextLayer("Target words", [300, 200, 0]), bystander = new TextLayer("Other", [0, 0, 0]), c2 = new CompItem(2, bystander, t); c2.time = 10; app.project.activeItem = c2;
A.throws(() => call("applyText", d), /Select a layer/); t.selected = true; get(t, TR, "ADBE Scale").setValue([50, 50, 100]);
A.equal(call("applyText", d), "Animation added.");
A.equal(get(t, T, AN, 1).name, "My animator"); near(get(t, T, AN, 1, "ADBE Text Animator Properties", "ADBE Text Position 3D").value, [0, 80, 0]);
const st = get(t, T, AN, 1, "ADBE Text Selectors", 1, "ADBE Text Index Start"); near([1, 2].map(i => st.keyTime(i)), [11, 12]); A.equal(st.keyInTemporalEase(2)[0].influence, 80);
A.equal(get(t, T, AN, 1, "ADBE Text Selectors", 2, "ADBE Text Expressible Amount").expression, "textIndex*10");
A.equal(get(t, "ADBE Effect Parade", 1).name, "Soft"); near(get(t, "ADBE Effect Parade", 1, 1).value, 12);
const q = get(t, TR, "ADBE Position"); near(q.keyTime(1), 10); near(q.keyValue(1), [-560, 200, 0]); near(q.keyValue(2), [300, 200, 0]); near(q.keyValue(4), [1340, 200, 0]); near(q.keyOutSpatialTangent(1), [50, 0, 0]);
const z = get(t, TR, "ADBE Scale"); near(z.keyValue(1), [0, 0, 100]); near(z.keyValue(2), [50, 50, 100]); near(z.keyInTemporalEase(2)[0].speed, 5);
near(get(t, TR, "ADBE Opacity").value, 100); A.equal(get(t, T, "ADBE Text Document").value.text, "Target words"); A(t.motionBlur && c2.motionBlur); A.equal(get(bystander, T, AN).numProperties, 0);

// tied to another layer: reported, so the panel can offer to save the whole comp
get(s, TR, "ADBE Opacity").expression = 'thisComp.layer("CTRL").effect("x")(1)'; app.project.activeItem = c1; A.equal(call("readText")[0].linked, 1);
// no layer selected: every animated text layer of the comp
s.selected = false; A.equal(call("readText").length, 1);
app.project.activeItem = new CompItem(3); A.throws(() => call("readText"), /No text layer/);
// presets go to one layer at a time and keep the words
app.project.activeItem = c2; bystander.selected = true; call("applyPreset", { path: "a.ffx" }); A.deepEqual([t.up2[0], bystander.up2[0]], ["Target words", "Other"]); A.equal(get(t, T, "ADBE Text Document").value.text, "Target words"); A(t.selected && bystander.selected);
// a template project: only comps with text, the demo comp first, added to the comp that was open
const title = new CompItem(11, new TextLayer("Hi", [0, 0, 0])), demo = new CompItem(12, { source: title }), plain = new CompItem(13); title.usedIn = [demo];
app.project.importFile = () => { const f = new FolderItem(new FolderItem(title), demo, plain); app.project.items = [c1, c2, f, title, demo, plain]; app.project.activeItem = null; return f; };
let r = call("openPack", { path: "pack.aep" }); A.deepEqual([r.main.map(x => x.id), r.all.map(x => x.id)], [[12], [11, 12]]); A.equal(app.project.activeItem, c2);
app.project.importFile = () => { throw new Error("imported twice"); }; call("openPack", { path: "pack.aep" });
app.project.activeItem = title; A(/Added/.test(call("usePack", { id: 11 }))); A.equal(c2.l[0].source, title); A.equal(c2.l[0].startTime, 10); A.throws(() => call("usePack", { id: 99 }), /no longer/);
app.version = "22.6x64"; { const keep = new FolderItem(), junk = new FolderItem(); keep.id = 501; junk.id = 502; junk.remove = () => { app.project.items = app.project.items.filter(x => x !== junk); }; keep.remove = () => { throw new Error("removed a folder of the user"); }; app.project.items.push(keep); app.project.importFile = () => { app.project.items.push(junk); throw new Error("created with After Effects version 24.0"); }; try { call("openPack", { path: "new.aep" }); } catch (e) {} A(app.project.items.includes(keep) && !app.project.items.includes(junk)); }
app.version = "22.6x64"; app.project.importFile = () => { throw new Error("After Effects error: The file was created with After Effects version 24.0 (Macintosh 64)"); }; A.throws(() => call("openPack", { path: "new.aep" }), /needs After Effects 2024 or newer. This is After Effects 2022/);
// answers are plain ASCII and can be asked for again
const raw = H.run("info", {}, "7-1"); A(/^[\x20-\x7e]*$/.test(H.run("nope\u040e", {}, "x"))); H.run("info", {}, "7-1"); A.equal(H.result("7-1"), raw); A.equal(H.result("other"), "none");
title.name = "\u0417\u0430\u0433\u043e\u043b\u043e\u0432\u043e\u043a \ud83d"; A(/^[\x20-\x7e]*$/.test(H.run("openPack", { path: "pack.aep" }, "y"))); A.equal(call("openPack", { path: "pack.aep" }).all[0].name, title.name);
console.log("Text animations ok");
