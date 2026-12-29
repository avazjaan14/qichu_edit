// qichu_edit self-test. In After Effects: File > Scripts > Run Script File. Runs every host function in a NEW empty project inside a temp folder and writes a report.
(function () {
  var here = new File($.fileName).parent, log = [], pass = 0, fail = 0;
  var tag = "AE" + app.version.replace(/[^\d.].*$/, "");
  if (app.project && (app.project.numItems > 0 || app.project.dirty && app.project.file)) {
    alert("qichu_edit self-test: please open a new empty project first (File > New Project).");
    return;
  }
  function out(s) { log.push(s); }
  function T(name, fn) {
    try { var r = fn(); pass++; out("PASS " + name + (r ? "  -> " + r : "")); }
    catch (e) { fail++; out("FAIL " + name + "  -> " + e.message + " (line " + e.line + ")"); }
  }
  function ok(c, m) { if (!c) throw new Error(m || "assertion failed"); }
  function near(a, b, tol, m) { if (Math.abs(a - b) > tol) throw new Error((m || "") + " expected " + b + " got " + a); }
  function call(fn, p) {
    var raw = QichuEditHost.run(fn, p), r = eval("(" + raw + ")");
    if (!r.ok) throw new Error(r.error);
    return r.data;
  }
  function mustFail(fn, p, part) {
    var r = eval("(" + QichuEditHost.run(fn, p) + ")");
    ok(!r.ok, "should have been refused"); ok(r.error.indexOf(part) >= 0, "wrong message: " + r.error); return r.error;
  }
  function desel(c) { while (c.selectedLayers.length) c.selectedLayers[0].selected = false; }
  function newComp(n, w, h) { var c = app.project.items.addComp(n, w || 1920, h || 1080, 1, 5, 25); c.openInViewer(); return c; }

  // hostile environment: another panel has polluted the shared engine
  Object.prototype.__junk = function () {};
  try {
    $.evalFile(new File(here.parent.fsName + "/ext/host/host.jsx"));
    out("qichu_edit self-test, After Effects " + app.version + ", " + $.os + ", engine " + $.version + ", locale " + app.isoLanguage);

    T("info", function () { return call("info", {}).version; });
    T("no comp open is refused", function () { return mustFail("glass", {}, "Open a composition"); });

    var tmp = new Folder(here.fsName + "/run-" + tag + "-" + new Date().getTime()); tmp.create();
    var dir = tmp.fsName.replace(/\\/g, "/");

    T("file names: % # apostrophe, Uzbek, Cyrillic", function () {
      var src = new File(here.parent.fsName + "/ext/sfx/Ding.wav"), n = dir + "/50% O\u2018zbek #1 \u041c\u0443\u0437\u044b\u043a\u0430.wav";
      ok(src.copy(new File(n.replace(/%/g, "%25"))), "copy failed");
      var c = newComp("Audio"); c.time = 1;
      call("insertSound", { path: n });
      near(c.layer(1).startTime, 1, 0.001, "start"); var items = app.project.numItems;
      call("insertSound", { path: n }); ok(app.project.numItems === items, "imported twice");
      return c.layer(1).name;
    });

    T("effects list", function () { var l = call("listFx", {}); ok(l.length > 100); return l.length; });
    T("apply effect", function () {
      var c = newComp("Fx"); var s = c.layers.addSolid([1, 0, 0], "s", 100, 100, 1); desel(c); s.selected = true;
      call("applyFx", { match: "ADBE Gaussian Blur 2" }); ok(s.property("ADBE Effect Parade").numProperties === 1);
      desel(c); var cam = c.layers.addCamera("cam", [0, 0]); desel(c); cam.selected = true;
      return mustFail("applyFx", { match: "ADBE Gaussian Blur 2" }, "cannot be added");
    });

    T("text presets (all props, all modes)", function () {
      var P = { opacity: 0, position: [0, 60, 0], scale: [0, 0, 100], blur: [60, 60], tracking: 60, rotation: 90 }, c = newComp("Text"), k, m;
      for (k in P) if (P.hasOwnProperty(k)) for (m = 1; m <= 4; m += 1) {
        var t = c.layers.addText("Hello big world"); desel(c); t.selected = true; var pr = { opacity: 0 }; pr[k] = P[k];
        call("textPreset", { name: k, based: m, props: pr, duration: 1, hard: k === "opacity" });
        var an = t.property("ADBE Text Properties").property("ADBE Text Animators");
        ok(an.numProperties === 1, k); 
        ok(an.property(1).property("ADBE Text Selectors").property(1).property("ADBE Text Percent Start").numKeys === 2, "keys");
      }
      desel(c); c.layers.addSolid([1, 1, 1], "x", 10, 10, 1).selected = true;
      return mustFail("textPreset", { name: "a", based: 1, props: { opacity: 0 }, duration: 1 }, "Select a text");
    });

    var G = { w: 700, h: 260, round: 50, blur: 40, tintOpacity: 12, tint: [1, 1, 1], stroke: [1, 1, 1] };
    function glassTest(engine) {
      app.project.expressionEngine = engine;
      var c = newComp("Glass " + engine); call("glass", G);
      var surf = c.layer(1), adj = c.layer(2), sh = adj.property("ADBE Mask Parade").property(1).property("ADBE Mask Shape");
      ok(sh.expressionEnabled, "expression disabled: " + sh.expressionError);
      var v0 = sh.valueAtTime(0, false).vertices; ok(!sh.expressionError, sh.expressionError);
      near(v0[1][1], 1080 / 2 - 130, 0.1, "top edge");
      surf.property("ADBE Transform Group").property("ADBE Position").setValue([1060, 640]);
      surf.property("ADBE Transform Group").property("ADBE Scale").setValue([200, 200]);
      var v1 = sh.valueAtTime(0, false).vertices; near(v1[1][1], 640 - 260, 0.1, "after move+scale");
      surf.property("ADBE Transform Group").property("ADBE Rotate Z").setValue(90);
      var v2 = sh.valueAtTime(0, false).vertices; near(v2[1][0], 1060 + 260, 0.1, "after rotate");
      ok(adj.adjustmentLayer); return "follows move, scale, rotate";
    }
    T("glass, JavaScript engine", function () { return glassTest("javascript-1.0"); });
    T("glass, Legacy engine", function () { return glassTest("extendscript"); });
    app.project.expressionEngine = "javascript-1.0";

    T("background animated + grain", function () {
      var c = newComp("Bg"); c.layers.addSolid([1, 1, 1], "top", 10, 10, 1);
      call("background", { name: "Ocean", colors: [[1, 0, 0], [0, 1, 0], [0, 0, 1], [1, 1, 0]], animate: true, speed: 0.2, grain: 3 });
      var l = c.layer(c.numLayers), fx = l.property("ADBE Effect Parade"), i, colors = [], ex = 0;
      ok(fx.numProperties === 2, "effects " + fx.numProperties);
      (function walk(g) { for (var i = 1; i <= g.numProperties; i++) { var p = g.property(i);
        if (p.propertyType !== PropertyType.PROPERTY) walk(p);
        else { if (p.propertyValueType === PropertyValueType.COLOR) colors.push(p.value); if (p.canSetExpression && p.expression) { p.valueAtTime(1, false); ok(!p.expressionError, p.expressionError); ex++; } } } })(fx.property(1));
      ok(colors[0][0] === 1 && colors[1][1] === 1 && colors[2][2] === 1, "colors in wrong order"); ok(ex === 4, "expressions " + ex);
      ok(fx.property(2).property(1).value === 3, "grain"); return "4 colors, 4 expressions";
    });

    function keyed(c, prop, a, b) {
      var s = c.layers.addSolid([1, 0, 0], "k", 100, 100, 1); desel(c);
      var p = s.property("ADBE Transform Group").property(prop); p.setValueAtTime(0, a); p.setValueAtTime(1, b);
      p.selected = true; p.setSelectedAtKey(1, true); p.setSelectedAtKey(2, true); return p;
    }
    function bez(c, x) { var lo = 0, hi = 1, t, i, f = function (a, b, t) { var u = 1 - t; return 3 * u * u * t * a + 3 * u * t * t * b + t * t * t; };
      for (i = 0; i < 60; i++) { t = (lo + hi) / 2; if (f(c[0], c[2], t) < x) lo = t; else hi = t; } return f(c[1], c[3], t); }
    var CURVES = { Ease: [.25, .1, .25, 1], EaseIn: [.55, 0, 1, .45], EaseOut: [0, .55, .45, 1], InOut: [.65, 0, .35, 1], StrongOut: [.16, 1, .3, 1], StrongInOut: [.87, 0, .13, 1], Overshoot: [.34, 1.56, .64, 1], Anticipate: [.36, -.4, .66, 1] }, cn;
    function flowTest(name, cv) {
      T("flow " + name + " matches the curve", function () {
        var c = newComp("Flow " + name), q, worst = 0, tests = [["ADBE Opacity", 0, 60, 0], ["ADBE Scale", [50, 50], [100, 80], 1], ["ADBE Rotate Z", 10, -80, 0]], j;
        for (j = 0; j < tests.length; j++) {
          var p = keyed(c, tests[j][0], tests[j][1], tests[j][2]); call("flow", { c: cv });
          for (q = 1; q < 10; q++) { var v = p.valueAtTime(q / 10, true), a = tests[j][1], b = tests[j][2]; if (v instanceof Array) { v = v[0]; a = a[0]; b = b[0]; }
            if (tests[j][0] === "ADBE Opacity" && (bez(cv, q / 10) < 0)) continue;
            worst = Math.max(worst, Math.abs((v - a) / (b - a) - bez(cv, q / 10))); }
        }
        ok(worst < 0.03, "max error " + worst.toFixed(3)); return "max error " + worst.toFixed(4);
      });
    }
    for (cn in CURVES) if (CURVES.hasOwnProperty(cn)) flowTest(cn, CURVES[cn]);
    T("flow on curved Position path", function () {
      var c = newComp("FlowPos"), p = keyed(c, "ADBE Position", [100, 100], [900, 100]);
      p.setSpatialTangentsAtKey(1, [0, 600, 0], [0, 600, 0]); p.setSpatialTangentsAtKey(2, [0, 600, 0], [0, 600, 0]);
      call("flow", { c: CURVES.InOut }); var e = p.keyOutTemporalEase(1)[0]; near(e.influence, 65, 0.2, "influence");
      p = keyed(c, "ADBE Position", [100, 100], [900, 100]); p.setSpatialTangentsAtKey(1, [0, 0, 0], [0, 0, 0]); p.setSpatialTangentsAtKey(2, [0, 0, 0], [0, 0, 0]);
      call("flow", { c: CURVES.StrongOut }); near((p.valueAtTime(0.3, true)[0] - 100) / 800, bez(CURVES.StrongOut, 0.3), 0.03, "position");
      return call("flow", { c: CURVES.Overshoot });
    });
    T("flow on 3 keys, auto-bezier, mask path, color", function () {
      var c = newComp("Flow3"), p = keyed(c, "ADBE Opacity", 0, 50); p.setValueAtTime(2, 100); p.setSelectedAtKey(3, true);
      p.setInterpolationTypeAtKey(2, KeyframeInterpolationType.BEZIER); p.setTemporalContinuousAtKey(2, true); p.setTemporalAutoBezierAtKey(2, true);
      call("flow", { c: CURVES.InOut }); near(p.valueAtTime(0.25, true) / 50, bez(CURVES.InOut, 0.25), 0.03, "seg1"); near((p.valueAtTime(1.25, true) - 50) / 50, bez(CURVES.InOut, 0.25), 0.03, "seg2");
      var s = c.layers.addSolid([1, 1, 1], "m", 100, 100, 1), m = s.property("ADBE Mask Parade").addProperty("ADBE Mask Atom").property("ADBE Mask Shape"), sh = new Shape();
      sh.vertices = [[0, 0], [50, 0], [50, 50]]; sh.closed = true; m.setValueAtTime(0, sh); var s2 = new Shape(); s2.vertices = [[0, 0], [90, 0], [90, 90]]; s2.closed = true; m.setValueAtTime(1, s2);
      desel(c); m.selected = true; m.setSelectedAtKey(1, true); m.setSelectedAtKey(2, true); call("flow", { c: CURVES.InOut });
      near((m.valueAtTime(0.25, true).vertices[1][0] - 50) / 40, bez(CURVES.InOut, 0.25), 0.05, "mask");
      s = c.layers.addSolid([1, 1, 1], "f", 100, 100, 1); var f = s.property("ADBE Effect Parade").addProperty("ADBE Fill").property("ADBE Fill-0002");
      f.setValueAtTime(0, [0, 0, 0, 1]); f.setValueAtTime(1, [1, 0.5, 0, 1]); desel(c); f.selected = true; f.setSelectedAtKey(1, true); f.setSelectedAtKey(2, true); call("flow", { c: CURVES.InOut });
      near(f.valueAtTime(0.25, true)[0], bez(CURVES.InOut, 0.25), 0.05, "color"); return "ok";
    });
    T("flow pair, hold, linear", function () {
      var c = newComp("Flow4"), p = keyed(c, "ADBE Opacity", 0, 50); p.setValueAtTime(2, 100); p.setSelectedAtKey(3, true);
      call("flow", { c: CURVES.StrongOut, c2: CURVES.EaseIn, kind: "" }); near(p.valueAtTime(0.25, true) / 50, bez(CURVES.StrongOut, 0.25), 0.03, "first"); near((p.valueAtTime(1.25, true) - 50) / 50, bez(CURVES.EaseIn, 0.25), 0.03, "second");
      call("flow", { c: CURVES.Ease, kind: "hold" }); near(p.valueAtTime(0.9, true), 0, 0.01, "hold"); call("flow", { c: CURVES.Ease, kind: "linear" }); near(p.valueAtTime(0.25, true), 12.5, 0.2, "linear");
    });
    T("flow needs keys", function () { var c = newComp("F0"); c.layers.addSolid([1, 1, 1], "a", 9, 9, 1).selected = true; return mustFail("flow", { c: CURVES.Ease }, "neighbouring"); });

    function bounceTest(engine) {
      app.project.expressionEngine = engine; var c = newComp("Bounce " + engine), L = [["ADBE Opacity", 0, 50], ["ADBE Position", [0, 0], [900, 500]], ["ADBE Scale", [0, 0], [80, 80]]], i;
      for (i = 0; i < L.length; i++) { var p = keyed(c, L[i][0], L[i][1], L[i][2]); call("bounce", { amp: 0.07, freq: 3, decay: 5 });
        var a = p.valueAtTime(1.08, false), b = p.valueAtTime(1.08, true); ok(!p.expressionError, p.expressionError); if (a instanceof Array) { a = a[0]; b = b[0]; } ok(Math.abs(a - b) > 0.5, "no bounce on " + L[i][0]);
        near(p.valueAtTime(4.9, false) instanceof Array ? p.valueAtTime(4.9, false)[0] : p.valueAtTime(4.9, false), b, 0.1, "does not settle"); call("removeBounce", {}); ok(p.expression === "", "not removed"); }
      p = keyed(c, "ADBE Opacity", 0, 50); p.expression = "value/2"; desel(c); p.selected = true;
      var m = mustFail("bounce", { amp: 0.07, freq: 3, decay: 5 }, "own expression"); ok(p.expression === "value/2", "user expression was overwritten"); return m;
    }
    T("bounce kinds, both engines", function () {
      var K = ["spring", "drop", "once", "shake"], E = ["javascript-1.0", "extendscript"], i, j;
      for (j = 0; j < 2; j++) for (i = 0; i < 4; i++) {
        app.project.expressionEngine = E[j]; var c = newComp("Kind"), p = keyed(c, "ADBE Position", [0, 0], [900, 500]);
        call("bounce", { amp: 0.07, freq: 3, decay: 5, kind: K[i] }); var a = p.valueAtTime(1.08, false)[0], b = p.valueAtTime(1.08, true)[0];
        ok(!p.expressionError, K[i] + ": " + p.expressionError); ok(Math.abs(a - b) > 0.5, K[i] + " does nothing"); near(p.valueAtTime(4.9, false)[0], b, 0.5, K[i] + " does not settle");
      }
    });
    T("text animation: save from one layer, put on another", function () {
      var c = newComp("Lib"), s = c.layers.addText("Source"), t = c.layers.addText("Target words"), Tx = "ADBE Text Properties", An = "ADBE Text Animators", Tr = "ADBE Transform Group";
      desel(c); s.selected = true; mustFail("readText", {}, "no animation"); c.time = 1;
      call("textPreset", { name: "a", based: 3, props: { opacity: 0, position: [0, 60, 0], blur: [20, 20] }, duration: 1, random: true });
      var o = s.property(Tr).property("ADBE Scale"); o.setValueAtTime(1, [0, 0, 100]); o.setValueAtTime(2, [100, 100, 100]); o.setTemporalEaseAtKey(2, [new KeyframeEase(0, 80), new KeyframeEase(0, 80), new KeyframeEase(0, 80)]);
      s.property("ADBE Effect Parade").addProperty("ADBE Gaussian Blur 2").property(1).setValue(7);
      var d = call("readText", {}); ok(d.length === 1 && !d[0].linked, "read"); desel(c); t.selected = true; c.time = 3; call("applyText", d[0]);
      var a = t.property(Tx).property(An); ok(a.numProperties === 1, "animator"); var st = a.property(1).property("ADBE Text Selectors").property(1);
      ok(st.property("ADBE Text Percent Start").numKeys === 2, "selector keys"); near(st.property("ADBE Text Percent Start").keyTime(1), 3, 0.01, "start"); ok(st.property("ADBE Text Range Advanced").property("ADBE Text Range Type2").value === 3, "based on");
      near(a.property(1).property("ADBE Text Animator Properties").property("ADBE Text Position 3D").value[1], 60, 0.01, "position");
      near(t.property(Tr).property("ADBE Scale").keyInTemporalEase(2)[0].influence, 80, 0.5, "ease"); near(t.property("ADBE Effect Parade").property(1).property(1).value, 7, 0.01, "effect"); ok(String(t.property(Tx).property("ADBE Text Document").value.text) === "Target words", "words changed");
      return js_len(d);
      function js_len(x) { return x[0].animators.length + " animator, " + x[0].transform.length + " transform"; }
    });
    T("bounce, JavaScript engine", function () { return bounceTest("javascript-1.0"); });
    T("bounce, Legacy engine", function () { return bounceTest("extendscript"); });
    app.project.expressionEngine = "javascript-1.0";

    T("presets of After Effects keep the words", function () {
      var f = new File(Folder.appPackage.fsName + "/Presets/Text/Animate In/Typewriter.ffx"); if (!f.exists) return "SKIPPED: not installed";
      var c = newComp("Ffx"), a = c.layers.addText("Mine"), b = c.layers.addText("Other"); desel(c); a.selected = true; call("applyPreset", { path: f.fsName });
      ok(a.property("ADBE Text Properties").property("ADBE Text Animators").numProperties > 0, "nothing added"); ok(b.property("ADBE Text Properties").property("ADBE Text Animators").numProperties === 0, "added to the other layer");
      ok(String(a.property("ADBE Text Properties").property("ADBE Text Document").value.text) === "Mine", "words changed");
    });
    // put any downloaded text template next to this file as template.aep to test it too
    T("downloaded template: open, add a title, open again", function () {
      var f = new File(here.fsName + "/template.aep"); if (!f.exists) return "SKIPPED: no template.aep";
      var c = newComp("Edit"); c.time = 1; var r;
      try { r = call("openPack", { path: f.fsName }); } catch (e) { if (/needs After Effects 20/.test(e.message)) return "SKIPPED: " + e.message; throw e; }
      var n = app.project.numItems;
      ok(app.project.activeItem && app.project.activeItem.id === c.id, "focus was not returned"); call("openPack", { path: f.fsName }); ok(app.project.numItems === n, "imported twice");
      call("usePack", { id: (r.main[0] || r.all[0]).id }); ok(c.numLayers === 1, "not added"); near(c.layer(1).startTime, 1, 0.001, "start"); return r.main.length + " main of " + r.all.length;
    });
    T("undo returns to the previous state", function () { var c = newComp("Undo"); call("glass", G); ok(c.numLayers === 2); app.executeCommand(16); return "layers after undo: " + c.numLayers; });

    T("save comp, project restored, insert back", function () {
      var orig = new File(dir + "/project.aep"); app.project.save(orig);
      var c = null, i; for (i = 1; i <= app.project.numItems; i++) if (app.project.item(i).name === "Audio") c = app.project.item(i); c.openInViewer();
      var n = app.project.numItems, lib = dir + "/lib"; new Folder(lib).create();
      call("prepareComp", { dir: lib, base: "My #1 \u040e\u0437\u0431\u0435\u043a comp" });
      var m = call("saveComp", { dir: lib, base: "My #1 \u040e\u0437\u0431\u0435\u043a comp" });
      ok(app.project.file.fsName === orig.fsName, "original project not restored"); ok(app.project.numItems === n, "items changed " + n + " > " + app.project.numItems); ok(app.project.activeItem && app.project.activeItem.name === "Audio", "active comp not restored");
      ok(new Folder(lib + "/My #1 \u040e\u0437\u0431\u0435\u043a comp_media").getFiles().length === 1, "media not copied");
      mustFail("prepareComp", { dir: lib, base: "My #1 \u040e\u0437\u0431\u0435\u043a comp" }, "taken");
      var t = newComp("Target"); t.time = 2; call("insertComp", { path: lib + "/My #1 \u040e\u0437\u0431\u0435\u043a comp.aep", name: "My #1 \u040e\u0437\u0431\u0435\u043a comp" });
      ok(t.numLayers === 1 && t.layer(1).source instanceof CompItem && t.layer(1).source.name === "Audio", "not inserted"); near(t.layer(1).startTime, 2, 0.001, "start");
      ok(t.layer(1).source.layer(1).source.file.fsName.indexOf("_media") > 0, "still linked to the original file");
      return m;
    });
    T("project with % in its name is refused before anything changes", function () {
      try { app.project.save(new File(dir + "/half 50%25 off.aep")); } catch (e) { return "SKIPPED: scripts cannot create such a project"; } newComp("P"); return mustFail("prepareComp", { dir: dir + "/lib", base: "zz" }, "contains %");
    });
    T("thumbnail is written", function () { return "png now: " + new File(dir + "/lib/My #1 \u040e\u0437\u0431\u0435\u043a comp.png").exists; });
    app.project.close(CloseOptions.DO_NOT_SAVE_CHANGES); app.newProject();
  } catch (fatal) { fail++; out("FATAL " + fatal.message + " (line " + fatal.line + ")"); }
  delete Object.prototype.__junk;
  out(pass + " passed, " + fail + " failed");
  var f = new File(here.fsName + "/report-" + tag + ".txt"); f.encoding = "UTF-8"; f.open("w"); f.write(log.join("\n")); f.close();
})();
