// Drawing the round dial screen (240 x 240) for the Desktop dial and the Clipboard dial. Pure functions: data in, an SVG
// data URI out.

"use strict";

const SIZE = 240;
const C = SIZE / 2;
const BG = "#14121a";
const FG = "#f2f0f7";
const MUTED = "#a8a4b5";
const ACCENT = "#c4b5fd";
const TRACK = "#3a3646";

/** Text as a picture can carry it: whole characters, no control characters, single spaces. */
const clean = (s) =>
  String(s ?? "")
    .toWellFormed()
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\ufffe\uffff]/g, "")
    .replace(/\s+/g, " ")
    .trim();

const esc = (s) => clean(s).replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]);

/** One line of at most n characters. */
function cut(s, n) {
  const letters = [...clean(s)];
  return letters.length > n ? letters.slice(0, Math.max(1, n - 1)).join("").trimEnd() + "…" : letters.join("");
}

function text(y, px, color, s, weight = 400) {
  return `<text x="${C}" y="${y}" font-size="${px}" font-weight="${weight}" fill="${color}" text-anchor="middle">${esc(s)}</text>`;
}

// HubDeck's own font, by name: without one its SVG library looks for a serif font, and draws no
// text at all when the PC has none
const FONT = "IBM Plex Sans";

function svg(body) {
  const doc = `<svg xmlns="http://www.w3.org/2000/svg" width="${SIZE}" height="${SIZE}" viewBox="0 0 ${SIZE} ${SIZE}" font-family="${FONT}"><rect width="${SIZE}" height="${SIZE}" fill="${BG}"/>${body}</svg>`;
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

/** Breaks a text into at most `lines` lines of at most `width` characters; the last is cut. */
function wrap(s, width, lines) {
  // what was copied can be megabytes long; no more than this can show
  const words = clean(String(s).trimStart().slice(0, 2000)).split(" ");
  const out = [];
  let line = "";
  while (words.length && out.length < lines) {
    const word = words[0];
    const letters = [...word];
    if (!line && letters.length > width) {
      // a word longer than a line (a link, a path) is broken where the line ends
      out.push(letters.slice(0, width).join(""));
      words[0] = letters.slice(width).join("");
    } else if ([...(line + " " + word).trim()].length <= width) {
      line = (line + " " + word).trim();
      words.shift();
    } else {
      out.push(line);
      line = "";
    }
  }
  if (line && out.length < lines) out.push(line);
  else if (line || words.length) out[out.length - 1] = cut(out[out.length - 1] + "…", width);
  return out;
}

/** An arc round the edge showing how far `at` is through `count`, for more than a ring can hold. */
function progress(count, at, r = 106, width = 9) {
  const to = Math.min(0.999, (at + 1) / count);
  return `<circle cx="${C}" cy="${C}" r="${r}" fill="none" stroke="${TRACK}" stroke-width="${width}"/><path d="M ${point(r, 0)} A ${r} ${r} 0 ${to > 0.5 ? 1 : 0} 1 ${point(r, to)}" fill="none" stroke="${ACCENT}" stroke-width="${width}" stroke-linecap="round"/>`;
}

/** One entry of the clipboard's history: its text on up to three lines, and its place. */
function clipboard(entry, at, count) {
  const lines = wrap(entry, 15, 3);
  const top = 126 - (lines.length - 1) * 13;
  return svg(
    (count <= 24 ? segments(count, at) : progress(count, at)) +
      text(66, 15, MUTED, at === 0 ? "CLIPBOARD" : "HISTORY", 600) +
      lines.map((l, i) => text(top + i * 26, 22, FG, l, 600)).join("") +
      text(190, 18, MUTED, `${at + 1} / ${count}`),
  );
}

/** A short message, on up to two lines. */
function notice(s) {
  const words = String(s).split(" ");
  let first = "";
  while (words.length && (first + " " + words[0]).trim().length <= 16) first = (first + " " + words.shift()).trim();
  const second = cut(words.join(" "), 16);
  return svg(second ? text(112, 22, FG, first, 600) + text(142, 22, FG, second, 600) : text(128, 22, FG, first, 600));
}

module.exports = { desktops, clipboard, notice, cut };
