import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { validatePolarLicenseKey, saveLicenseState, loadSavedLicense } = require("../src/license.js");
const {
  detectWorkspaceStack,
  sanitizeServerConfig,
  exportSanitizedTeamProfiles,
  buildLeanProfileFromConfig,
  generateCiWorkflowYaml
} = require("../src/pro-rules.js");
const { saveProfile, toggleServerDisabled } = require("../src/profiles.js");
const { renderDashboardHtml } = require("../src/webview.js");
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

  it("toggles server disabled state, builds stack-lean profile, generates CI YAML, and renders Webview HTML", () => {
    const tmp = makeTempDir();
    try {
      fs.writeFileSync(path.join(tmp, "package.json"), JSON.stringify({ dependencies: { next: "15.0.0" } }), "utf8");
      fs.mkdirSync(path.join(tmp, ".vscode"), { recursive: true });
      const mcpPath = path.join(tmp, ".vscode", "mcp.json");
      fs.writeFileSync(
        mcpPath,
        JSON.stringify({
          servers: {
            context7: { command: "npx", args: ["-y", "@upstash/context7-mcp"] },
            playwright: { command: "npx", args: ["-y", "@playwright/mcp"] }
          }
        }),
        "utf8"
      );

      const t1 = toggleServerDisabled(mcpPath, "playwright");
      assert.equal(t1.disabled, true);
      assert.ok(fs.existsSync(`${mcpPath}.bak`));

      const built = buildLeanProfileFromConfig(tmp, mcpPath, "stack-lean");
      assert.deepEqual(built.keptServers, ["context7"]);
      assert.deepEqual(built.removedServers, ["playwright"]);

      const ciYaml = generateCiWorkflowYaml(25000, 40);
      assert.match(ciYaml, /MCP Budget Check/);
      assert.match(ciYaml, /25000 tok \/ 40 tools/);

      const html = renderDashboardHtml(
        {
          activeCount: 1,
          disabledCount: 1,
          totalTools: 4,
          totalTokens: 1600,
          cachedBilledTokens: 160,
          tokenBudget: 25000,
          toolWarningLimit: 40,
          warnings: [],
          savingsPreview: { signals: ["package.json"], excessServerNames: ["playwright"], savableTokens: 9800, savableTools: 24, savablePct: 86 },
          servers: [
            { name: "context7", sourceKind: "vscode", sourceFile: mcpPath, disabled: false, known: true, estimatedTools: 4, estimatedTokens: 1600 }
          ]
        },
        { isPro: false, checkoutUrl: "https://buy.polar.sh/test", savedProfiles: ["stack-lean"] }
      );
      assert.match(html, /MCP Budget Dashboard/);
      assert.match(html, /Trim ~9,800 tokens\/turn \(-86%\) in 1 click — MCP Budget Pro \(\$9 Launch · reg\. \$19\)/);
      assert.match(html, /Upgrade to Pro \(\$9\)/);
      assert.match(html, /Personalized Stack Savings/);
      assert.match(html, /<a href="https:\/\/buy\.polar\.sh\/test">Pro checkout<\/a>/);

      const budgetExceededHtml = renderDashboardHtml(
        {
          activeCount: 3,
          disabledCount: 0,
          totalTools: 52,
          totalTokens: 31000,
          cachedBilledTokens: 3100,
          tokenBudget: 25000,
          toolWarningLimit: 40,
          warnings: [{ code: "TOKEN_BUDGET_EXCEEDED", message: "Exceeded" }],
          servers: []
        },
        { isPro: false, checkoutUrl: "https://buy.polar.sh/test", savedProfiles: [] }
      );
      assert.match(budgetExceededHtml, /Budget Exceeded \(~31,000 tokens \/ 52 tools\) — Automate Fixes with Pro \(\$9 Launch · reg\. \$19\)/);

      const proHtml = renderDashboardHtml(
        {
          activeCount: 1,
          disabledCount: 0,
          totalTools: 4,
          totalTokens: 1600,
          cachedBilledTokens: 160,
          tokenBudget: 25000,
          toolWarningLimit: 40,
          warnings: [],
          servers: []
        },
        { isPro: true, checkoutUrl: "https://buy.polar.sh/test", savedProfiles: [] }
      );
      assert.match(proHtml, /PRO ACTIVE/);
      assert.doesNotMatch(proHtml, /Pro checkout/);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("generated CI workflow script parses JSONC configs containing https URLs and comments", () => {
    const tmp = makeTempDir();
    try {
      fs.mkdirSync(path.join(tmp, ".cursor"), { recursive: true });
      fs.writeFileSync(
        path.join(tmp, ".cursor", "mcp.json"),
        `{
          // Remote SSE server URL must not be truncated by comment stripping
          "mcpServers": {
            "remote-docs": { "url": "https://mcp.example.com/sse" },
            "local-git": { "command": "npx", "args": ["-y", "mcp-git"], "disabled": true, }, /* trailing comma */
          }
        }`,
        "utf8"
      );

      const yaml = generateCiWorkflowYaml(25000, 40);
      const match = yaml.match(/node -e '([\s\S]*?)'\n/);
      assert.ok(match, "expected inline node -e script in CI workflow YAML");
      const out = execFileSync(process.execPath, ["-e", match[1]], { cwd: tmp, encoding: "utf8" });
      assert.match(out, /activeServers:\s*1/);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});
