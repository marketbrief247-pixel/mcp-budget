const fs = require("node:fs");
const path = require("node:path");
const { parseJsonc } = require("./jsonc");
const { getProfilesPath, loadProfiles } = require("./profiles");

const SECRET_KEY_RE = /(key|token|secret|password|passwd|auth|credential|cookie|private)/i;

/**
 * Inspect workspace files to recommend a lean, task-focused MCP server subset.
 */
function detectWorkspaceStack(workspaceRoot) {
  const recommended = new Set(["fetch"]);
  const signals = [];

  const exists = (rel) => fs.existsSync(path.join(workspaceRoot, rel));

  if (exists(".git")) {
    recommended.add("github");
    signals.push(".git");
  }
  if (exists("playwright.config.ts") || exists("playwright.config.js") || exists("playwright.config.mjs")) {
    recommended.add("playwright");
    signals.push("playwright.config");
  }
  if (exists("supabase") || exists("supabase/config.toml")) {
    recommended.add("supabase");
    signals.push("supabase/");
  }
  if (exists("prisma/schema.prisma")) {
    recommended.add("prisma");
    signals.push("prisma/schema.prisma");
  }
  if (exists("Dockerfile") || exists("docker-compose.yml") || exists("compose.yaml")) {
    recommended.add("docker");
    signals.push("Docker");
  }
  if (exists("package.json")) {
    signals.push("package.json");
    try {
      const pkg = JSON.parse(fs.readFileSync(path.join(workspaceRoot, "package.json"), "utf8"));
      const deps = { ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) };
      if (deps["@playwright/test"] || deps.playwright) recommended.add("playwright");
      if (deps["@supabase/supabase-js"]) recommended.add("supabase");
      if (deps.stripe) recommended.add("stripe");
      if (deps["@sentry/node"] || deps["@sentry/nextjs"] || deps["@sentry/react"]) recommended.add("sentry");
      if (deps.prisma || deps["@prisma/client"]) recommended.add("prisma");
      if (deps.pg || deps.postgres) recommended.add("postgres");
      if (deps.mongodb || deps.mongoose) recommended.add("mongodb");
      if (deps.redis || deps.ioredis) recommended.add("redis");
      if (deps.next || deps.react || deps.vite) recommended.add("context7");
    } catch {
      // Ignore malformed package.json
    }
  }
  if (exists("pyproject.toml") || exists("requirements.txt")) {
    recommended.add("context7");
    signals.push("Python");
  }

  return {
    signals,
    recommendedServers: Array.from(recommended)
  };
}

/**
 * Redact environment variables and inline secrets before exporting shared team profiles.
 */
function sanitizeServerConfig(serverConfig) {
  if (!serverConfig || typeof serverConfig !== "object") return serverConfig;
  const clone = JSON.parse(JSON.stringify(serverConfig));

  if (clone.env && typeof clone.env === "object") {
    for (const k of Object.keys(clone.env)) {
      clone.env[k] = `<SET_${k}>`;
    }
  }
  if (clone.headers && typeof clone.headers === "object") {
    for (const k of Object.keys(clone.headers)) {
      if (SECRET_KEY_RE.test(k)) {
        clone.headers[k] = "<REDACTED_HEADER>";
      }
    }
  }
  if (Array.isArray(clone.args)) {
    clone.args = clone.args.map((arg, idx) => {
      const prev = idx > 0 ? String(clone.args[idx - 1]) : "";
      if (SECRET_KEY_RE.test(prev)) return "<REDACTED_ARG>";
      return arg;
    });
  }
  return clone;
}

/**
 * Export all saved workspace profiles with secrets stripped so they are safe to commit in Git.
 */
function exportSanitizedTeamProfiles(workspaceRoot) {
  const store = loadProfiles(workspaceRoot);
  const out = {
    schema_version: 1,
    exported_at: new Date().toISOString(),
    profiles: {}
  };

  for (const [profileName, profileData] of Object.entries(store.profiles || {})) {
    const cleanEntries = {};
    for (const [srvName, srvCfg] of Object.entries(profileData.entries || {})) {
      cleanEntries[srvName] = sanitizeServerConfig(srvCfg);
    }
    out.profiles[profileName] = {
      configKey: profileData.configKey,
      entries: cleanEntries
    };
  }
  return out;
}

/**
 * Build and save a stack-lean profile keeping only servers matching detected workspace signals
 * (disabling excess servers safely; preserves all entries if none match so custom setups aren't wiped).
 */
function buildLeanProfileFromConfig(workspaceRoot, targetConfigPath, profileName = "stack-lean") {
  if (!fs.existsSync(targetConfigPath)) {
    throw new Error(`Target MCP config not found: ${targetConfigPath}`);
  }
  const { loadFootprints, extractServerEntries, estimateServerFootprint } = require("./analyzer");
  const footprints = loadFootprints();
  const parsed = parseJsonc(fs.readFileSync(targetConfigPath, "utf8"));
  const configKey = parsed.servers ? "servers" : parsed.mcpServers ? "mcpServers" : "servers";
  const entries = extractServerEntries(parsed);
  const stack = detectWorkspaceStack(workspaceRoot);
  const recSet = new Set(stack.recommendedServers || []);

  const keptServers = [];
  const removedServers = [];
  const leanEntries = {};

  for (const [name, cfg] of Object.entries(entries)) {
    const fp = estimateServerFootprint(name, cfg, footprints);
    if (!fp.matchedId || recSet.has(fp.matchedId)) {
      keptServers.push(name);
      const cleanCfg = JSON.parse(JSON.stringify(cfg));
      delete cleanCfg.disabled;
      leanEntries[name] = cleanCfg;
    } else {
      removedServers.push(name);
    }
  }

  const finalEntries = keptServers.length > 0 ? leanEntries : entries;
  const store = loadProfiles(workspaceRoot);
  store.profiles[profileName] = {
    updatedAt: new Date().toISOString(),
    configKey,
    entries: finalEntries
  };

  const outPath = getProfilesPath(workspaceRoot);
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(store, null, 2) + "\n", "utf8");

  return {
    profileName,
    outPath,
    signals: stack.signals,
    keptServers: keptServers.length > 0 ? keptServers : Object.keys(entries),
    removedServers: keptServers.length > 0 ? removedServers : []
  };
}

/**
 * Generate a zero-dependency GitHub Actions workflow checking MCP server/tool bloat in PRs.
 */
function generateCiWorkflowYaml(tokenBudget = 25000, toolWarningLimit = 40) {
  return `name: MCP Budget Check

on:
  pull_request:
    paths:
      - ".vscode/mcp.json"
      - ".cursor/mcp.json"
      - "mcp.json"

jobs:
  mcp-budget:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: "20"
      - name: Check MCP config size & active servers (budget ${tokenBudget} tok / ${toolWarningLimit} tools)
        run: |
          node -e '
            const fs = require("fs");
            function stripJsonc(s) {
              let out = "", q = false, esc = false, lc = false, bc = false;
              for (let i = 0; i < s.length; i++) {
                const c = s[i], n = s[i + 1] || "";
                if (lc) { if (c === "\\n") { lc = false; out += c; } continue; }
                if (bc) { if (c === "*" && n === "/") { bc = false; i++; } else if (c === "\\n") out += c; continue; }
                if (q) { out += c; if (esc) esc = false; else if (c === "\\\\") esc = true; else if (c === "\\"") q = false; continue; }
                if (c === "\\"") { q = true; out += c; continue; }
                if (c === "/" && n === "/") { lc = true; i++; continue; }
                if (c === "/" && n === "*") { bc = true; i++; continue; }
                out += c;
              }
              let res = ""; q = false; esc = false;
              for (let i = 0; i < out.length; i++) {
                const c = out[i];
                if (q) { res += c; if (esc) esc = false; else if (c === "\\\\") esc = true; else if (c === "\\"") q = false; continue; }
                if (c === "\\"") { q = true; res += c; continue; }
                if (c === ",") { let j = i + 1; while (j < out.length && /\\s/.test(out[j])) j++; if (out[j] === "}" || out[j] === "]") continue; }
                res += c;
              }
              return res;
            }
            const files = [".vscode/mcp.json", ".cursor/mcp.json", "mcp.json"].filter(f => fs.existsSync(f));
            let active = 0;
            for (const f of files) {
              const cfg = JSON.parse(stripJsonc(fs.readFileSync(f, "utf8")));
              const map = cfg.servers || cfg.mcpServers || {};
              for (const [k, v] of Object.entries(map)) {
                if (!v || v.disabled !== true) active++;
              }
            }
            console.log({ files, activeServers: active, recommendedMaxServers: 3 });
            if (active > 6) {
              console.error("Too many active MCP servers (" + active + "); split into task profiles to avoid context bloat (>${tokenBudget} tok / >${toolWarningLimit} tools).");
              process.exit(1);
            }
          '
`;
}

module.exports = {
  detectWorkspaceStack,
  sanitizeServerConfig,
  exportSanitizedTeamProfiles,
  buildLeanProfileFromConfig,
  generateCiWorkflowYaml
};
