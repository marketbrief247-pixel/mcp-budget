const fs = require("node:fs");
const path = require("node:path");

const POLAR_VALIDATE_URL = "https://api.polar.sh/v1/customer-portal/license-keys/validate";
const DEFAULT_ORGANIZATION_ID = "248284ad-196b-4dc2-9846-21f128d19cc1";
const DEFAULT_CHECKOUT_URL = "https://buy.polar.sh/polar_cl_UVwLQ3fuwancYUbMbybixGiFaXIafwr1Owpii0VbumI?utm_source=ide-ext&utm_medium=license-cta&utm_campaign=mcp-budget";

function getLicensePath(workspaceRoot) {
  return path.join(workspaceRoot, ".mcp-budget", "license.json");
}

function loadSavedLicense(workspaceRoot) {
  const filePath = getLicensePath(workspaceRoot);
  if (!fs.existsSync(filePath)) return null;
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch {
    return null;
  }
}

function saveLicenseState(workspaceRoot, licenseState) {
  const filePath = getLicensePath(workspaceRoot);
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(licenseState, null, 2) + "\n", "utf8");
  return filePath;
}

/**
 * Validate a Pro license key against Polar.sh Customer Portal License Key API.
 */
async function validatePolarLicenseKey(key, options = {}) {
  const trimmed = String(key || "").trim();
  if (!trimmed) {
    return { valid: false, reason: "EMPTY_KEY" };
  }

  const organizationId = options.organizationId || DEFAULT_ORGANIZATION_ID;
  if (organizationId === "PENDING_POLAR_ORG_ID" && !options.fetchFn) {
    return { valid: false, reason: "POLAR_NOT_CONFIGURED" };
  }

  const fetchFn = options.fetchFn || globalThis.fetch;
  try {
    const res = await fetchFn(POLAR_VALIDATE_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        key: trimmed,
        organization_id: organizationId
      })
    });

    if (!res.ok) {
      return { valid: false, status: res.status, reason: "INVALID_OR_NOT_FOUND" };
    }

    const data = await res.json();
    const isActive = data && data.status === "granted";
    return {
      valid: Boolean(isActive),
      status: data ? data.status : "unknown",
      expiresAt: data ? data.expires_at || null : null,
      reason: isActive ? "OK" : "NOT_GRANTED"
    };
  } catch (err) {
    return { valid: false, reason: "NETWORK_ERROR", error: err.message };
  }
}

module.exports = {
  POLAR_VALIDATE_URL,
  DEFAULT_ORGANIZATION_ID,
  DEFAULT_CHECKOUT_URL,
  getLicensePath,
  loadSavedLicense,
  saveLicenseState,
  validatePolarLicenseKey
};
