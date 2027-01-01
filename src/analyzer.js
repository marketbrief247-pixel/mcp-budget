const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { parseJsonc } = require("./jsonc");
const { detectWorkspaceStack } = require("./pro-rules");

const DEFAULT_FOOTPRINTS_PATH = path.join(__dirname, "..", "data", "known-mcp-footprints.json");

/**
 * Load known MCP server footprint database.
 */
function loadFootprints(footprintsPath = DEFAULT_FOOTPRINTS_PATH) {
  const raw = fs.readFileSync(footprintsPath, "utf8");
  return JSON.parse(raw);
}

/**
 * Discover candidate MCP configuration files under a workspace root (and optionally user-global Cursor/VS Code configs).
 */
function discoverConfigFiles(workspaceRoot, options = {}) {
  const candidates = [
    { kind: "vscode", filePath: path.join(workspaceRoot, ".vscode", "mcp.json") },
    { kind: "cursor", filePath: path.join(workspaceRoot, ".cursor", "mcp.json") },
    { kind: "root", filePath: path.join(workspaceRoot, "mcp.json") }
  ];
  if (options.includeUserGlobal) {
    const homeDir = options.userHomeDir || os.homedir();
    if (homeDir) {
      candidates.push(
        { kind: "cursor-global", filePath: path.join(homeDir, ".cursor", "mcp.json") },
        { kind: "vscode-global", filePath: path.join(homeDir, ".vscode", "mcp.json") }
      );
    }
  }
  const seen = new Set();
  return candidates.filter((c) => {
    const resolved = path.resolve(c.filePath);
    if (seen.has(resolved) || !fs.existsSync(c.filePath)) return false;
    seen.add(resolved);
    return true;
  });
}

/**
 * Extract normalized server map from VS Code (`servers`) or Cursor (`mcpServers`) config JSON.
 */
function extractServerEntries(parsed) {
  if (!parsed || typeof parsed !== "object") return {};
  if (parsed.servers && typeof parsed.servers === "object") {
    return parsed.servers;
  }
  if (parsed.mcpServers && typeof parsed.mcpServers === "object") {
    return parsed.mcpServers;
  }
  return {};
}

/**
 * Match a configured MCP server name/command/args against known footprints.
 */
function estimateServerFootprint(name, config, footprints) {
  const haystack = [
    name,
    config && config.command ? String(config.command) : "",
    Array.isArray(config && config.args) ? config.args.join(" ") : "",
    config && config.url ? String(config.url) : ""
  ]
    .join(" ")
    .toLowerCase();

  const catalog = footprints.servers || {};
  for (const [id, meta] of Object.entries(catalog)) {
    const keywords = Array.isArray(meta.keywords) ? meta.keywords : [id];
    if (keywords.some((kw) => haystack.includes(kw.toLowerCase()))) {
      return {
        matchedId: id,
        known: true,
        estimatedTools: meta.estimated_tools,
        estimatedTokens: meta.estimated_tokens,
        category: meta.category || "other"
      };
    }
  }

  const fallback = footprints.default_unknown_server || { estimated_tools: 10, estimated_tokens: 4200 };
  return {
    matchedId: null,
    known: false,
    estimatedTools: fallback.estimated_tools,
    estimatedTokens: fallback.estimated_tokens,
    category: "unknown"
  };
}

/**
 * Analyze one or more MCP config files in a workspace and compute budget warnings.
 */
function analyzeWorkspace(workspaceRoot, options = {}) {
  const tokenBudget = typeof options.tokenBudget === "number" ? options.tokenBudget : 25000;
  const toolWarningLimit = typeof options.toolWarningLimit === "number" ? options.toolWarningLimit : 40;
  const vscodeHardCap = 128;
  const footprints = loadFootprints(options.footprintsPath);

  const configFiles = discoverConfigFiles(workspaceRoot, {
    includeUserGlobal: Boolean(options.includeUserGlobal),
    userHomeDir: options.userHomeDir
  });
  const servers = [];
  const parseErrors = [];

  for (const entry of configFiles) {
    try {
      const raw = fs.readFileSync(entry.filePath, "utf8");
      const parsed = parseJsonc(raw);
      const map = extractServerEntries(parsed);
      for (const [serverName, serverConfig] of Object.entries(map)) {
        const disabled = Boolean(serverConfig && serverConfig.disabled === true);
        const footprint = estimateServerFootprint(serverName, serverConfig, footprints);
        servers.push({
          name: serverName,
          sourceKind: entry.kind,
          sourceFile: entry.filePath,
          disabled,
          ...footprint
        });
      }
    } catch (err) {
      parseErrors.push({ filePath: entry.filePath, message: err.message });
    }
  }

  const activeServers = servers.filter((s) => !s.disabled);
  const totalTools = activeServers.reduce((sum, s) => sum + s.estimatedTools, 0);
  const totalTokens = activeServers.reduce((sum, s) => sum + s.estimatedTokens, 0);
  const cachedBilledTokens = Math.round(totalTokens * 0.1);
  const unknownActive = activeServers.filter((s) => !s.known);

  const stackRec = detectWorkspaceStack(workspaceRoot);
  const recSet = new Set(stackRec.recommendedServers || []);
  const excessServers = activeServers.filter((s) => s.matchedId && !recSet.has(s.matchedId));
  const savableTokens = excessServers.reduce((sum, s) => sum + s.estimatedTokens, 0);
  const savableTools = excessServers.reduce((sum, s) => sum + s.estimatedTools, 0);
  const savablePct = totalTokens > 0 ? Math.round((savableTokens / totalTokens) * 100) : 0;
  // Conservative monthly API cost estimate: 2,200 turns/mo (100 turns x 22 workdays)
  // Cached prefix (~0.1x) at $0.30/1M vs uncached at $3.00/1M input tokens.
  const estMonthlyCachedUsd = Number(((savableTokens * 2200) / 1_000_000 * 0.3).toFixed(2));
  const estMonthlyUncachedUsd = Number(((savableTokens * 2200) / 1_000_000 * 3.0).toFixed(2));
  const savingsPreview = {
    signals: stackRec.signals || [],
    excessServerNames: excessServers.map((s) => s.name),
    savableTokens,
    savableTools,
    savablePct,
    estMonthlyCachedUsd,
    estMonthlyUncachedUsd
  };

  const warnings = [];
  if (totalTokens > tokenBudget) {
    warnings.push({
      code: "TOKEN_BUDGET_EXCEEDED",
      message: `Estimated MCP overhead (${totalTokens.toLocaleString()} tokens) exceeds budget (${tokenBudget.toLocaleString()} tokens).`
    });
  }
  if (totalTools > vscodeHardCap) {
    warnings.push({
      code: "VSCODE_HARD_CAP_EXCEEDED",
      message: `Estimated active tools (${totalTools}) exceed VS Code Copilot hard cap (${vscodeHardCap}).`
    });
  } else if (totalTools > toolWarningLimit) {
    warnings.push({
      code: "TOOL_LIMIT_WARNING",
      message: `Estimated active tools (${totalTools}) exceed warning threshold (${toolWarningLimit}; Cursor soft cap ~40).`
    });
  }
  if (unknownActive.length > 0) {
    warnings.push({
      code: "UNKNOWN_SERVERS_PRESENT",
      message: `${unknownActive.length} uncatalogued MCP server(s) detected: ${unknownActive.map((s) => s.name).join(", ")}.`
    });
  }

  return {
    workspaceRoot,
    configFiles: configFiles.map((c) => c.filePath),
    parseErrors,
    servers,
    activeCount: activeServers.length,
    disabledCount: servers.length - activeServers.length,
    totalTools,
    totalTokens,
    cachedBilledTokens,
    tokenBudget,
    toolWarningLimit,
    savingsPreview,
    warnings
  };
}

/**
 * Format an analysis report as readable Markdown for the VS Code output channel.
 */
function formatAuditMarkdown(report) {
  const lines = [
    "# MCP Budget Audit",
    "",
    `- Active servers: **${report.activeCount}** (disabled: ${report.disabledCount})`,
    `- Estimated tools: **${report.totalTools}** (warning limit: ${report.toolWarningLimit})`,
    `- Estimated resident schema tokens (context window): **~${report.totalTokens.toLocaleString()}** (budget: ${report.tokenBudget.toLocaleString()})`,
    `- Estimated cached-prefix billed equivalent (~0.1x cache hit): **~${(report.cachedBilledTokens ?? Math.round(report.totalTokens * 0.1)).toLocaleString()}**`,
    ""
  ];

  if (report.parseErrors && report.parseErrors.length > 0) {
    lines.push("## Config Parse Errors", "");
    for (const err of report.parseErrors) {
      lines.push(`- \`${err.filePath}\`: ${err.message}`);
    }
    lines.push("");
  }

  if (report.warnings.length > 0) {
    lines.push("## Warnings", "");
    for (const w of report.warnings) {
      lines.push(`- **[${w.code}]** ${w.message}`);
    }
    lines.push("");
  }

  lines.push("## Servers", "");
  if (report.servers.length === 0) {
    lines.push(
      report.configFiles.length === 0
        ? "No `.vscode/mcp.json`, `.cursor/mcp.json`, or `mcp.json` found in this workspace (or user-global `~/.cursor/mcp.json`)."
        : "No MCP servers configured in discovered config file(s)."
    );
  } else {
    lines.push("| Server | Source | Status | Est. Tools | Est. Tokens |", "|---|---|---|---:|---:|");
    for (const s of report.servers) {
      lines.push(
        `| ${s.name} | ${s.sourceKind} | ${s.disabled ? "disabled" : "active"} | ${s.estimatedTools} | ~${s.estimatedTokens.toLocaleString()} |`
      );
    }
  }
  lines.push(
    "",
    "> **Notes**:",
    "> - Per-server tool footprint matters as much as total tool count when models select among active tools.",
    "> - Non-English tool descriptions (e.g., Japanese or Korean) can consume 2-3x more tokens than English `chars/4` estimates.",
    "> - After switching profiles, reload the editor window so your MCP client restarts with the updated server list.",
    "",
    "## Next Steps",
    report.warnings.length > 0
      ? "- **Trim context overhead (Free)**: Run `MCP Budget: Save Current Config as Profile` and `MCP Budget: Switch Profile` to keep only the servers needed for your current task."
      : "- **Save your baseline (Free)**: Run `MCP Budget: Save Current Config as Profile` to snapshot this lean setup before adding more servers.",
    ...(report.savingsPreview && report.savingsPreview.savableTokens > 0
      ? [
          `- **Personalized Savings Preview**: Based on your workspace (${report.savingsPreview.signals.length > 0 ? report.savingsPreview.signals.join(", ") : "default stack"}), disabling ${report.savingsPreview.excessServerNames.length} non-stack server(s) (${report.savingsPreview.excessServerNames.join(", ")}) could save **~${report.savingsPreview.savableTokens.toLocaleString()} tokens/turn (-${report.savingsPreview.savablePct}%)** and **${report.savingsPreview.savableTools} tools** — est. **~$${report.savingsPreview.estMonthlyCachedUsd.toFixed(2)}/mo** cached (~0.1x) to **~$${report.savingsPreview.estMonthlyUncachedUsd.toFixed(2)}/mo** uncached (@ 2,200 turns/mo, $3/1M input).`
        ]
      : []),
    "- **MCP Budget Pro ($9 Launch · reg. $19 one-time)**: Unlock `MCP Budget Pro: Recommend Stack Profile`, `MCP Budget Pro: Export Sanitized Team Profiles`, and headless PR budget gates (`npx github:marketbrief247-pixel/mcp-budget --root . --max-tokens 25000 --max-tools 40`). Upgrade: https://buy.polar.sh/polar_cl_UVwLQ3fuwancYUbMbybixGiFaXIafwr1Owpii0VbumI?utm_source=ide-ext&utm_medium=audit-report&utm_campaign=mcp-budget"
  );
  return lines.join("\n");
}

module.exports = {
  loadFootprints,
  discoverConfigFiles,
  extractServerEntries,
  estimateServerFootprint,
  analyzeWorkspace,
  formatAuditMarkdown
};
