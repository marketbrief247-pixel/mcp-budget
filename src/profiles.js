const fs = require("node:fs");
const path = require("node:path");

const PROFILES_DIR = ".mcp-budget";
const PROFILES_FILE = "profiles.json";

function getProfilesPath(workspaceRoot) {
  return path.join(workspaceRoot, PROFILES_DIR, PROFILES_FILE);
}

/**
 * Load saved MCP profiles for a workspace.
 */
function loadProfiles(workspaceRoot) {
  const p = getProfilesPath(workspaceRoot);
  if (!fs.existsSync(p)) {
    return { schema_version: 1, profiles: {} };
  }
  return JSON.parse(fs.readFileSync(p, "utf8"));
}

/**
 * Save a named profile capturing the current server definitions from a target mcp.json.
 */
function saveProfile(workspaceRoot, profileName, targetConfigPath) {
  if (!profileName || typeof profileName !== "string") {
    throw new Error("Profile name must be a non-empty string.");
  }
  if (!fs.existsSync(targetConfigPath)) {
    throw new Error(`Target MCP config not found: ${targetConfigPath}`);
  }

  const parsed = JSON.parse(fs.readFileSync(targetConfigPath, "utf8"));
  const key = parsed.servers ? "servers" : parsed.mcpServers ? "mcpServers" : null;
  if (!key) {
    throw new Error("Config file has neither 'servers' nor 'mcpServers'.");
  }

  const store = loadProfiles(workspaceRoot);
  store.profiles[profileName] = {
    updatedAt: new Date().toISOString(),
    configKey: key,
    entries: parsed[key]
  };

  const outPath = getProfilesPath(workspaceRoot);
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(store, null, 2) + "\n", "utf8");
  return outPath;
}

/**
 * Apply a saved profile to targetConfigPath, always writing a .bak backup first.
 */
function applyProfile(workspaceRoot, profileName, targetConfigPath) {
  const store = loadProfiles(workspaceRoot);
  const profile = store.profiles[profileName];
  if (!profile) {
    throw new Error(`Profile not found: ${profileName}`);
  }

  let existing = {};
  if (fs.existsSync(targetConfigPath)) {
    const raw = fs.readFileSync(targetConfigPath, "utf8");
    fs.writeFileSync(`${targetConfigPath}.bak`, raw, "utf8");
    existing = JSON.parse(raw);
  } else {
    fs.mkdirSync(path.dirname(targetConfigPath), { recursive: true });
  }

  const targetKey = existing.servers ? "servers" : existing.mcpServers ? "mcpServers" : profile.configKey || "servers";
  existing[targetKey] = profile.entries;

  fs.writeFileSync(targetConfigPath, JSON.stringify(existing, null, 2) + "\n", "utf8");
  return {
    appliedProfile: profileName,
    targetConfigPath,
    backupPath: `${targetConfigPath}.bak`,
    serverCount: Object.keys(profile.entries || {}).length
  };
}

module.exports = {
  getProfilesPath,
  loadProfiles,
  saveProfile,
  applyProfile
};
