#!/usr/bin/env node
/**
 * Finds the lowest price per fuel type in prices.json and reports the
 * last moment that price was still valid (i.e. right before it rose again).
 *
 * Usage: node lowest-price.js [path/to/prices.json]
 */
const fs = require('fs');
const path = require('path');

const file = process.argv[2] || path.join(__dirname, 'prices.json');
const snapshots = JSON.parse(fs.readFileSync(file, 'utf8'));

const FUELS = ['super', 'e10', 'diesel'];

// For each station + fuel, walk the timeline and remember the lowest price
// plus the last snapshot where that price was still in effect.
const best = {}; // key: `${station}|${fuel}` -> { price, station, fuel, lastValidAt, firstSeenAt }

for (const snap of snapshots) {
  for (const st of snap.stations) {
    for (const fuel of FUELS) {
      const p = st[fuel] && st[fuel].price;
      if (typeof p !== 'number') continue;
      const key = `${st.name}|${fuel}`;
      const cur = best[key];
      if (!cur) {
        best[key] = { price: p, station: st.name, fuel, firstSeenAt: snap.timestamp, lastValidAt: snap.timestamp };
      } else if (p < cur.price) {
        // New low: reset the window
        best[key] = { price: p, station: st.name, fuel, firstSeenAt: snap.timestamp, lastValidAt: snap.timestamp };
      } else if (p === cur.price) {
        // Same price still in effect -> extend the "buy now" window
        cur.lastValidAt = snap.timestamp;
      }
      // p > cur.price: price rose -> keep the old low and its lastValidAt
    }
  }
}

const fmt = (iso) => new Date(iso).toLocaleString('de-DE', { dateStyle: 'full', timeStyle: 'medium' });

// Pick the overall best per fuel type
const results = {};
for (const entry of Object.values(best)) {
  const cur = results[entry.fuel];
  if (!cur || entry.price < cur.price) results[entry.fuel] = entry;
}

console.log('=== Best price per fuel (last moment before it rose) ===\n');
for (const fuel of FUELS) {
  const e = results[fuel];
  if (!e) continue;
  console.log(`${e.fuel.toUpperCase()}:`);
  console.log(`  Price:      ${e.price.toFixed(3)} EUR/L`);
  console.log(`  Station:    ${e.station}`);
  console.log(`  First seen: ${fmt(e.firstSeenAt)}`);
  console.log(`  Buy by:     ${fmt(e.lastValidAt)}  <- last snapshot where this price was still valid`);
  console.log('');
}

// Also show the full per-station breakdown
console.log('=== All stations ===\n');
for (const fuel of FUELS) {
  console.log(`${fuel.toUpperCase()}:`);
  const rows = Object.values(best).filter((e) => e.fuel === fuel).sort((a, b) => a.price - b.price);
  for (const e of rows) {
    console.log(`  ${e.price.toFixed(3)} EUR/L @ ${e.station} — valid until ${fmt(e.lastValidAt)}`);
  }
  console.log('');
}
