// Drawing the round dial screen (240 x 240) for the Desktop dial. Pure functions: data in, an SVG
// data URI out.

"use strict";

const SIZE = 240;
const C = SIZE / 2;
const BG = "#14121a";
const FG = "#f2f0f7";
const MUTED = "#a8a4b5";
const ACCENT = "#c4b5fd";
const TRACK = "#3a3646";

const esc = (s) => String(s).replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]);

function cut(s, n) {
  s = String(s ?? "").replace(/\s+/g, " ").trim();
  return s.length > n ? s.slice(0, Math.max(1, n - 1)).trimEnd() + "…" : s;
}

function text(y, px, color, s, weight = 400) {
  return `<text x="${C}" y="${y}" font-size="${px}" font-weight="${weight}" fill="${color}" text-anchor="middle">${esc(s)}</text>`;
}

function svg(body) {
  const doc = `<svg xmlns="http://www.w3.org/2000/svg" width="${SIZE}" height="${SIZE}" viewBox="0 0 ${SIZE} ${SIZE}"><rect width="${SIZE}" height="${SIZE}" fill="${BG}"/>${body}</svg>`;
  return "data:image/svg+xml;base64," + Buffer.from(doc).toString("base64");
}

/** A point on the circle of radius r, at `turn` of the way round from the top, clockwise. */
function point(r, turn) {
  const a = turn * 2 * Math.PI - Math.PI / 2;
  return `${(C + r * Math.cos(a)).toFixed(1)} ${(C + r * Math.sin(a)).toFixed(1)}`;
}

/** A ring of `count` segments round the edge, the one at `at` lit. */
function segments(count, at, r = 106, width = 9) {
  if (count < 2) return `<circle cx="${C}" cy="${C}" r="${r}" fill="none" stroke="${ACCENT}" stroke-width="${width}"/>`;
  const gap = Math.min(0.02, 0.25 / count);
  let out = "";
  for (let i = 0; i < count; i++) {
    const from = i / count + gap / 2;
    const to = (i + 1) / count - gap / 2;
    out += `<path d="M ${point(r, from)} A ${r} ${r} 0 ${to - from > 0.5 ? 1 : 0} 1 ${point(r, to)}" fill="none" stroke="${i === at ? ACCENT : TRACK}" stroke-width="${width}" stroke-linecap="round"/>`;
  }
  return out;
}

/** The current desktop: its name, its place, and one segment of the ring per desktop. */
function desktops(names, at) {
  const name = cut(names[at] ?? "?", 16);
  const px = name.length <= 7 ? 44 : name.length <= 10 ? 34 : name.length <= 13 ? 26 : 21;
  return svg(segments(names.length, at) + text(84, 15, MUTED, "DESKTOP", 600) + text(C + px * 0.36, px, FG, name, 600) + text(172, 22, MUTED, `${at + 1} / ${names.length}`));
}

/** A short message, on up to two lines. */
function notice(s) {
  const words = String(s).split(" ");
  let first = "";
  while (words.length && (first + " " + words[0]).trim().length <= 16) first = (first + " " + words.shift()).trim();
  const second = cut(words.join(" "), 16);
  return svg(second ? text(112, 22, FG, first, 600) + text(142, 22, FG, second, 600) : text(128, 22, FG, first, 600));
}

module.exports = { desktops, notice };
