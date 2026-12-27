#!/usr/bin/env node
/**
 * For Super only: walks the price timeline per station and reports every
 * "buy point" — the price right before it rose, with the timestamp of the
 * last snapshot where that price was still valid.
 *
 * Usage: node super-buy-points.js [path/to/prices.json]
 */
const fs = require('fs');
const path = require('path');

const file = process.argv[2] || path.join(__dirname, 'prices.json');
const snapshots = JSON.parse(fs.readFileSync(file, 'utf8'));

const fmt = (iso) => new Date(iso).toLocaleString('de-DE', { dateStyle: 'full', timeStyle: 'medium' });

// Per station: collect the sequence of distinct price levels with the
// first and last snapshot each level was in effect.
const levels = {}; // station -> [{ price, firstAt, lastAt }]

for (const snap of snapshots) {
  for (const st of snap.stations) {
    const p = st.super && st.super.price;
    if (typeof p !== 'number') continue;
    const list = (levels[st.name] = levels[st.name] || []);
    const last = list[list.length - 1];
    if (last && last.price === p) {
      last.lastAt = snap.timestamp;
    } else {
      list.push({ price: p, firstAt: snap.timestamp, lastAt: snap.timestamp });
    }
  }
}

// A buy point is a level that is lower than the level after it (price rose).
const buyPoints = []; // { station, price, validUntil, roseAt }
for (const [station, list] of Object.entries(levels)) {
  for (let i = 0; i < list.length - 1; i++) {
    if (list[i + 1].price > list[i].price) {
      buyPoints.push({
        station,
        price: list[i].price,
        validUntil: list[i].lastAt,
        roseAt: list[i + 1].firstAt,
      });
    }
  }
}

// Sort by time the price rose
buyPoints.sort((a, b) => a.roseAt.localeCompare(b.roseAt));

console.log('=== Super: buy points (price before it rose) ===\n');
buyPoints.forEach((bp, i) => {
  console.log(`${i + 1}. ${bp.price.toFixed(3)} EUR/L @ ${bp.station}`);
  console.log(`   valid until: ${fmt(bp.validUntil)}`);
  console.log(`   rose to next price at: ${fmt(bp.roseAt)}`);
  console.log('');
});

if (buyPoints.length === 0) console.log('No price rises found.');
