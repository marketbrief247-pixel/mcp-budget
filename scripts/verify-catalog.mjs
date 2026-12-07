import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const catalogPath = path.resolve(__dirname, "..", "data", "known-mcp-footprints.json");

const catalog = JSON.parse(fs.readFileSync(catalogPath, "utf8"));
const servers = catalog.servers || {};
const keys = Object.keys(servers);
if (keys.length < 30) {
  throw new Error(`Expected >= 30 servers in catalog, found ${keys.length}`);
}

const seenKeywords = new Map();
for (const id of keys) {
  const entry = servers[id];
  if (!Array.isArray(entry.keywords) || entry.keywords.length === 0) {
    throw new Error(`Server '${id}' must have non-empty keywords array.`);
  }
  if (!Number.isInteger(entry.estimated_tools) || entry.estimated_tools <= 0) {
    throw new Error(`Server '${id}' must have positive integer estimated_tools.`);
  }
  if (!Number.isInteger(entry.estimated_tokens) || entry.estimated_tokens <= 0) {
    throw new Error(`Server '${id}' must have positive integer estimated_tokens.`);
  }
  for (const kw of entry.keywords) {
    const norm = String(kw).trim().toLowerCase();
    if (!norm) throw new Error(`Server '${id}' has empty keyword.`);
    if (seenKeywords.has(norm)) {
      throw new Error(`Duplicate keyword '${norm}' in '${id}' and '${seenKeywords.get(norm)}'.`);
    }
    seenKeywords.set(norm, id);
  }
}

console.log(JSON.stringify({ ok: true, serverCount: keys.length, keywordCount: seenKeywords.size }));
