/**
 * Generates static SVG line charts for prices.json and
 * prices-compressed.json into charts.html (self-contained, no scripts).
 *
 * Usage: node make-charts.js
 */
"use strict";

const fs = require("fs");
const path = require("path");

const FUELS = [
  { key: "super", label: "Super" }
];

const W = 720;
const H = 260;
const PAD = { top: 20, right: 16, bottom: 34, left: 52 };

function fmtTime(iso) {
  const d = new Date(iso);
  return d.toLocaleString("de-DE", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function chart(history, stationName, domain) {
  const times = history.map((e) => new Date(e.timestamp).getTime());
  const t0 = domain ? domain[0] : Math.min(...times);
  const t1 = domain ? domain[1] : Math.max(...times);
  const span = Math.max(t1 - t0, 1);
  const n = history.length;

  // Collect all prices to compute a shared y-range with padding
  let lo = Infinity;
  let hi = -Infinity;
  for (const e of history) {
    const st = (e.stations || []).find((s) => s.name === stationName);
    if (!st) continue;
    for (const f of FUELS) {
      const p = st[f.key];
      if (p && typeof p.price === "number") {
        lo = Math.min(lo, p.price);
        hi = Math.max(hi, p.price);
      }
    }
  }
  if (!isFinite(lo)) {
    const msg = `<p class="muted">No data for ${stationName}.</p>`;
    return { full: msg, compact: msg };
  }
  const padY = (hi - lo) * 0.1 || 0.01;
  lo -= padY;
  hi += padY;

  const x = (t) => PAD.left + ((t - t0) / span) * (W - PAD.left - PAD.right);
  const y = (p) => PAD.top + (1 - (p - lo) / (hi - lo)) * (H - PAD.top - PAD.bottom);

  const colors = [
    "var(--vscode-charts-blue, #3794ff)",
    "var(--vscode-charts-green, #4ec94e)",
    "var(--vscode-charts-yellow, #cca700)",
  ];

  let lines = "";
  FUELS.forEach((f, i) => {
    const pts = [];
    let last_y = null;
    for (const e of history) {
      const st = (e.stations || []).find((s) => s.name === stationName);
      const p = st && st[f.key];
      if (p && typeof p.price === "number") {
        if (last_y){
          pts.push(`${x(new Date(e.timestamp).getTime()).toFixed(1)},${y(last_y).toFixed(1)}`);
        }
        pts.push(`${x(new Date(e.timestamp).getTime()).toFixed(1)},${y(p.price).toFixed(1)}`);
        last_y = p.price;
      }
    }
    if (pts.length === 0) return;
    lines += `<polyline fill="none" stroke="${colors[i]}" stroke-width="1.8" points="${pts.join(" ")}"/>`;
  });

  // Compact variant: downsampled, integer coordinates, no grid
  function compact() {
    const stride = Math.max(1, Math.ceil(n / 120));
    const cx = (k) => x(new Date(history[k].timestamp).getTime());
    let cl = "";
    FUELS.forEach((f, i) => {
      const pts = [];
      for (let k = 0; k < n; k += stride) {
        const e = history[k];
        const st = (e.stations || []).find((s) => s.name === stationName);
        const p = st && st[f.key];
        if (p && typeof p.price === "number") {
          pts.push(`${Math.round(cx(k))},${Math.round(y(p.price))}`);
        }
      }
      if (pts.length === 0) return;
      cl += `<polyline fill="none" stroke="${colors[i]}" stroke-width="2" points="${pts.join(" ")}"/>`;
    });
    const legend = FUELS.map(
      (f, i) =>
        `<rect x="${PAD.left + i * 80}" y="2" width="10" height="10" fill="${colors[i]}"/>` +
        `<text x="${PAD.left + i * 80 + 14}" y="12" font-size="11">${f.label}</text>`
    ).join("");
    const xl = [0, 1, 2]
      .map((i) => {
        const t = t0 + (span * i) / 2;
        return `<text x="${Math.round(x(t))}" y="${H - 8}" text-anchor="middle" font-size="10" fill="var(--vscode-descriptionForeground,#888)">${fmtTime(new Date(t).toISOString())}</text>`;
      })
      .join("");
    return `<svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto;display:block">${cl}${xl}${legend}</svg>`;
  }

  // Y-axis gridlines + labels (5 ticks)
  let grid = "";
  const ticks = 5;
  for (let i = 0; i < ticks; i++) {
    const p = lo + ((hi - lo) * i) / (ticks - 1);
    const yy = y(p);
    grid += `<line x1="${PAD.left}" y1="${yy}" x2="${W - PAD.right}" y2="${yy}" stroke="var(--vscode-widget-border, #888)" stroke-opacity="0.35"/>`;
    grid += `<text x="${PAD.left - 6}" y="${yy + 4}" text-anchor="end" font-size="11" fill="var(--vscode-descriptionForeground, #888)">${p.toFixed(3)}</text>`;
  }

  // X-axis labels (4 ticks)
  let xlabels = "";
  for (let i = 0; i < 4; i++) {
    const t = t0 + (span * i) / 3;
    const xx = x(t);
    xlabels += `<text x="${xx}" y="${H - 10}" text-anchor="middle" font-size="11" fill="var(--vscode-descriptionForeground, #888)">${fmtTime(new Date(t).toISOString())}</text>`;
  }

  // Legend
  const legend = FUELS.map(
    (f, i) =>
      `<rect x="${PAD.left + i * 90}" y="4" width="12" height="12" fill="${colors[i]}"/>` +
      `<text x="${PAD.left + i * 90 + 16}" y="14" font-size="12">${f.label}</text>`
  ).join("");

  const full = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Fuel prices at ${stationName}" style="width:100%;height:auto;display:block">
${grid}
${lines}
${xlabels}
${legend}
</svg>`;
  return { full, compact: compact() };
}

function section(file, title, variant, domain) {
  const history = JSON.parse(fs.readFileSync(file, "utf8"));
  const stations = [];
  for (const e of history) {
    for (const s of e.stations || []) {
      if (!stations.includes(s.name)) stations.push(s.name);
    }
  }
  const first = new Date(history[0].timestamp).toLocaleString("de-DE");
  const last = new Date(history[history.length - 1].timestamp).toLocaleString("de-DE");
  let html = `<h2>${title}</h2>
<p class="muted">${history.length} entries · ${first} – ${last}</p>`;
  for (const name of stations) {
    const c = chart(history, name, domain);
    html += `<h3>${name}</h3>${c[variant]}`;
  }
  return html;
}

const dir = __dirname;
const files = [
  [path.join(dir, "prices.json"), "prices.json (full history)"],
  [path.join(dir, "prices-compressed.json"), "prices-compressed.json (price changes only)"],
].filter(([f]) => fs.existsSync(f));

const sep = '<hr style="border:none;border-top:1px solid var(--vscode-widget-border,#888);margin:24px 0"/>';

function build(variant) {
  // Shared time domain so both charts are directly comparable
  let t0 = Infinity;
  let t1 = -Infinity;
  for (const [f] of files) {
    const h = JSON.parse(fs.readFileSync(f, "utf8"));
    for (const e of h) {
      const t = new Date(e.timestamp).getTime();
      t0 = Math.min(t0, t);
      t1 = Math.max(t1, t);
    }
  }
  const domain = [t0, t1];
  const body = files
    .map(([f, t]) => section(f, t, variant, domain))
    .join(sep);
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8"/>
<title>Fuel price charts – Hoyerswerda</title>
<style>
  body { font-family: var(--vscode-font-family, sans-serif); }
  h1 { font-size: 1.3em; }
  h2 { font-size: 1.1em; margin-top: 8px; }
  h3 { font-size: 1em; font-weight: 600; }
  .muted { color: var(--vscode-descriptionForeground, GrayText); font-size: 0.9em; }
</style>
</head>
<body>
<h1>Fuel prices – Hoyerswerda</h1>
${body}
</body>
</html>`;
}

const out = path.join(dir, "charts.html");
fs.writeFileSync(out, build("full"), "utf8");
console.log(`Wrote ${out} (${fs.statSync(out).size} bytes)`);

const previewOut =
  process.env.CHARTS_PREVIEW_OUT || path.join(dir, "charts-preview.html");
const compact = build("compact");
fs.writeFileSync(previewOut, compact, "utf8");
console.log(`Wrote ${previewOut} (${fs.statSync(previewOut).size} bytes)`);

// Body-only variant (no <html>/<head>/<body> wrapper) for inline previews
const bodyOnly = compact
  .replace(/^[\s\S]*?<body>\n/, "")
  .replace(/\n<\/body>\n<\/html>$/, "");
const bodyOut =
  process.env.CHARTS_BODY_OUT || path.join(dir, "charts-body.html");
fs.writeFileSync(bodyOut, bodyOnly, "utf8");
console.log(`Wrote ${bodyOut} (${fs.statSync(bodyOut).size} bytes)`);
