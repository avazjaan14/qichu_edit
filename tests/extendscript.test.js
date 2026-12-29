// ExtendScript reads two things differently from every other JavaScript engine:
//   a ? b : c ? d : e   is taken as   (a ? b : c) ? d : e
//   a || b && c         is taken as   (a || b) && c
// so both must always carry their own brackets. It also knows only the old ES3 syntax.
"use strict";
const fs = require("fs"), path = require("path"), acorn = require("acorn");
const file = path.join(__dirname, "../ext/host/host.jsx"), fix = process.argv[2] === "--fix";
let src = fs.readFileSync(file, "utf8");
const tree = acorn.parse(src, { ecmaVersion: 3, preserveParens: true, locations: true }), bad = [];
(function walk(n) {
  if (!n || typeof n !== "object") return;
  if (Array.isArray(n)) return n.forEach(walk);
  if (n.type === "ConditionalExpression") [n.test, n.consequent, n.alternate].forEach(k => k.type === "ConditionalExpression" && bad.push(k));
  if (n.type === "LogicalExpression") [n.left, n.right].forEach(k => k.type === "LogicalExpression" && k.operator !== n.operator && bad.push(k));
  Object.keys(n).forEach(k => k !== "loc" && walk(n[k]));
})(tree.body);
if (fix) {
  const marks = []; bad.forEach(k => marks.push([k.start, "(", k.end - k.start], [k.end, ")", 0]));
  marks.sort((a, b) => b[0] - a[0] || (a[1] === "(" ? 1 : -1)); marks.forEach(([i, c]) => { src = src.slice(0, i) + c + src.slice(i); });
  fs.writeFileSync(file, src); console.log("fixed " + bad.length);
} else {
  bad.forEach(k => console.log("needs brackets: line " + k.loc.start.line + ": " + src.slice(k.start, k.end)));
  if (bad.length) process.exit(1);
  console.log("ExtendScript syntax ok");
}
