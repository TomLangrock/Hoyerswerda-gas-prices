/**
 * Compress prices.json by keeping only entries where at least one
 * station's price actually changed compared to the last kept entry.
 *
 * The first entry is always kept as the baseline. Entries where a
 * station was missing (fetch error) are compared on the stations
 * that are present.
 *
 * Usage:
 *   node compress-prices.js                 # writes prices-compressed.json
 *   node compress-prices.js --in a.json --out b.json
 */
"use strict";

const fs = require("fs");
const path = require("path");

function parseArgs(argv) {
  const args = {
    input: path.join(__dirname, "prices.json"),
    output: path.join(__dirname, "prices-compressed.json"),
  };
  for (let i = 2; i < argv.length; i++) {
    if (argv[i] === "--in" && argv[i + 1]) args.input = argv[++i];
    else if (argv[i] === "--out" && argv[i + 1]) args.output = argv[++i];
  }
  return args;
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

function pricesChanged(prevMap, currMap) {
  for (const [key, price] of currMap) {
    if (!prevMap.has(key) || prevMap.get(key) !== price) return true;
  }
  return false;
}

function main() {
  const { input, output } = parseArgs(process.argv);

  let history;
  try {
    history = JSON.parse(fs.readFileSync(input, "utf8"));
  } catch (err) {
    console.error(`Could not read ${input}: ${err.message}`);
    process.exit(1);
  }
  if (!Array.isArray(history) || history.length === 0) {
    console.error(`${input} is empty or not an array; nothing to compress.`);
    process.exit(1);
  }

  const compressed = [history[0]];
  let prevMap = priceMap(history[0]);

  for (let i = 1; i < history.length; i++) {
    const currMap = priceMap(history[i]);
    if (pricesChanged(prevMap, currMap)) {
      compressed.push(history[i]);
      prevMap = currMap;
    }
  }

  fs.writeFileSync(output, JSON.stringify(compressed, null, 2), "utf8");

  const inSize = fs.statSync(input).size;
  const outSize = fs.statSync(output).size;
  console.log(
    `${history.length} entries -> ${compressed.length} entries ` +
      `(${inSize} B -> ${outSize} B, ` +
      `${Math.round((1 - outSize / inSize) * 100)}% smaller)`
  );
  console.log(`Wrote ${output}`);
}

main();
