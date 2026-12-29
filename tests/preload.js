const st = JSON.parse(process.env.T);
window.calls = [];
window.cep = { fs: { showOpenDialogEx: many => ({ data: many ? window.pickFiles : [st.pick] }) }, util: { openURLInDefaultBrowser: u => (window.opened = u) } };
window.__adobe_cep__ = {
  getHostEnvironment: () => JSON.stringify({ appName: st.app, appVersion: st.ver }),
  getSystemPath: t => "file:///" + encodeURI(t === "hostApplication" ? st.data + "/../ae/AfterFX.exe" : st.ext).replace(/^\//, ""),
  evalScript: (s, cb) => {
    window.calls.push(s);
    if (!cb) return;
    if (window.hang) return;
    // an app that loses the answer: empty now, still busy, then it is there
    if (window.lose && s.includes(".result(")) { const q = window.lose.shift(); if (q !== "answer") return setTimeout(() => cb(q), 5); return setTimeout(() => cb(window.kept), 5); }
    if (s.includes('"prepareComp"')) { const p = JSON.parse(s.slice(s.indexOf('{"dir"'), s.lastIndexOf(',"'))); setTimeout(() => require("fs").writeFileSync(p.dir + "/" + p.base + ".png", "x"), 300); }
    if (s.includes('"saveComp"')) { const p = JSON.parse(s.slice(s.indexOf('{"dir"'), s.lastIndexOf(',"'))); require("fs").writeFileSync(p.dir + "/" + p.base + ".aep", "x"); }
    const data = window.reply && s.includes('"' + window.reply[0] + '"') ? window.reply[1] : s.includes('"listFx"') ? Array.from({ length: 700 }, (_, i) => ({ n: "Effect " + i, m: "FX" + i, c: "Cat" })) : "Done.";
    if (window.lose) { window.kept = JSON.stringify({ ok: true, data }); return setTimeout(() => cb(""), 5); }
    setTimeout(() => cb(window.nextRaw || JSON.stringify({ ok: true, data })), window.slow || 5);
  }
};
