import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { analyzeWorkspace, formatAuditMarkdown } = require("../src/analyzer.js");
const { saveProfile, applyProfile, loadProfiles } = require("../src/profiles.js");

function makeTempWorkspace() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "mcp-budget-test-"));
}

describe("MCP Budget Analyzer & Profiles", () => {
  it("calculates token and tool footprints and triggers budget warnings", () => {
    const root = makeTempWorkspace();
    try {
      const vscodeDir = path.join(root, ".vscode");
      fs.mkdirSync(vscodeDir, { recursive: true });
      fs.writeFileSync(
        path.join(vscodeDir, "mcp.json"),
        JSON.stringify({
          servers: {
            github: { command: "npx", args: ["-y", "@modelcontextprotocol/server-github"] },
            playwright: { command: "npx", args: ["-y", "@playwright/mcp"] },
            supabase: { command: "npx", args: ["-y", "supabase-mcp"] },
            disabledOne: { command: "npx", args: ["-y", "server-postgres"], disabled: true }
          }
        }),
        "utf8"
      );

      const report = analyzeWorkspace(root, { tokenBudget: 25000, toolWarningLimit: 40 });
      assert.equal(report.activeCount, 3);
      assert.equal(report.disabledCount, 1);
      assert.equal(report.totalTools, 26 + 24 + 22);
      assert.equal(report.totalTokens, 11500 + 9800 + 9200);
      assert.ok(report.warnings.some((w) => w.code === "TOKEN_BUDGET_EXCEEDED"));
      assert.ok(report.warnings.some((w) => w.code === "TOOL_LIMIT_WARNING"));

      const md = formatAuditMarkdown(report);
      assert.match(md, /# MCP Budget Audit/);
      assert.match(md, /github/);
      assert.match(md, /MCP Budget Pro/);
      assert.match(md, /buy\.polar\.sh/);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it("detects uncatalogued servers in .cursor/mcp.json", () => {
    const root = makeTempWorkspace();
    try {
      const cursorDir = path.join(root, ".cursor");
      fs.mkdirSync(cursorDir, { recursive: true });
      fs.writeFileSync(
        path.join(cursorDir, "mcp.json"),
        JSON.stringify({
          mcpServers: {
            "custom-internal-tool": { command: "node", args: ["server.js"] }
          }
        }),
        "utf8"
      );

      const report = analyzeWorkspace(root);
      assert.equal(report.activeCount, 1);
      assert.ok(report.warnings.some((w) => w.code === "UNKNOWN_SERVERS_PRESENT"));
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it("saves profiles and applies them with automatic .bak backup", () => {
    const root = makeTempWorkspace();
    try {
      const vscodeDir = path.join(root, ".vscode");
      fs.mkdirSync(vscodeDir, { recursive: true });
      const mcpPath = path.join(vscodeDir, "mcp.json");

      const minimalConfig = {
        servers: {
          fetch: { command: "uvx", args: ["mcp-server-fetch"] }
        }
      };
      fs.writeFileSync(mcpPath, JSON.stringify(minimalConfig, null, 2), "utf8");
      saveProfile(root, "minimal", mcpPath);

      const heavyConfig = {
        servers: {
          fetch: { command: "uvx", args: ["mcp-server-fetch"] },
          github: { command: "npx", args: ["-y", "server-github"] }
        }
      };
      fs.writeFileSync(mcpPath, JSON.stringify(heavyConfig, null, 2), "utf8");

      const store = loadProfiles(root);
      assert.ok(store.profiles.minimal);

      const res = applyProfile(root, "minimal", mcpPath);
      assert.equal(res.serverCount, 1);
      assert.ok(fs.existsSync(`${mcpPath}.bak`));

      const restored = JSON.parse(fs.readFileSync(mcpPath, "utf8"));
      assert.deepEqual(Object.keys(restored.servers), ["fetch"]);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it("parses JSONC with comments, URLs, and trailing commas and reports cached-prefix tokens", () => {
    const root = makeTempWorkspace();
    try {
      const vscodeDir = path.join(root, ".vscode");
      fs.mkdirSync(vscodeDir, { recursive: true });
      const mcpPath = path.join(vscodeDir, "mcp.json");
      const jsoncText = `{
        // Remote MCP endpoint with https:// inside string must stay intact
        "servers": {
          "github": {
            "command": "npx",
            "args": ["-y", "@modelcontextprotocol/server-github"], /* inline comment */
            "url": "https://example.com/mcp",
          },
        },
      }`;
      fs.writeFileSync(mcpPath, jsoncText, "utf8");

      const report = analyzeWorkspace(root);
      assert.equal(report.parseErrors.length, 0);
      assert.equal(report.activeCount, 1);
      assert.equal(report.cachedBilledTokens, Math.round(report.totalTokens * 0.1));

      const md = formatAuditMarkdown(report);
      assert.match(md, /Estimated resident schema tokens \(context window\)/);
      assert.match(md, /Estimated cached-prefix billed equivalent/);

      saveProfile(root, "jsonc-prof", mcpPath);
      const res = applyProfile(root, "jsonc-prof", mcpPath);
      assert.equal(res.serverCount, 1);
      assert.ok(fs.existsSync(`${mcpPath}.bak`));
      const applied = JSON.parse(fs.readFileSync(mcpPath, "utf8"));
      assert.equal(applied.servers.github.url, "https://example.com/mcp");
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it("formats helpful guidance when no MCP config exists or JSON fails to parse", () => {
    const root = makeTempWorkspace();
    try {
      const emptyReport = analyzeWorkspace(root);
      const emptyMd = formatAuditMarkdown(emptyReport);
      assert.match(emptyMd, /No `\.vscode\/mcp\.json`, `\.cursor\/mcp\.json`, or `mcp\.json` found/);

      const vscodeDir = path.join(root, ".vscode");
      fs.mkdirSync(vscodeDir, { recursive: true });
      fs.writeFileSync(path.join(vscodeDir, "mcp.json"), "{ invalid json", "utf8");
      const brokenReport = analyzeWorkspace(root);
      assert.equal(brokenReport.parseErrors.length, 1);
      const brokenMd = formatAuditMarkdown(brokenReport);
      assert.match(brokenMd, /## Config Parse Errors/);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it("computes personalized stack savings preview and renders it in audit markdown", () => {
    const root = makeTempWorkspace();
    try {
      fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ dependencies: { next: "15.0.0" } }), "utf8");
      const vscodeDir = path.join(root, ".vscode");
      fs.mkdirSync(vscodeDir, { recursive: true });
      fs.writeFileSync(
        path.join(vscodeDir, "mcp.json"),
        JSON.stringify({
          servers: {
            context7: { command: "npx", args: ["-y", "@upstash/context7-mcp"] },
            playwright: { command: "npx", args: ["-y", "@playwright/mcp"] },
            supabase: { command: "npx", args: ["-y", "supabase-mcp"] }
          }
        }),
        "utf8"
      );

      const report = analyzeWorkspace(root);
      assert.ok(report.savingsPreview.signals.includes("package.json"));
      assert.deepEqual(report.savingsPreview.excessServerNames, ["playwright", "supabase"]);
      assert.equal(report.savingsPreview.savableTokens, 9800 + 9200);
      assert.equal(report.savingsPreview.savableTools, 24 + 22);
      assert.equal(
        report.savingsPreview.savablePct,
        Math.round(((9800 + 9200) / report.totalTokens) * 100)
      );

      const md = formatAuditMarkdown(report);
      assert.match(md, /Personalized Savings Preview/);
      assert.match(md, /playwright, supabase/);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it("discovers user-global Cursor MCP configs when includeUserGlobal is enabled", () => {
    const root = makeTempWorkspace();
    const fakeHome = makeTempWorkspace();
    try {
      const globalCursorDir = path.join(fakeHome, ".cursor");
      fs.mkdirSync(globalCursorDir, { recursive: true });
      fs.writeFileSync(
        path.join(globalCursorDir, "mcp.json"),
        JSON.stringify({
          mcpServers: {
            github: { command: "npx", args: ["-y", "@modelcontextprotocol/server-github"] },
            playwright: { command: "npx", args: ["-y", "@playwright/mcp"] }
          }
        }),
        "utf8"
      );

      const isolatedReport = analyzeWorkspace(root, { includeUserGlobal: false, userHomeDir: fakeHome });
      assert.equal(isolatedReport.activeCount, 0);

      const globalReport = analyzeWorkspace(root, { includeUserGlobal: true, userHomeDir: fakeHome });
      assert.equal(globalReport.activeCount, 2);
      assert.equal(globalReport.servers[0].sourceKind, "cursor-global");

      const globalPath = globalReport.configFiles[0];
      saveProfile(root, "global-baseline", globalPath);
      const applied = applyProfile(root, "global-baseline", globalPath);
      assert.equal(applied.serverCount, 2);
      assert.ok(fs.existsSync(`${globalPath}.bak`));
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
      fs.rmSync(fakeHome, { recursive: true, force: true });
    }
  });

  it("matches remote catalogued MCP servers by URL (genesis-x402-gateway)", () => {
    const root = makeTempWorkspace();
    try {
      const vscodeDir = path.join(root, ".vscode");
      fs.mkdirSync(vscodeDir, { recursive: true });
      fs.writeFileSync(
        path.join(vscodeDir, "mcp.json"),
        JSON.stringify({
          servers: {
            paymentsGateway: { url: "https://genesis-x402-edge.dextermos-485.workers.dev/mcp" }
          }
        }),
        "utf8"
      );

      const report = analyzeWorkspace(root);
      assert.equal(report.activeCount, 1);
      assert.equal(report.servers[0].known, true);
      assert.equal(report.servers[0].matchedId, "genesis-x402-gateway");
      assert.equal(report.totalTools, 19);
      assert.equal(report.totalTokens, 4100);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
