const fs = require("node:fs");
const path = require("node:path");
const { parseJsonc } = require("./jsonc");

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

const SLEEP_BUFFER = new Int32Array(new SharedArrayBuffer(4));

/**
 * Write a file via same-directory temp file + rename with Windows handle-lock retry.
 */
function writeFileAtomicWithRetry(filePath, content, maxRetries = 5) {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });
  const tmpPath = `${filePath}.tmp.${process.pid}.${Date.now()}`;
  fs.writeFileSync(tmpPath, content, "utf8");

  const retryCodes = new Set(["EBUSY", "EPERM", "EACCES"]);
  for (let attempt = 0; attempt < maxRetries; attempt += 1) {
    try {
      fs.renameSync(tmpPath, filePath);
      return;
    } catch (err) {
      if (retryCodes.has(err.code) && attempt < maxRetries - 1) {
        Atomics.wait(SLEEP_BUFFER, 0, 0, 50);
        continue;
      }
      break;
    }
  }

  try {
    fs.writeFileSync(filePath, content, "utf8");
  } finally {
    try {
      if (fs.existsSync(tmpPath)) {
        fs.unlinkSync(tmpPath);
      }
    } catch {
      // ignore cleanup error
    }
  }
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

  const parsed = parseJsonc(fs.readFileSync(targetConfigPath, "utf8"));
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
    existing = parseJsonc(raw);
  } else {
    fs.mkdirSync(path.dirname(targetConfigPath), { recursive: true });
  }

  const targetKey = existing.servers ? "servers" : existing.mcpServers ? "mcpServers" : profile.configKey || "servers";
  existing[targetKey] = profile.entries;

  writeFileAtomicWithRetry(targetConfigPath, JSON.stringify(existing, null, 2) + "\n");
  return {
    appliedProfile: profileName,
    targetConfigPath,
    backupPath: `${targetConfigPath}.bak`,
    serverCount: Object.keys(profile.entries || {}).length
  };
}

/**
 * Toggle a single server's `disabled` flag inside targetConfigPath with .bak backup & atomic write.
 */
function toggleServerDisabled(targetConfigPath, serverName) {
  if (!fs.existsSync(targetConfigPath)) {
    throw new Error(`Target MCP config not found: ${targetConfigPath}`);
  }
  const raw = fs.readFileSync(targetConfigPath, "utf8");
  fs.writeFileSync(`${targetConfigPath}.bak`, raw, "utf8");
  const parsed = parseJsonc(raw);
  const key = parsed.servers ? "servers" : parsed.mcpServers ? "mcpServers" : null;
  if (!key || !parsed[key][serverName]) {
    throw new Error(`Server '${serverName}' not found in ${targetConfigPath}`);
  }

  const nextDisabled = !Boolean(parsed[key][serverName].disabled === true);
  if (nextDisabled) {
    parsed[key][serverName].disabled = true;
  } else {
    delete parsed[key][serverName].disabled;
  }

  writeFileAtomicWithRetry(targetConfigPath, JSON.stringify(parsed, null, 2) + "\n");
  return {
    serverName,
    disabled: nextDisabled,
    targetConfigPath,
    backupPath: `${targetConfigPath}.bak`
  };
}

module.exports = {
  getProfilesPath,
  loadProfiles,
  saveProfile,
  applyProfile,
  toggleServerDisabled,
  writeFileAtomicWithRetry
};
