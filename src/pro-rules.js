const fs = require("node:fs");
const path = require("node:path");
const { loadProfiles } = require("./profiles");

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

module.exports = {
  detectWorkspaceStack,
  sanitizeServerConfig,
  exportSanitizedTeamProfiles
};
