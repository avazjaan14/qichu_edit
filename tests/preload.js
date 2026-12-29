const st = JSON.parse(process.env.T);
window.calls = [];
window.cep = { fs: { showOpenDialogEx: () => ({ data: [st.pick] }) } };
window.__adobe_cep__ = {
  getHostEnvironment: () => JSON.stringify({ appName: st.app, appVersion: st.ver }),
  getSystemPath: () => "file:///" + encodeURI(st.ext).replace(/^\//, ""),
  evalScript: (s, cb) => {
    window.calls.push(s);
    if (!cb) return;
    if (window.hang) return;
    if (s.includes('"prepareComp"')) { const p = JSON.parse(s.slice(s.indexOf('{"dir"'), -1)); setTimeout(() => require("fs").writeFileSync(p.dir + "/" + p.base + ".png", "x"), 300); }
    if (s.includes('"saveComp"')) { const p = JSON.parse(s.slice(s.indexOf('{"dir"'), -1)); require("fs").writeFileSync(p.dir + "/" + p.base + ".aep", "x"); }
    const data = s.includes('"listFx"') ? Array.from({ length: 700 }, (_, i) => ({ n: "Effect " + i, m: "FX" + i, c: "Cat" })) : "Done.";
    setTimeout(() => cb(window.nextRaw || JSON.stringify({ ok: true, data })), window.slow || 5);
  }
};
