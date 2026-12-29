// qichu_edit host script (ExtendScript, ES3) - After Effects + Premiere Pro
// Every CEP panel in After Effects shares one ExtendScript engine, so the global name must be unique
// and nothing here may trust Object.prototype / Array.prototype to be clean.
var QichuEditHost = (function () {
  function q(s) {
    return '"' + String(s).replace(/[\\"\u0000-\u001f\u007f-\uffff]/g, function (c) {
      var h = c.charCodeAt(0).toString(16);
      return "\\u" + "0000".substr(h.length) + h;
    }) + '"';
  }
  function js(v) {
    var i, a, k;
    if (v === null || v === undefined) return "null";
    if (typeof v === "number") return isFinite(v) ? String(v) : "null";
    if (typeof v === "boolean") return String(v);
    if (v instanceof Array) {
      a = []; for (i = 0; i < v.length; i++) a.push(js(v[i]));
      return "[" + a.join(",") + "]";
    }
    if (typeof v === "object") {
      a = []; for (k in v) if (v.hasOwnProperty(k)) a.push(q(k) + ":" + js(v[k]));
      return "{" + a.join(",") + "}";
    }
    return q(v);
  }

  function comp() {
    var c = app.project && app.project.activeItem;
    if (!c || !(c instanceof CompItem)) throw new Error("Open a composition first.");
    return c;
  }
  function selLayers(c) {
    var s = c.selectedLayers;
    if (!s.length) throw new Error("Select a layer.");
    var a = [], i;
    for (i = 0; i < s.length; i++) a.push(s[i]);
    return a;
  }
  // File()/Folder() decode "%xx" in the path they are given, so a literal % has to be escaped
  function esc(p) { return String(p).replace(/%/g, "%25"); }
  function undo(name, fn) {
    app.beginUndoGroup("qichu_edit: " + name);
    try { return fn(); } finally { app.endUndoGroup(); }
  }

  // value types that can carry numeric easing / bounce maths
  function numeric(pr) {
    var T = PropertyValueType, t = pr.propertyValueType;
    return t === T.OneD || t === T.TwoD || t === T.ThreeD || t === T.TwoD_SPATIAL || t === T.ThreeD_SPATIAL || t === T.COLOR;
  }

  var F = {}, step = "";

  F.info = function () {
    return { app: (typeof CompItem !== "undefined") ? "AEFT" : "PPRO", version: app.version };
  };

  // ---------- Sounds ----------
  // The fade reads the layer's own in and out points, so it follows when the layer is trimmed or moved
  function fadeExpression(fi, fo) {
    return "// qichu_edit fade (seconds)\n" +
      "var fadeIn = " + fi + ", fadeOut = " + fo + ";\n" +
      "var end = Math.min(outPoint, thisComp.duration), g = 1;\n" +
      "if (fadeIn > 0) g = Math.min(g, (time - inPoint) / fadeIn);\n" +
      "if (fadeOut > 0) g = Math.min(g, (end - time) / fadeOut);\n" +
      "var d = g > 0.0001 ? 20 * Math.log(g) / Math.LN10 : -80;\n" +
      "[value[0] + d, value[1] + d];";
  }
  // Premiere stores the clip level as gain with +15 dB at 1.0, so 0 dB is 0.1778
  function premiereGain(db) { return Math.max(0, Math.min(1, Math.pow(10, (db - 15) / 20))); }
  function premiereLevel(track, at, p) {
    var i, k, clip = null, comp = null, level = null;
    for (i = 0; i < track.clips.numItems; i++) if (Math.abs(track.clips[i].start.seconds - at) < 0.05) clip = track.clips[i];
    if (!clip) return false;
    for (i = 0; i < clip.components.numItems && !comp; i++) {
      k = clip.components[i];
      if (/volume/i.test(k.matchName + " " + k.displayName) && !/channel/i.test(k.matchName + " " + k.displayName)) comp = k;
    }
    if (!comp) comp = clip.components[0];
    for (i = 0; i < comp.properties.numItems; i++) if (/level/i.test(comp.properties[i].displayName)) level = comp.properties[i];
    if (!level) level = comp.properties[1];
    if (!level) return false;
    var full = premiereGain(p.level), fi = p.fadeIn, fo = p.fadeOut, len = clip.end.seconds - clip.start.seconds, t0 = clip.inPoint.seconds;
    if (fi + fo > len) { k = len / (fi + fo); fi *= k; fo *= k; }
    if (!fi && !fo) { level.setValue(full, 1); return true; }
    level.setTimeVarying(true);
    function key(t, v) { level.addKey(t); level.setValueAtKey(t, v, 1); }
    if (fi) { key(t0, 0); key(t0 + fi, full); }
    if (fo) { if (!fi || fi + fo < len - 0.01) key(t0 + len - fo, full); key(t0 + len, 0); }
    return true;
  }
  F.insertSound = function (p) {
    var file = new File(esc(p.path));
    if (!file.exists) throw new Error("File not found.");
    p.level = Number(p.level) || 0; p.fadeIn = Number(p.fadeIn) || 0; p.fadeOut = Number(p.fadeOut) || 0;
    if (typeof CompItem !== "undefined") {
      var c = comp();
      return undo("sound", function () {
        var item = null, i;
        for (i = 1; i <= app.project.numItems; i++) {
          var it = app.project.item(i);
          if (it instanceof FootageItem && it.file && it.file.fsName === file.fsName) { item = it; break; }
        }
        if (!item) item = app.project.importFile(new ImportOptions(file));
        var layer = c.layers.add(item);
        layer.startTime = c.time;
        if (layer.hasAudio && (p.level || p.fadeIn || p.fadeOut)) {
          var levels = layer.property("ADBE Audio Group").property("ADBE Audio Levels");
          if (p.level) levels.setValue([p.level, p.level]);
          if (p.fadeIn || p.fadeOut) levels.expression = fadeExpression(p.fadeIn, p.fadeOut);
        }
        return "Added.";
      });
    }
    var seq = app.project.activeSequence;
    if (!seq) throw new Error("Open a sequence first.");
    var pi = premiereItem(file);
    var now = seq.getPlayerPosition().seconds, len = p.duration > 0 ? p.duration : 10, t, j, free;
    for (t = 0; t < seq.audioTracks.numTracks; t++) {
      var tr = seq.audioTracks[t];
      free = !(tr.isLocked && tr.isLocked());
      for (j = 0; free && j < tr.clips.numItems; j++) {
        var cl = tr.clips[j];
        if (cl.start.seconds < now + len && cl.end.seconds > now) free = false;
      }
      if (free) {
        tr.overwriteClip(pi, now);
        var done = true;
        if (p.level || p.fadeIn || p.fadeOut) { try { done = premiereLevel(tr, now, p); } catch (e2) { done = false; } }
        return "A" + (t + 1) + " - added." + (done ? "" : " Volume and fade could not be set.");
      }
    }
    throw new Error("No free audio track. Add a new track.");
  };

  // ---------- Stock video ----------
  function premiereItem(file) {
    function find(bin) {
      var i, it, r;
      for (i = 0; i < bin.children.numItems; i++) {
        it = bin.children[i];
        if (it.type === 2) { r = find(it); if (r) return r; }
        else { try { if (new File(it.getMediaPath()).fsName === file.fsName) return it; } catch (e) {} }
      }
      return null;
    }
    var pi = find(app.project.rootItem);
    if (!pi) { app.project.importFiles([file.fsName], true, app.project.rootItem, false); pi = find(app.project.rootItem); }
    if (!pi) throw new Error("Import failed.");
    return pi;
  }
  function freeTrack(tr, from, to) {
    var j;
    if (tr.isLocked && tr.isLocked()) return false;
    for (j = 0; j < tr.clips.numItems; j++) if (tr.clips[j].start.seconds < to - 0.001 && tr.clips[j].end.seconds > from + 0.001) return false;
    return true;
  }
  F.insertVideo = function (p) {
    var file = new File(esc(p.path)), i;
    if (!file.exists) throw new Error("File not found.");
    if (typeof CompItem !== "undefined") {
      var c = comp();
      return undo("video", function () {
        var item = null, it;
        for (i = 1; i <= app.project.numItems; i++) {
          it = app.project.item(i);
          if (it instanceof FootageItem && it.file && it.file.fsName === file.fsName) { item = it; break; }
        }
        if (!item) item = app.project.importFile(new ImportOptions(file));
        var l = c.layers.add(item);
        l.startTime = c.time;
        if (item.width && item.height) {
          var s = Math.max(c.width / (item.width * item.pixelAspect), c.height / item.height) * c.pixelAspect * 100;
          l.property("ADBE Transform Group").property("ADBE Scale").setValue([s, s, 100]);
        }
        return "Added to the composition.";
      });
    }
    var seq = app.project.activeSequence;
    if (!seq) throw new Error("Open a sequence first.");
    var pi = premiereItem(file), at = seq.getPlayerPosition(), now = at.seconds, len = p.duration;
    if (!(len > 0)) { try { len = pi.getOutPoint().seconds - pi.getInPoint().seconds; } catch (e) {} }
    if (!(len > 0)) len = 10;
    // above everything that is there, so the video is seen and nothing is overwritten
    var v = -1, a = -1;
    for (i = seq.videoTracks.numTracks - 1; i >= 0 && freeTrack(seq.videoTracks[i], now, now + len); i--) v = i;
    if (v < 0) throw new Error("No free video track on top. Add a video track and try again.");
    for (i = 0; i < seq.audioTracks.numTracks && a < 0; i++) if (freeTrack(seq.audioTracks[i], now, now + len)) a = i;
    if (a < 0 && p.audio) throw new Error("This video has sound and no audio track is free here. Add an audio track and try again.");
    try { pi.setScaleToFrameSize(); } catch (e2) {}
    seq.overwriteClip(pi, at, v, Math.max(0, a));
    return "V" + (v + 1) + " - added.";
  };

  // ---------- Saved compositions (AE) ----------
  function itemById(id) {
    var i;
    for (i = 1; i <= app.project.numItems; i++) if (app.project.item(i).id === id) return app.project.item(i);
    return null;
  }
  // Checks everything that can be checked before the project is touched, and starts the thumbnail.
  // The PNG is written after this script returns, so the panel waits for it before calling saveComp.
  F.prepareComp = function (p) {
    var c = comp();
    if (!app.project.file) throw new Error("Save your project first (Ctrl+S).");
    // app.open() and replace() cannot take a path with %, so the project could not be reopened afterwards
    if (app.project.file.fsName.indexOf("%") >= 0) throw new Error("The project path contains %. Rename the file or folder without % first.");
    var probe = new File(esc(p.dir + "/.write-test"));
    if (!probe.open("w")) throw new Error("After Effects cannot write files. Turn on Preferences > Scripting & Expressions > Allow Scripts to Write Files and Access Network.");
    probe.close(); probe.remove();
    if (new File(esc(p.dir + "/" + p.base + ".aep")).exists) throw new Error("This name is taken. Choose another one.");
    try { c.saveFrameToPng(c.time, new File(esc(p.dir + "/" + p.base + ".png"))); } catch (e) {}
    return "Ready.";
  };
  // Names given to the library never contain % for the same reason
  // Replacing layered or linked formats would flatten them, so these stay linked to the original file
  var KEEP_LINKED = /\.(psd|psb|ai|eps|pdf|svg|aep|aepx|c4d|prproj|glb|gltf|obj|fbx)$/i;
  var SEQUENCE = /\.(png|jpe?g|tiff?|exr|dpx|cin|tga|bmp|iff|sgi)$/i;
  var INTERPRET = ["alphaMode", "invertAlpha", "premulColor", "fieldSeparationType", "highQualityFieldSeparation", "conformFrameRate", "loop"];
  function relink(it, copy) {
    var old = {}, i, k;
    for (i = 0; i < INTERPRET.length; i++) { k = INTERPRET[i]; try { old[k] = it.mainSource[k]; } catch (e) {} }
    it.replace(copy);
    for (i = 0; i < INTERPRET.length; i++) {
      k = INTERPRET[i];
      try { if (old[k] !== undefined && String(it.mainSource[k]) !== String(old[k])) it.mainSource[k] = old[k]; } catch (e2) {}
    }
  }
  F.saveComp = function (p) {
    var c = comp(), orig = app.project.file;
    if (!orig) throw new Error("Save your project first (Ctrl+S).");
    var root = esc(p.dir + "/" + p.base), target = new File(root + ".aep");
    if (target.exists) throw new Error("This name is taken. Choose another one.");
    var id = c.id, missed = 0, done = false, copies = {};
    app.project.save();
    if (!orig.copy(target)) throw new Error("Could not copy the project.");
    app.beginSuppressDialogs();
    try {
      if (!app.open(target)) throw new Error("Could not open the library copy.");
      var found = itemById(id), i;
      if (!found) throw new Error("Composition not found.");
      // the comp keeps its own name: renaming it would break expressions that refer to it
      found.comment = "qichu_edit";
      app.project.reduceProject([found]);
      var media = new Folder(root + "_media");
      for (i = 1; i <= app.project.numItems; i++) {
        var it = app.project.item(i);
        if (!(it instanceof FootageItem) || !it.file) continue;
        var name = it.file.displayName;
        if (it.footageMissing || KEEP_LINKED.test(name) || (!it.mainSource.isStill && SEQUENCE.test(name))) { missed++; continue; }
        try {
          var key = "f:" + it.file.fsName;
          if (!copies.hasOwnProperty(key)) {
            if (!media.exists) media.create();
            var copy = new File(root + "_media/" + it.id + "_" + name.replace(/%/g, "_"));
            copies[key] = it.file.copy(copy) ? copy : null;
          }
          if (copies[key]) relink(it, copies[key]); else missed++;
        } catch (e) { missed++; }
      }
      app.project.save();
      done = true;
    } finally {
      // never leave the user in the library copy, and never let AE ask about saving it
      try { if (app.project.file && app.project.file.fsName !== orig.fsName) app.project.close(CloseOptions.DO_NOT_SAVE_CHANGES); } catch (e3) {}
      app.open(orig);
      app.endSuppressDialogs(false);
      if (!done) target.remove();
    }
    var back = itemById(id);
    if (back) back.openInViewer();
    return missed ? "Saved. " + missed + " file(s) stay linked to the originals (missing, layered or sequence files)." : "Saved.";
  };

  F.insertComp = function (p) {
    var file = new File(esc(p.path));
    if (!file.exists) throw new Error("File not found.");
    var active = app.project.activeItem;
    return undo("add comp", function () {
      var folder;
      app.beginSuppressDialogs();
      try { folder = app.project.importFile(new ImportOptions(file)); }
      finally { app.endSuppressDialogs(false); }
      var tagged = null, named = null;
      function walk(f) {
        var i, it;
        for (i = 1; i <= f.numItems; i++) {
          it = f.item(i);
          if (it instanceof CompItem) {
            if (it.comment === "qichu_edit" || it.comment === "AvazHub") tagged = it;
            else if (it.name === p.name) named = it;
          } else if (it instanceof FolderItem) walk(it);
        }
      }
      if (folder instanceof FolderItem) walk(folder);
      var found = tagged || named;
      if (found && active && active instanceof CompItem) {
        var l = active.layers.add(found);
        l.startTime = active.time;
        return "Added to the composition.";
      }
      return "Imported into the project.";
    });
  };

  // ---------- Effects ----------
  F.listFx = function () {
    var out = [], i;
    if (typeof CompItem !== "undefined") {
      for (i = 0; i < app.effects.length; i++) {
        var e = app.effects[i];
        if (e.category) out.push({ n: e.displayName, m: e.matchName, c: e.category });
      }
    } else {
      app.enableQE();
      var list = qe.project.getVideoEffectList();
      for (i = 0; i < list.length; i++) out.push({ n: list[i], m: list[i], c: "Video" });
    }
    return out;
  };
  F.applyFx = function (p) {
    var n = 0, i, t, j;
    if (typeof CompItem !== "undefined") {
      var ls = selLayers(comp());
      return undo("effect", function () {
        for (i = 0; i < ls.length; i++) {
          var par = ls[i].property("ADBE Effect Parade");
          if (par && par.canAddProperty(p.match)) { par.addProperty(p.match); n++; }
        }
        if (!n) throw new Error("This effect cannot be added to the layer.");
        return n + " layer(s) updated.";
      });
    }
    app.enableQE();
    var seq = app.project.activeSequence, qs = qe.project.getActiveSequence();
    if (!seq || !qs) throw new Error("Open a sequence first.");
    var fx = qe.project.getVideoEffectByName(p.match);
    for (t = 0; t < seq.videoTracks.numTracks; t++) {
      var clips = seq.videoTracks[t].clips, qt = qs.getVideoTrackAt(t);
      for (i = 0; i < clips.numItems; i++) {
        if (!clips[i].isSelected()) continue;
        for (j = 0; j < qt.numItems; j++) {
          var qi = qt.getItemAt(j);
          if (qi && qi.type !== "Empty" && Math.abs(qi.start.secs - clips[i].start.seconds) < 0.01) {
            qi.addVideoEffect(fx); n++; break;
          }
        }
      }
    }
    if (!n) throw new Error("Select a clip in the timeline.");
    return n + " clip(s) updated.";
  };

  // ---------- Text presets ----------
  var TEXT_PROPS = {
    opacity: "ADBE Text Opacity", position: "ADBE Text Position 3D", scale: "ADBE Text Scale 3D",
    blur: "ADBE Text Blur", tracking: "ADBE Text Tracking Amount", rotation: "ADBE Text Rotation", skew: "ADBE Text Skew"
  };
  F.textPreset = function (p) {
    var c = comp(), ls = selLayers(c), n = 0;
    return undo("text", function () {
      var i, k;
      for (i = 0; i < ls.length; i++) {
        var text = ls[i].property("ADBE Text Properties");
        if (!text) continue;
        var animators = text.property("ADBE Text Animators");
        var a = animators.addProperty("ADBE Text Animator");
        var idx = a.propertyIndex;
        a.name = "QE " + p.name;
        for (k in p.props) {
          if (!p.props.hasOwnProperty(k)) continue;
          animators.property(idx).property("ADBE Text Animator Properties").addProperty(TEXT_PROPS[k]).setValue(p.props[k]);
        }
        animators.property(idx).property("ADBE Text Selectors").addProperty("ADBE Text Selector");
        var sel = animators.property(idx).property("ADBE Text Selectors").property(1);
        sel.property("ADBE Text Range Advanced").property("ADBE Text Range Type2").setValue(p.based);
        if (p.hard) sel.property("ADBE Text Range Advanced").property("ADBE Text Selector Smoothness").setValue(0);
        if (p.random) sel.property("ADBE Text Range Advanced").property("ADBE Text Randomize Order").setValue(1);
        var start = sel.property(p.reverse ? "ADBE Text Percent End" : "ADBE Text Percent Start");
        var t0 = Math.max(c.time, ls[i].inPoint);
        start.setValueAtTime(t0, p.reverse ? 100 : 0);
        start.setValueAtTime(t0 + p.duration, p.reverse ? 0 : 100);
        n++;
      }
      if (!n) throw new Error("Select a text layer.");
      return "Animation added.";
    });
  };

  // ---------- Your own text animations ----------
  // A saved animation is plain data: animators, effects, moving transform values, timing and expressions.
  // The font, size and words of the layer it is put on stay as they are.
  var OUTSIDE = /\bthisComp\s*\.\s*layer\s*\(|\bcomp\s*\(|\bfootage\s*\(|\bthisProject\b|\bparent\b/;
  var TRANSFORM = ["ADBE Anchor Point", "ADBE Position", "ADBE Position_0", "ADBE Position_1", "ADBE Position_2", "ADBE Scale",
    "ADBE Rotate X", "ADBE Rotate Y", "ADBE Rotate Z", "ADBE Orientation", "ADBE Opacity"];
  function isText(l) { return l instanceof TextLayer; }
  function list(v) {
    if (!(v instanceof Array)) return v;
    var a = [], i; for (i = 0; i < v.length; i++) a.push(v[i]); return a;
  }
  function easeOut(e) { var a = [], i; for (i = 0; i < e.length; i++) a.push([e[i].speed, e[i].influence]); return a; }
  function readProp(pr, st) {
    var T = PropertyValueType, t = pr.propertyValueType, K = KeyframeInterpolationType, i, k, r = { m: pr.matchName };
    if (t === T.NO_VALUE) return null;
    var x = pr.canSetExpression && pr.expressionEnabled ? pr.expression : "";
    if (!pr.numKeys && !x && !pr.isModified) return null;
    if (x) { r.x = x; if (OUTSIDE.test(x)) st.linked++; }
    if (!numeric(pr)) { if (!x || pr.numKeys) st.skipped++; return x ? r : null; }
    function kind(v) { return v === K.HOLD ? "H" : (v === K.BEZIER ? "B" : "L"); }
    if (pr.numKeys) {
      r.keys = [];
      for (i = 1; i <= pr.numKeys; i++) {
        k = { t: pr.keyTime(i), v: list(pr.keyValue(i)), a: kind(pr.keyInInterpolationType(i)), b: kind(pr.keyOutInterpolationType(i)) };
        if (k.a === "B" || k.b === "B") { k.ei = easeOut(pr.keyInTemporalEase(i)); k.eo = easeOut(pr.keyOutTemporalEase(i)); }
        if (t === T.TwoD_SPATIAL || t === T.ThreeD_SPATIAL) { k.si = list(pr.keyInSpatialTangent(i)); k.so = list(pr.keyOutSpatialTangent(i)); }
        if (k.t < st.first) st.first = k.t;
        if (k.t > st.last) st.last = k.t;
        r.keys.push(k);
      }
      st.moves++;
    } else { r.v = list(pr.value); if (x) st.moves++; }
    return r;
  }
  function readGroup(g, st) {
    var a = [], i, p, r, kids, indexed = g.propertyType === PropertyType.INDEXED_GROUP;
    for (i = 1; i <= g.numProperties; i++) {
      p = g.property(i);
      if (p.propertyType === PropertyType.PROPERTY) { r = readProp(p, st); if (r) a.push(r); continue; }
      kids = readGroup(p, st);
      if (!indexed && !kids.length) continue;
      r = { m: p.matchName, k: kids };
      if (indexed) { r.n = p.name; if (!p.enabled) r.off = true; }
      if (/^Pseudo\//.test(p.matchName)) st.linked++; // a template's own control panel: exists only inside that project
      a.push(r);
    }
    return a;
  }
  // where the moving value comes to rest: two equal neighbouring keys, or the last key
  function restOf(keys) {
    var i;
    for (i = 0; i + 1 < keys.length; i++) if (String(keys[i].v) === String(keys[i + 1].v)) return keys[i].v;
    return keys[keys.length - 1].v;
  }
  function readLayer(l) {
    var st = { first: 1e9, last: -1e9, moves: 0, linked: 0, skipped: 0 }, d = { v: 1, transform: [] }, i, r, p;
    var text = l.property("ADBE Text Properties"), tr = l.property("ADBE Transform Group");
    d.animators = readGroup(text.property("ADBE Text Animators"), st);
    d.options = readGroup(text.property("ADBE Text More Options"), st);
    d.effects = readGroup(l.property("ADBE Effect Parade"), st);
    p = text.property("ADBE Text Document");
    if (p.numKeys > 1) st.skipped++;
    if (p.expressionEnabled && p.expression) { d.source = p.expression; st.moves++; if (OUTSIDE.test(d.source)) st.linked++; }
    d.split = !!tr.property("ADBE Position").dimensionsSeparated;
    for (i = 0; i < TRANSFORM.length; i++) {
      if (TRANSFORM[i] === "ADBE Position" ? d.split : /Position_/.test(TRANSFORM[i]) && !d.split) continue;
      p = tr.property(TRANSFORM[i]);
      if (!p || !(p.numKeys || (p.expressionEnabled && p.expression))) continue; // where the layer simply stands is not animation
      r = readProp(p, st);
      if (!r) continue;
      delete r.v;
      if (r.keys && /Position|Anchor|Scale/.test(r.m)) r.rest = restOf(r.keys);
      d.transform.push(r);
    }
    if (!st.moves) return null;
    if (l.threeDLayer) d.threeD = true;
    try { if (l.threeDPerChar) d.perChar = true; } catch (e) {}
    if (l.motionBlur) d.blur = true;
    d.first = st.first > 1e8 ? 0 : st.first;
    d.length = st.last > st.first ? st.last - st.first : 0;
    d.linked = st.linked; d.skipped = st.skipped; d.layer = l.name;
    return d;
  }
  F.readText = function () {
    var c = comp(), a = [], out = [], i, d, picked = false;
    for (i = 0; i < c.selectedLayers.length; i++) if (isText(c.selectedLayers[i])) { a.push(c.selectedLayers[i]); picked = true; }
    if (!picked) for (i = 1; i <= c.numLayers; i++) if (isText(c.layer(i))) a.push(c.layer(i));
    if (!a.length) throw new Error("No text layer here. Open the comp that holds the text, or use Save comp.");
    for (i = 0; i < a.length && out.length < 30; i++) { d = readLayer(a[i]); if (d) out.push(d); }
    if (!out.length) throw new Error(picked ? "The selected text layer has no animation." : "The text layers in this comp have no animation of their own. Use Save comp.");
    return out;
  };

  function at(layer, path) { var p = layer, i; for (i = 0; i < path.length; i++) p = p.property(path[i]); return p; }
  // Adding a property makes older references invalid, so everything is found again by its path
  function build(layer, path, recs, st) {
    var i, r, g, p, step;
    for (i = 0; i < recs.length; i++) {
      r = recs[i]; g = at(layer, path); step = r.m;
      if (!r.k) {
        if (g.matchName === "ADBE Text Animator Properties") { try { g.addProperty(r.m); } catch (e) {} }
        st.todo.push({ path: path.concat([step]), r: r });
        continue;
      }
      if (g.propertyType === PropertyType.INDEXED_GROUP) {
        if (!g.canAddProperty(r.m)) { st.lost++; continue; }
        p = g.addProperty(r.m); step = p.propertyIndex;
        try { if (r.n && p.name !== r.n) p.name = r.n; } catch (e2) {}
        if (r.off) st.off.push(path.concat([step]));
      }
      build(layer, path.concat([step]), r.k, st);
    }
  }
  function easeIn(a, f) {
    var out = [], i;
    for (i = 0; i < a.length; i++) out.push(new KeyframeEase(a[i][0] * (f instanceof Array ? (f[i] === undefined ? 1 : f[i]) : f), Math.min(100, Math.max(0.1, a[i][1]))));
    return out;
  }
  function writeProp(p, r, shift) {
    var K = KeyframeInterpolationType, T = { L: K.LINEAR, B: K.BEZIER, H: K.HOLD }, i, j, k, v, f = 1, base = null;
    if (!r.keys) { if (r.v !== undefined) p.setValue(r.v); return; }
    if (r.rest !== undefined) base = list(p.value);
    function moved(v) {
      if (base === null) return v;
      var one = !(v instanceof Array), a = one ? [v] : v, b = one ? [base] : base, z = one ? [r.rest] : r.rest, o = [];
      for (j = 0; j < a.length; j++) {
        if (b[j] === undefined) o.push(a[j]);
        else if (/Scale/.test(r.m)) o.push(z[j] ? a[j] * b[j] / z[j] : a[j]);
        else o.push(a[j] - z[j] + b[j]);
      }
      return one ? o[0] : o;
    }
    if (base && /Scale/.test(r.m)) { f = []; for (j = 0; j < base.length; j++) f.push(r.rest[j] ? Math.abs(base[j] / r.rest[j]) : 1); }
    while (p.numKeys) p.removeKey(1);
    for (i = 0; i < r.keys.length; i++) p.setValueAtTime(r.keys[i].t + shift, moved(r.keys[i].v));
    for (i = 0; i < r.keys.length; i++) {
      k = r.keys[i];
      if (k.si) { try { p.setSpatialTangentsAtKey(i + 1, k.si, k.so); } catch (e) {} }
      if (k.ei) { try { p.setTemporalEaseAtKey(i + 1, easeIn(k.ei, f), easeIn(k.eo, f)); } catch (e2) {} }
      p.setInterpolationTypeAtKey(i + 1, T[k.a], T[k.b]);
    }
  }
  function writeLayer(c, l, d) {
    var st = { lost: 0, todo: [], off: [] }, shift = Math.max(c.time, l.inPoint) - d.first, T = "ADBE Transform Group", i, pass, left, p;
    if (d.threeD) l.threeDLayer = true;
    if (d.perChar) { try { l.threeDPerChar = true; } catch (e) {} }
    if (d.blur) { l.motionBlur = true; c.motionBlur = true; }
    if (d.split) at(l, [T, "ADBE Position"]).dimensionsSeparated = true;
    build(l, ["ADBE Effect Parade"], d.effects, st);
    build(l, ["ADBE Text Properties", "ADBE Text More Options"], d.options, st);
    build(l, ["ADBE Text Properties", "ADBE Text Animators"], d.animators, st);
    build(l, [T], d.transform, st);
    var all = st.todo;
    // some values can be set only after another one (a selector in Index units), so failures get a second try
    for (pass = 0; pass < 2; pass++) {
      left = [];
      for (i = 0; i < st.todo.length; i++) { try { writeProp(at(l, st.todo[i].path), st.todo[i].r, shift); } catch (e3) { left.push(st.todo[i]); } }
      st.todo = left;
    }
    st.lost += left.length;
    function express(p, x) { try { p.expression = x; if (p.expressionError) st.lost++; } catch (e4) { st.lost++; } }
    for (i = 0; i < all.length; i++) if (all[i].r.x) { p = null; try { p = at(l, all[i].path); } catch (e5) {} if (p) express(p, all[i].r.x); else st.lost++; }
    if (d.source) express(at(l, ["ADBE Text Properties", "ADBE Text Document"]), d.source);
    for (i = 0; i < st.off.length; i++) { try { at(l, st.off[i]).enabled = false; } catch (e6) {} }
    return st.lost;
  }
  function textLayers(c) {
    var ls = selLayers(c), a = [], i;
    for (i = 0; i < ls.length; i++) if (isText(ls[i])) a.push(ls[i]);
    if (!a.length) throw new Error("Select a text layer.");
    return a;
  }
  F.applyText = function (d) {
    var c = comp(), ls = textLayers(c);
    return undo("text animation", function () {
      var i, lost = 0;
      for (i = 0; i < ls.length; i++) lost += writeLayer(c, ls[i], d);
      return "Animation added." + (lost ? " " + lost + " part(s) could not be restored." : "");
    });
  };
  F.applyPreset = function (p) {
    var c = comp(), ls = textLayers(c), file = new File(esc(p.path));
    if (!file.exists) throw new Error("File not found.");
    return undo("preset", function () {
      var i, j, doc, words;
      for (i = 0; i < ls.length; i++) {
        // After Effects puts a preset on everything that is selected
        for (j = 1; j <= c.numLayers; j++) if (c.layer(j).selected) c.layer(j).selected = false;
        ls[i].selected = true;
        doc = ls[i].property("ADBE Text Properties").property("ADBE Text Document");
        words = doc.numKeys ? null : doc.value.text;
        ls[i].applyPreset(file);
        // some presets bring their own words
        doc = ls[i].property("ADBE Text Properties").property("ADBE Text Document");
        if (words !== null && !doc.numKeys && doc.value.text !== words) { var v = doc.value; v.text = words; doc.setValue(v); }
      }
      for (i = 0; i < ls.length; i++) ls[i].selected = true;
      return "Preset added.";
    });
  };

  // ---------- Downloaded template projects ----------
  var target = 0; // the comp that was open before the template came in: importing moves the focus to the project panel
  F.openPack = function (p) {
    var file = new File(esc(p.path)), tag = "qichu_edit pack: " + file.fsName, folder = null, i, active = app.project.activeItem;
    if (!file.exists) throw new Error("File not found.");
    if (active && active instanceof CompItem) target = active.id;
    for (i = 1; i <= app.project.numItems; i++) if (app.project.item(i) instanceof FolderItem && app.project.item(i).comment === tag) folder = app.project.item(i);
    if (!folder) undo("open template", function () {
      step = "import";
      app.beginSuppressDialogs();
      try { folder = app.project.importFile(new ImportOptions(file)); } finally { app.endSuppressDialogs(false); }
      if (folder instanceof FolderItem) folder.comment = tag;
    });
    step = "read comps";
    var comps = [], seen = {}, out = [], main = [];
    function walk(f) {
      var i, it;
      for (i = 1; i <= f.numItems; i++) { it = f.item(i); if (it instanceof CompItem) comps.push(it); else if (it instanceof FolderItem) walk(it); }
    }
    function hasText(c) {
      var key = "c" + c.id, i, l;
      if (seen.hasOwnProperty(key)) return seen[key];
      seen[key] = false;
      for (i = 1; i <= c.numLayers && !seen[key]; i++) {
        l = c.layer(i);
        if (isText(l) || (l.source && l.source instanceof CompItem && hasText(l.source))) seen[key] = true;
      }
      return seen[key];
    }
    if (folder instanceof FolderItem) walk(folder);
    for (i = 0; i < comps.length; i++) {
      if (!hasText(comps[i])) continue;
      var r = { id: comps[i].id, name: comps[i].name, dur: comps[i].duration };
      out.push(r);
      if (!comps[i].usedIn.length) main.push(r);
    }
    step = "open comp";
    var back = target ? itemById(target) : null;
    if (back) back.openInViewer();
    if (!out.length) throw new Error("No comps with text in this project.");
    // a pack often has one demo comp that holds all the titles: then the titles inside it are what is wanted
    return { main: main, all: out };
  };
  F.usePack = function (p) {
    var it = itemById(p.id), c = app.project.activeItem;
    if (!it || !(it instanceof CompItem)) throw new Error("This comp is no longer in the project. Open the pack again.");
    if (p.open) { it.openInViewer(); return "Opened. Select its text layer and press Save layer, or press Save comp."; }
    if (!(c && c instanceof CompItem) || c.id === it.id) c = target ? itemById(target) : null;
    if (!c || c.id === it.id) throw new Error("Open your composition first.");
    return undo("add title", function () {
      var l = c.layers.add(it);
      l.startTime = c.time;
      c.openInViewer();
      return "Added. Double-click the new layer to change the words.";
    });
  };

  // ---------- Glass ----------
  function roundRect(cx, cy, w, h, r) {
    var k = 0.5523 * r, l = cx - w / 2, t = cy - h / 2, rt = cx + w / 2, b = cy + h / 2;
    var s = new Shape();
    s.vertices = [[l + r, t], [rt - r, t], [rt, t + r], [rt, b - r], [rt - r, b], [l + r, b], [l, b - r], [l, t + r]];
    s.inTangents = [[-k, 0], [0, 0], [0, -k], [0, 0], [k, 0], [0, 0], [0, k], [0, 0]];
    s.outTangents = [[0, 0], [k, 0], [0, 0], [0, k], [0, 0], [-k, 0], [0, 0], [0, -k]];
    s.closed = true;
    return s;
  }
  F.glass = function (p) {
    var c = comp();
    return undo("glass", function () {
     var adj, s;
     try {
      var w = p.w, h = p.h, r = Math.min(w, h) / 2 * p.round / 100;
      var cx = c.width / 2, cy = c.height / 2;

      adj = c.layers.addSolid([1, 1, 1], "QE Glass Blur", c.width, c.height, c.pixelAspect, c.duration);
      adj.adjustmentLayer = true;
      adj.property("ADBE Mask Parade").addProperty("ADBE Mask Atom")
        .property("ADBE Mask Shape").setValue(roundRect(cx, cy, w, h, r));
      var blur = adj.property("ADBE Effect Parade").addProperty("ADBE Gaussian Blur 2");
      blur.property(1).setValue(p.blur);
      blur.property(3).setValue(1);

      s = c.layers.addShape();
      var g = s.property("ADBE Root Vectors Group").addProperty("ADBE Vector Group");
      var v = g.property("ADBE Vectors Group");
      v.addProperty("ADBE Vector Shape - Rect");
      v.addProperty("ADBE Vector Graphic - Stroke");
      v.addProperty("ADBE Vector Graphic - Fill");
      v = s.property("ADBE Root Vectors Group").property(1).property("ADBE Vectors Group");
      v.property(1).property("ADBE Vector Rect Size").setValue([w, h]);
      v.property(1).property("ADBE Vector Rect Roundness").setValue(r);
      v.property(2).property("ADBE Vector Stroke Color").setValue(p.stroke);
      v.property(2).property("ADBE Vector Stroke Width").setValue(2);
      v.property(2).property("ADBE Vector Stroke Opacity").setValue(55);
      v.property(3).property("ADBE Vector Fill Color").setValue(p.tint);
      v.property(3).property("ADBE Vector Fill Opacity").setValue(p.tintOpacity);
      s.property("ADBE Transform Group").property("ADBE Position").setValue([cx, cy]);

      // the blur mask follows the surface layer: position, scale, rotation and parenting
      s.name = "QE Glass Surface " + c.numLayers + "-" + Math.floor(Math.random() * 10000);
      adj.property("ADBE Mask Parade").property(1).property("ADBE Mask Shape").expression =
        'var s = thisComp.layer("' + s.name + '"), cx = ' + cx + ', cy = ' + cy + ';\n' +
        'var P = points(), I = inTangents(), O = outTangents(), a = [], b = [], d = [];\n' +
        'for (var i = 0; i < P.length; i++) {\n' +
        '  var x = P[i][0] - cx, y = P[i][1] - cy;\n' +
        '  var p = s.toComp([x, y]), q = s.toComp([x + I[i][0], y + I[i][1]]), r = s.toComp([x + O[i][0], y + O[i][1]]);\n' +
        '  a.push([p[0], p[1]]); b.push([q[0] - p[0], q[1] - p[1]]); d.push([r[0] - p[0], r[1] - p[1]]);\n' +
        '}\n' +
        'createPath(a, b, d, isClosed());';
      return "Glass added.";
     } catch (e) {
      if (s) s.remove();
      if (adj) adj.remove();
      throw e;
     }
    });
  };

  // ---------- Backgrounds ----------
  F.background = function (p) {
    var c = comp();
    return undo("background", function () {
      var l = c.layers.addSolid([0, 0, 0], "QE BG " + p.name, c.width, c.height, c.pixelAspect, c.duration);
      l.moveToEnd();
      var fx = l.property("ADBE Effect Parade").addProperty("ADBE 4ColorGradient");
      var colors = [], points = [];
      (function walk(g) {
        var i, pr;
        for (i = 1; i <= g.numProperties; i++) {
          pr = g.property(i);
          if (pr.propertyType !== PropertyType.PROPERTY) walk(pr);
          else if (pr.propertyValueType === PropertyValueType.COLOR) colors.push(pr);
          else if (pr.propertyValueType === PropertyValueType.TwoD_SPATIAL) points.push(pr);
        }
      })(fx);
      var at = [[0.2, 0.2], [0.8, 0.25], [0.25, 0.8], [0.8, 0.75]], i;
      for (i = 0; i < 4 && i < colors.length; i++) colors[i].setValue(p.colors[i]);
      for (i = 0; i < 4 && i < points.length; i++) {
        points[i].setValue([c.width * at[i][0], c.height * at[i][1]]);
        if (p.animate) points[i].expression = "seedRandom(" + (i + 7) + ", true);\nwiggle(" + p.speed + ", " + Math.round(c.width * 0.18) + ")";
      }
      if (p.grain > 0) {
        var noise = l.property("ADBE Effect Parade").addProperty("ADBE Noise");
        noise.property(1).setValue(p.grain);
      }
      return "Background added.";
    });
  };

  // ---------- Bounce ----------
  function eachSelectedProp(fn) {
    var c = comp(), ls = selLayers(c), i, j;
    for (i = 0; i < ls.length; i++) {
      var props = ls[i].selectedProperties;
      for (j = 0; j < props.length; j++) if (props[j].propertyType === PropertyType.PROPERTY) fn(props[j]);
    }
  }
  // AvazHub was the name of this panel before 2.3
  var OUR_BOUNCE = /^\/\/ (qichu_edit|AvazHub) bounce/;
  var WAVES = {
    spring: "Math.sin(freq * t * 2 * Math.PI) / Math.exp(decay * t)",
    drop: "-Math.abs(Math.sin(freq * t * Math.PI)) / Math.exp(decay * t)",
    once: "freq * 2 * Math.PI * t / Math.exp(decay * t)",
    shake: "(0.6 * Math.sin(freq * t * 2 * Math.PI) + 0.4 * Math.sin(freq * t * 5.4 * Math.PI)) / Math.exp(decay * t)"
  };
  F.bounce = function (p) {
    var n = 0, kept = 0;
    return undo("bounce", function () {
      eachSelectedProp(function (pr) {
        if (!pr.canSetExpression || pr.numKeys < 2 || !numeric(pr)) return;
        if (pr.expression && !OUR_BOUNCE.test(pr.expression)) { kept++; return; }
        pr.expression =
          "// qichu_edit bounce\n" +
          "var amp = " + p.amp + ", freq = " + p.freq + ", decay = " + p.decay + ";\n" +
          "var n = 0;\n" +
          "if (numKeys > 0) { n = nearestKey(time).index; if (key(n).time > time) n--; }\n" +
          "if (n > 1) {\n" +
          "  var t = time - key(n).time;\n" +
          "  var v = velocityAtTime(key(n).time - thisComp.frameDuration / 10);\n" +
          "  var w = " + (WAVES.hasOwnProperty(p.kind) ? WAVES[p.kind] : WAVES.spring) + ";\n" +
          "  value + v * amp * w;\n" +
          "} else value;";
        n++;
      });
      if (!n && kept) throw new Error("This property already has its own expression. Remove it first.");
      if (!n) throw new Error("Select a property with at least 2 keyframes.");
      return n + " property(ies) updated." + (kept ? " " + kept + " skipped (own expression)." : "");
    });
  };
  F.removeBounce = function () {
    var n = 0;
    return undo("remove bounce", function () {
      eachSelectedProp(function (pr) {
        if (pr.canSetExpression && OUR_BOUNCE.test(pr.expression)) { pr.expression = ""; n++; }
      });
      return n + " removed.";
    });
  };

  // ---------- Flow ----------
  function clampInf(x) { return Math.min(100, Math.max(0.1, x * 100)); }
  // real length of the motion path between two spatial keys (it is longer than the chord when curved)
  function arc(pr, a, b, va, vb) {
    var o = pr.keyOutSpatialTangent(a), n = pr.keyInSpatialTangent(b), len = 0, prev = va, i, m;
    for (i = 1; i <= 100; i++) {
      var t = i / 100, u = 1 - t, pt = [], sq = 0;
      for (m = 0; m < va.length; m++) {
        pt.push(u * u * u * va[m] + 3 * u * u * t * (va[m] + o[m]) + 3 * u * t * t * (vb[m] + n[m]) + t * t * t * vb[m]);
        sq += (pt[m] - prev[m]) * (pt[m] - prev[m]);
      }
      len += Math.sqrt(sq); prev = pt;
    }
    return len;
  }
  F.flow = function (p) {
    // a handle exactly on the edge has infinite speed; 1% is visually the same and keeps the shape
    var x1 = Math.max(0.01, p.c[0]), y1 = p.c[1], x2 = Math.min(0.99, p.c[2]), y2 = p.c[3], n = 0, clamped = false;
    return undo("flow", function () {
      eachSelectedProp(function (pr) {
        var isPath = pr.propertyValueType === PropertyValueType.SHAPE;
        if (!numeric(pr) && !isPath) return;
        var keys = pr.selectedKeys, i, d, m;
        if (!keys || keys.length < 2) return;
        var spatial = pr.propertyValueType === PropertyValueType.TwoD_SPATIAL || pr.propertyValueType === PropertyValueType.ThreeD_SPATIAL;
        var color = pr.propertyValueType === PropertyValueType.COLOR;
        // reading keys one by one after each change keeps earlier segments intact
        for (i = 0; i < keys.length - 1; i++) {
          var a = keys[i], b = keys[i + 1];
          if (b !== a + 1) continue;
          var dt = pr.keyTime(b) - pr.keyTime(a);
          var va = pr.keyValue(a), vb = pr.keyValue(b);
          var dims = pr.keyOutTemporalEase(a).length, newOut = [], newIn = [];
          for (d = 0; d < dims; d++) {
            var delta = 0;
            if (spatial) delta = arc(pr, a, b, va, vb);
            else if (color) {
              for (m = 0; m < 3; m++) delta += Math.pow((vb[m] - va[m]) * 255, 2);
              delta = Math.sqrt(delta);
            } else if (isPath) delta = 1;
            else delta = va instanceof Array ? vb[d] - va[d] : vb - va;
            var s1 = delta / dt * y1 / x1, s2 = delta / dt * (1 - y2) / (1 - x2);
            if (spatial || color || isPath) {
              // these only have a speed, which cannot be negative
              if (s1 < 0 || s2 < 0) clamped = true;
              s1 = Math.max(0, s1); s2 = Math.max(0, s2);
            }
            newOut.push(new KeyframeEase(s1, clampInf(x1)));
            newIn.push(new KeyframeEase(s2, clampInf(1 - x2)));
          }
          // continuous / auto-bezier keys tie both sides together and would undo the new ease
          for (m = a; m <= b; m++) {
            pr.setTemporalAutoBezierAtKey(m, false);
            pr.setTemporalContinuousAtKey(m, false);
            if (spatial && pr.keyRoving(m)) pr.setRovingAtKey(m, false);
          }
          var inA = pr.keyInTemporalEase(a), outB = pr.keyOutTemporalEase(b);
          var inTypeA = pr.keyInInterpolationType(a), outTypeB = pr.keyOutInterpolationType(b);
          pr.setTemporalEaseAtKey(a, inA, newOut);
          pr.setTemporalEaseAtKey(b, newIn, outB);
          pr.setInterpolationTypeAtKey(a, inTypeA, KeyframeInterpolationType.BEZIER);
          pr.setInterpolationTypeAtKey(b, KeyframeInterpolationType.BEZIER, outTypeB);
          n++;
        }
      });
      if (!n) throw new Error("Select at least 2 neighbouring keyframes.");
      return n + " segment(s) eased." + (clamped ? " Overshoot needs Separate Dimensions on Position." : "");
    });
  };

  // ---------- Morphing ----------
  // First outline found in a shape layer: a Bezier path, a rectangle or an ellipse
  function firstPath(group) {
    var i, pr, r, v;
    for (i = 1; i <= group.numProperties; i++) {
      pr = group.property(i);
      if (pr.matchName === "ADBE Vector Shape") return pr.value;
      if (pr.matchName === "ADBE Vector Shape - Rect") {
        v = pr.property("ADBE Vector Rect Size").value;
        return roundRect(0, 0, v[0], v[1], Math.min(pr.property("ADBE Vector Rect Roundness").value, v[0] / 2, v[1] / 2));
      }
      if (pr.matchName === "ADBE Vector Shape - Ellipse") {
        v = pr.property("ADBE Vector Ellipse Size").value;
        return ellipse(v[0] / 2, v[1] / 2);
      }
      if (pr.propertyType !== PropertyType.PROPERTY) { r = firstPath(pr); if (r) return r; }
    }
    return null;
  }
  function ellipse(a, b) {
    var k = 0.5523, s = new Shape();
    s.vertices = [[0, -b], [a, 0], [0, b], [-a, 0]];
    s.inTangents = [[-k * a, 0], [0, -k * b], [k * a, 0], [0, k * b]];
    s.outTangents = [[k * a, 0], [0, k * b], [-k * a, 0], [0, -k * b]];
    s.closed = true;
    return s;
  }
  F.readShapes = function () {
    var c = comp(), ls = selLayers(c), out = [], i;
    for (i = 0; i < ls.length; i++) {
      var root = ls[i].property("ADBE Root Vectors Group"), masks = ls[i].property("ADBE Mask Parade");
      var s = root ? firstPath(root) : null;
      if (!s && masks && masks.numProperties) s = masks.property(1).property("ADBE Mask Shape").value;
      if (!s || s.vertices.length < 2) continue;
      out.push({ name: ls[i].name, v: s.vertices, i: s.inTangents, o: s.outTangents, closed: s.closed });
    }
    if (!out.length) throw new Error("Select shape layers (path, rectangle or ellipse) or layers with a mask.");
    return out;
  };
  F.morph = function (p) {
    var c = comp();
    return undo("morph", function () {
      var l = c.layers.addShape();
      l.name = "QE Morph";
      var g = l.property("ADBE Root Vectors Group").addProperty("ADBE Vector Group");
      var v = g.property("ADBE Vectors Group");
      v.addProperty("ADBE Vector Shape - Group");
      v.addProperty("ADBE Vector Graphic - Fill");
      v = l.property("ADBE Root Vectors Group").property(1).property("ADBE Vectors Group");
      v.property(2).property("ADBE Vector Fill Color").setValue(p.color);
      var path = v.property(1).property("ADBE Vector Shape");
      var t = c.time, i, j;
      function mk(pts) {
        var s = new Shape(), z = [];
        for (j = 0; j < pts.length; j++) z.push([0, 0]);
        s.vertices = pts; s.inTangents = z; s.outTangents = z; s.closed = true;
        return s;
      }
      for (i = 0; i < p.shapes.length; i++) {
        var s = mk(p.shapes[i]);
        path.setValueAtTime(t, s);
        if (p.hold > 0) { t += p.hold; path.setValueAtTime(t, s); }
        t += p.duration;
      }
      var e = new KeyframeEase(0, 75);
      for (i = 1; i <= path.numKeys; i++) {
        path.setInterpolationTypeAtKey(i, KeyframeInterpolationType.BEZIER, KeyframeInterpolationType.BEZIER);
        path.setTemporalEaseAtKey(i, [e], [e]);
      }
      return "Morph created.";
    });
  };

  // After Effects sometimes loses the answer of a script (a progress or font window during an import is enough),
  // so the last answer is kept here and the panel can ask for it again.
  var last = { id: "", out: "" };
  return {
    run: function (name, params, id) {
      var out;
      last = { id: String(id), out: "" }; step = "start";
      try { out = js({ ok: true, data: F[name](params || {}) }); }
      catch (err) { out = js({ ok: false, error: (err.message || String(err)) + ((/After Effects error/.test(err.message) || err.number > 1) ? " [" + name + ":" + err.line + "]" : "") }); }
      last.out = out;
      return out;
    },
    // "none": this command never started, "busy:...": it started and has not finished
    result: function (id) { return String(id) !== last.id ? "none" : (last.out || "busy:" + step); }
  };
})();
