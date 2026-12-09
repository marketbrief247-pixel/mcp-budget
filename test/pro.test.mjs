import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { validatePolarLicenseKey, saveLicenseState, loadSavedLicense } = require("../src/license.js");
const { detectWorkspaceStack, sanitizeServerConfig, exportSanitizedTeamProfiles } = require("../src/pro-rules.js");
const { saveProfile } = require("../src/profiles.js");
const { runCli } = require("../bin/mcp-budget-cli.js");

function makeTempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "mcp-budget-pro-"));
}

describe("MCP Budget Pro Features", () => {
  it("validates Polar.sh license keys and saves local activation state", async () => {
    const tmp = makeTempDir();
    try {
      const okRes = await validatePolarLicenseKey("PRO-TEST-KEY-123", {
        organizationId: "org_123",
        fetchFn: async (url, init) => {
          assert.match(url, /api\.polar\.sh/);
          const body = JSON.parse(init.body);
          assert.equal(body.key, "PRO-TEST-KEY-123");
          assert.equal(body.organization_id, "org_123");
          return { ok: true, status: 200, json: async () => ({ status: "granted", expires_at: null }) };
        }
      });
      assert.equal(okRes.valid, true);

      saveLicenseState(tmp, { active: true, checkedAt: "2026-12-09T00:00:00Z" });
      const loaded = loadSavedLicense(tmp);
      assert.equal(loaded.active, true);

      const badRes = await validatePolarLicenseKey("INVALID-KEY", {
        organizationId: "org_123",
        fetchFn: async () => ({ ok: false, status: 404 })
      });
      assert.equal(badRes.valid, false);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("detects workspace stack and recommends matching lean MCP servers", () => {
    const tmp = makeTempDir();
    try {
      fs.mkdirSync(path.join(tmp, ".git"));
      fs.mkdirSync(path.join(tmp, "supabase"));
      fs.writeFileSync(
        path.join(tmp, "package.json"),
        JSON.stringify({ dependencies: { next: "15.0.0", stripe: "17.0.0" }, devDependencies: { "@playwright/test": "1.50.0" } }),
        "utf8"
      );

      const res = detectWorkspaceStack(tmp);
      assert.ok(res.recommendedServers.includes("github"));
      assert.ok(res.recommendedServers.includes("supabase"));
      assert.ok(res.recommendedServers.includes("playwright"));
      assert.ok(res.recommendedServers.includes("stripe"));
      assert.ok(res.recommendedServers.includes("context7"));
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("strips env secrets and auth headers during team profile export", () => {
    const tmp = makeTempDir();
    try {
      fs.mkdirSync(path.join(tmp, ".vscode"), { recursive: true });
      const mcpPath = path.join(tmp, ".vscode", "mcp.json");
      fs.writeFileSync(
        mcpPath,
        JSON.stringify({
          servers: {
            github: {
              command: "npx",
              args: ["-y", "server-github", "--token", "secret_abc_123"],
              env: { GITHUB_PERSONAL_ACCESS_TOKEN: "ghp_dummy_secret_value" },
              headers: { Authorization: "Bearer secret_token" }
            }
          }
        }),
        "utf8"
      );
      saveProfile(tmp, "team-dev", mcpPath);

      const exported = exportSanitizedTeamProfiles(tmp);
      const gh = exported.profiles["team-dev"].entries.github;
      assert.equal(gh.env.GITHUB_PERSONAL_ACCESS_TOKEN, "<SET_GITHUB_PERSONAL_ACCESS_TOKEN>");
      assert.equal(gh.headers.Authorization, "<REDACTED_HEADER>");
      assert.equal(gh.args[3], "<REDACTED_ARG>");

      const raw = sanitizeServerConfig({ env: { DB_PASS: "hunter2" } });
      assert.equal(raw.env.DB_PASS, "<SET_DB_PASS>");
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("runs headless CLI and exits 0 under budget or 1 over budget", () => {
    const tmp = makeTempDir();
    try {
      fs.mkdirSync(path.join(tmp, ".vscode"), { recursive: true });
      fs.writeFileSync(
        path.join(tmp, ".vscode", "mcp.json"),
        JSON.stringify({
          servers: {
            github: { command: "npx", args: ["-y", "server-github"] },
            playwright: { command: "npx", args: ["-y", "@playwright/mcp"] },
            supabase: { command: "npx", args: ["-y", "supabase-mcp"] }
          }
        }),
        "utf8"
      );

      const failCode = runCli(["--root", tmp, "--max-tokens", "25000", "--max-tools", "40"]);
      assert.equal(failCode, 1);

      const passCode = runCli(["--root", tmp, "--max-tokens", "50000", "--max-tools", "100"]);
      assert.equal(passCode, 0);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});
