/**
 * Fuel price monitor.
 *
 * Fetches the current fuel prices for two gas stations in Hoyerswerda
 * (benzinpreis-aktuell.de) every 5 minutes and appends a timestamped
 * entry to prices.json — but only if at least one price changed
 * compared to the last stored entry (entries with fetch errors are
 * always stored).
 *
 * Usage:
 *   node fuel-price-monitor.js            # run forever, check every 5 min
 *   node fuel-price-monitor.js --once     # single check, then exit
 */
"use strict";

const fs = require("fs");
const path = require("path");

const STATIONS = [
  {
    name: "Globus SB Warenhaus Hoyerswerda",
    url: "https://www.benzinpreis-aktuell.de/preise-tc70ed-hoyerswerda-globus-sb-warenhaus",
  },
  {
    name: "STAR Hoyerswerda",
    url: "https://www.benzinpreis-aktuell.de/preise-tbd759-hoyerswerda-star",
  },
];

const INTERVAL_MS = 5 * 60 * 1000; // 5 minutes
const OUTPUT_FILE = path.join(__dirname, "prices.json");

/**
 * Extract a price from a <div class="preis25 preis_<fuel>"> block.
 * The price is split like <em>1,86<sup>9</sup></em> -> "1,869".
 */
function extractPrice(html, fuelClass) {
  const re = new RegExp(
    'class="preis25 ' + fuelClass + '[^"]*"[^>]*>\\s*<em>([\\d.,]+)<sup>(\\d)</sup></em>\\s*<p>([^<]*)<span>([^<]*)</span>',
    "i"
  );
  const m = html.match(re);
  if (!m) return null;
  const price = parseFloat((m[1] + m[2]).replace(",", "."));
  return {
    price,
    label: m[3].trim(),
    since: m[4].trim(),
  };
}

async function fetchStation(station) {
  const res = await fetch(station.url, {
    headers: {
      "User-Agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36",
      "Accept-Language": "de-DE,de;q=0.9",
    },
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${station.url}`);
  const html = await res.text();

  return {
    name: station.name,
    url: station.url,
    super: extractPrice(html, "preis_benzin"),
    e10: extractPrice(html, "preis_e10"),
    diesel: extractPrice(html, "preis_diesel"),
  };
}

function loadHistory() {
  try {
    const data = JSON.parse(fs.readFileSync(OUTPUT_FILE, "utf8"));
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}

/** Map of "stationName|fuel" -> price for one entry. */
function priceMap(entry) {
  const map = new Map();
  for (const station of entry.stations || []) {
    for (const fuel of ["super", "e10", "diesel"]) {
      const p = station[fuel];
      if (p && typeof p.price === "number") {
        map.set(`${station.name}|${fuel}`, p.price);
      }
    }
  }
  return map;
}

/** True if any price in curr differs from prev (or a station appeared). */
function pricesChanged(prevMap, currMap) {
  for (const [key, price] of currMap) {
    if (!prevMap.has(key) || prevMap.get(key) !== price) return true;
  }
  return false;
}

async function checkOnce() {
  const entry = {
    timestamp: new Date().toISOString(),
    stations: [],
    errors: [],
  };

  for (const station of STATIONS) {
    try {
      entry.stations.push(await fetchStation(station));
    } catch (err) {
      entry.errors.push({ name: station.name, error: String(err.message || err) });
    }
  }

  const history = loadHistory();
  const last = history[history.length - 1];
  const changed =
    entry.errors.length > 0 ||
    !last ||
    pricesChanged(priceMap(last), priceMap(entry));

  if (changed) {
    history.push(entry);
    fs.writeFileSync(OUTPUT_FILE, JSON.stringify(history, null, 2), "utf8");
  }

  console.log(`[${entry.timestamp}]${changed ? "" : " (unchanged, not stored)"}`);
  for (const s of entry.stations) {
    const fmt = (p) => (p ? `${p.price.toFixed(3)} €/L (${p.since})` : "n/a");
    console.log(`  ${s.name}`);
    console.log(`    Super:  ${fmt(s.super)}`);
    console.log(`    E10:    ${fmt(s.e10)}`);
    console.log(`    Diesel: ${fmt(s.diesel)}`);
  }
  for (const e of entry.errors) {
    console.log(`  ERROR ${e.name}: ${e.error}`);
  }
}

async function main() {
  const once = process.argv.includes("--once");
  console.log(`Monitoring ${STATIONS.length} stations every ${INTERVAL_MS / 60000} min -> ${OUTPUT_FILE}`);
  await checkOnce();
  if (once) return;
  setInterval(() => {
    checkOnce().catch((err) => console.error("Check failed:", err));
  }, INTERVAL_MS);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
