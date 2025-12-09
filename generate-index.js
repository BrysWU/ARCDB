/**
 * generate-index.js
 * Node script to create items/index.json listing all .json files under ./items
 *
 * Usage:
 *   node generate-index.js
 *
 * This makes it simple for the static page to enumerate files without needing server-side directory listing.
 */

const fs = require('fs')
const path = require('path')

const ITEMS_DIR = path.join(__dirname, 'items')
const OUT_FILE = path.join(ITEMS_DIR, 'index.json')

if (!fs.existsSync(ITEMS_DIR)) {
  console.error('items/ directory not found. Please copy the items directory from RaidTheory/arcraiders-data into this repo root.')
  process.exit(1)
}

const all = fs.readdirSync(ITEMS_DIR)
  .filter(f => f.toLowerCase().endsWith('.json'))
  // remove index.json if present to avoid self inclusion
  .filter(f => f !== 'index.json')
  .sort((a,b) => a.localeCompare(b))

fs.writeFileSync(OUT_FILE, JSON.stringify(all, null, 2), 'utf8')
console.log(`Wrote ${OUT_FILE} (${all.length} entries)`)