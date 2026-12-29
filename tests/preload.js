const st = JSON.parse(process.env.T);
window.calls = [];
// a stand-in for api.pexels.com and its file server
window.asked = [];
require("https").get = (url, o, cb) => {
  window.asked.push([url, o.headers.Authorization || ""]);
  const { Readable } = require("stream"), req = { on() { return req; }, destroy() {} };
  const send = (statusCode, body, headers) => setTimeout(() => cb(Object.assign(Readable.from(body), { statusCode, headers: headers || {} })), 10);
  const u = new URL(url);
  if (u.hostname === "api.pexels.com") {
    if (o.headers.Authorization !== "good") send(401, ["{}"]);
    else send(200, [Buffer.from(JSON.stringify({ total_results: 48, next_page: u.searchParams.get("page") === "1" ? "x" : undefined, videos: [1, 2].map(i => ({
      id: +u.searchParams.get("page") * 10 + i, url: "https://www.pexels.com/video/" + i, image: "https://images.pexels.com/x.jpg", duration: 65, user: { name: "Ann <b>" },
      video_files: [["hls", 0, 0], ["mp4", 3840, 2160], ["mp4", 640, 360], ["mp4", 1920, 1080]].map(f => ({ file_type: f[0] === "mp4" ? "video/mp4" : "application/x-mpegURL", width: f[1] || null, height: f[2] || null, link: "https://videos.pexels.com/" + f[1] + ".mp4" })) })) }))]);
  } else if (/1920/.test(url) && !/moved/.test(url)) send(302, [], { location: "https://videos.pexels.com/moved-1920.mp4" });
  else if (window.cut) send(200, [Buffer.alloc(10)], { "content-length": "999" });
  else send(200, [Buffer.from("....ftyp....hdlr....vide"), Buffer.alloc(100)], { "content-length": "124" });
  return req;
};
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
