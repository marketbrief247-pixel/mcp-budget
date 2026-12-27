const vscode = require("vscode");
const fs = require("node:fs");
const path = require("node:path");
const { analyzeWorkspace, discoverConfigFiles, formatAuditMarkdown } = require("./src/analyzer");
const { loadProfiles, saveProfile, applyProfile, toggleServerDisabled } = require("./src/profiles");
const { DEFAULT_CHECKOUT_URL, loadSavedLicense, saveLicenseState, validatePolarLicenseKey } = require("./src/license");
const {
  detectWorkspaceStack,
  exportSanitizedTeamProfiles,
  buildLeanProfileFromConfig,
  generateCiWorkflowYaml
} = require("./src/pro-rules");
const { renderDashboardHtml } = require("./src/webview");

let statusBarItem;
let outputChannel;
let dashboardPanel;
let nudgedThisSession = false;

function getWorkspaceRoot() {
  const folders = vscode.workspace.workspaceFolders;
  return folders && folders.length > 0 ? folders[0].uri.fsPath : null;
}

function getDiscoveryOptions() {
  return { includeUserGlobal: true };
}

async function selectTargetConfig(root, placeHolder) {
  const configs = discoverConfigFiles(root, getDiscoveryOptions());
  if (configs.length === 0) return { found: false, config: null };
  if (configs.length === 1) return { found: true, config: configs[0] };
  const picked = await vscode.window.showQuickPick(
    configs.map((c) => ({ label: c.kind, description: c.filePath, config: c })),
    { placeHolder }
  );
  return { found: true, config: picked ? picked.config : null };
}

function getSettings() {
  const cfg = vscode.workspace.getConfiguration("mcpBudget");
  return {
    tokenBudget: cfg.get("tokenBudget", 25000),
    toolWarningLimit: cfg.get("toolWarningLimit", 40),
    ...getDiscoveryOptions()
  };
}

function refreshStatusBar() {
  const root = getWorkspaceRoot();
  if (!root || !statusBarItem) return null;

  const report = analyzeWorkspace(root, getSettings());
  const kTok = (report.totalTokens / 1000).toFixed(1);
  const icon = report.warnings.length > 0 ? "$(warning)" : "$(pulse)";
  statusBarItem.text = `${icon} MCP: ${report.activeCount} (${report.totalTools} tools / ~${kTok}k tok)`;
  statusBarItem.tooltip = report.warnings.length > 0
    ? report.warnings.map((w) => w.message).join("\n")
    : "MCP context footprint is within budget. Click to inspect audit.";
  statusBarItem.show();
  return report;
}

function maybeNudgeOverBudget(root, report) {
  if (!root || !report || nudgedThisSession || !report.warnings || report.warnings.length === 0) return;
  const savedLic = loadSavedLicense(root);
  if (savedLic && savedLic.active) return;

  nudgedThisSession = true;
  const msg =
    report.savingsPreview && report.savingsPreview.savableTokens > 0
      ? `MCP Budget: You could trim ~${report.savingsPreview.savableTokens.toLocaleString()} tokens/turn (-${report.savingsPreview.savablePct}%) by disabling ${report.savingsPreview.excessServerNames.length} unused server(s).`
      : `MCP Budget: Active MCP schemas use ~${report.totalTokens.toLocaleString()} tokens/turn (${report.totalTools} tools).`;
  vscode.window
    .showInformationMessage(msg, "Open Dashboard", "Save Profile (Free)", "Auto-Trim with Pro ($9)")
    .then((choice) => {
      if (choice === "Open Dashboard") {
        vscode.commands.executeCommand("mcpBudget.openDashboard");
      } else if (choice === "Save Profile (Free)") {
        vscode.commands.executeCommand("mcpBudget.saveCurrentProfile");
      } else if (choice === "Auto-Trim with Pro ($9)") {
        vscode.env.openExternal(vscode.Uri.parse(DEFAULT_CHECKOUT_URL));
      }
    });
}

function activate(context) {
  outputChannel = vscode.window.createOutputChannel("MCP Budget");
  statusBarItem = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 100);
  statusBarItem.command = "mcpBudget.openDashboard";

  function updateDashboardPanel(root) {
    if (!dashboardPanel || !root) return;
    const report = analyzeWorkspace(root, getSettings());
    const saved = loadSavedLicense(root);
    const profilesStore = loadProfiles(root);
    dashboardPanel.webview.html = renderDashboardHtml(report, {
      isPro: Boolean(saved && saved.active),
      checkoutUrl: DEFAULT_CHECKOUT_URL,
      savedProfiles: Object.keys(profilesStore.profiles || {})
    });
  }

  const showAuditCmd = vscode.commands.registerCommand("mcpBudget.showAudit", () => {
    const root = getWorkspaceRoot();
    if (!root) {
      vscode.window.showInformationMessage("Open a workspace folder to audit MCP configs.");
      return;
    }
    const report = analyzeWorkspace(root, getSettings());
    outputChannel.clear();
    outputChannel.appendLine(formatAuditMarkdown(report));
    outputChannel.show(true);
    refreshStatusBar();
    maybeNudgeOverBudget(root, report);
  });

  const saveProfileCmd = vscode.commands.registerCommand("mcpBudget.saveCurrentProfile", async () => {
    const root = getWorkspaceRoot();
    if (!root) return;
    const selection = await selectTargetConfig(root, "Select which MCP config to save as a profile");
    if (!selection.found) {
      vscode.window.showWarningMessage("No .vscode/mcp.json, .cursor/mcp.json, or ~/.cursor/mcp.json found.");
      return;
    }
    if (!selection.config) return;
    const name = await vscode.window.showInputBox({
      prompt: "Profile name (e.g. frontend-min, db-debug, docs)",
      placeHolder: "frontend-min"
    });
    if (!name) return;
    saveProfile(root, name.trim(), selection.config.filePath);
    vscode.window.showInformationMessage(`Saved MCP profile '${name.trim()}'.`);
  });

  const switchProfileCmd = vscode.commands.registerCommand("mcpBudget.switchProfile", async () => {
    const root = getWorkspaceRoot();
    if (!root) return;
    const store = loadProfiles(root);
    const names = Object.keys(store.profiles || {});
    if (names.length === 0) {
      vscode.window.showInformationMessage("No saved MCP profiles yet. Run 'MCP Budget: Save Current Config as Profile' first.");
      return;
    }
    const picked = await vscode.window.showQuickPick(names, {
      placeHolder: "Select an MCP profile to apply (creates .bak backup)"
    });
    if (!picked) return;
    const selection = await selectTargetConfig(root, "Select which MCP config file to update");
    if (!selection.found) {
      vscode.window.showWarningMessage("No .vscode/mcp.json, .cursor/mcp.json, or ~/.cursor/mcp.json found.");
      return;
    }
    if (!selection.config) return;
    const res = applyProfile(root, picked, selection.config.filePath);
    refreshStatusBar();
    const action = await vscode.window.showInformationMessage(
      `Switched MCP profile to '${res.appliedProfile}' (${res.serverCount} servers). Reload window so the MCP client applies the change.`,
      "Reload Window"
    );
    if (action === "Reload Window") {
      await vscode.commands.executeCommand("workbench.action.reloadWindow");
    }
  });

  const watcher = vscode.workspace.createFileSystemWatcher("**/{.vscode,.cursor}/mcp.json");
  watcher.onDidChange(refreshStatusBar);
  watcher.onDidCreate(refreshStatusBar);
  watcher.onDidDelete(refreshStatusBar);

  async function ensureProActive(root) {
    const saved = loadSavedLicense(root);
    if (saved && saved.active) return true;
    const action = await vscode.window.showInformationMessage(
      "This feature requires an MCP Budget Pro license key ($9 Launch · reg. $19 one-time).",
      "Enter License Key",
      "Get Pro License"
    );
    if (action === "Get Pro License") {
      vscode.env.openExternal(vscode.Uri.parse(DEFAULT_CHECKOUT_URL));
      return false;
    }
    if (action === "Enter License Key") {
      await vscode.commands.executeCommand("mcpBudget.activatePro");
      const recheck = loadSavedLicense(root);
      return Boolean(recheck && recheck.active);
    }
    return false;
  }

  const activateProCmd = vscode.commands.registerCommand("mcpBudget.activatePro", async () => {
    const root = getWorkspaceRoot();
    if (!root) return;
    const key = await vscode.window.showInputBox({
      prompt: "Enter your Polar.sh MCP Budget Pro license key",
      password: true,
      ignoreFocusOut: true
    });
    if (!key) return;
    const res = await validatePolarLicenseKey(key);
    if (res.valid) {
      saveLicenseState(root, { active: true, status: res.status, activatedAt: new Date().toISOString() });
      updateDashboardPanel(root);
      vscode.window.showInformationMessage("MCP Budget Pro license activated!");
    } else {
      vscode.window.showErrorMessage(`License activation failed (${res.reason}).`);
    }
  });

  const recommendStackCmd = vscode.commands.registerCommand("mcpBudget.recommendStackProfile", async () => {
    const root = getWorkspaceRoot();
    if (!root) return;
    if (!(await ensureProActive(root))) return;
    const selection = await selectTargetConfig(root, "Select which MCP config to generate 'stack-lean' from");
    if (selection.found) {
      if (!selection.config) return;
      const built = buildLeanProfileFromConfig(root, selection.config.filePath, "stack-lean");
      updateDashboardPanel(root);
      const choice = await vscode.window.showInformationMessage(
        `Saved '${built.profileName}' profile (${built.keptServers.length} kept, ${built.removedServers.length} trimmed).`,
        "Apply 'stack-lean' Now"
      );
      if (choice === "Apply 'stack-lean' Now") {
        applyProfile(root, built.profileName, selection.config.filePath);
        refreshStatusBar();
        updateDashboardPanel(root);
      }
      return;
    }
    const rec = detectWorkspaceStack(root);
    outputChannel.clear();
    outputChannel.appendLine("# MCP Budget Pro — Recommended Stack Profile\n");
    outputChannel.appendLine(`- Detected signals: ${rec.signals.join(", ") || "none"}`);
    outputChannel.appendLine(`- Lean MCP server set: ${rec.recommendedServers.join(", ")}`);
    outputChannel.show(true);
  });

  const generateCiCmd = vscode.commands.registerCommand("mcpBudget.generateCiWorkflow", async () => {
    const root = getWorkspaceRoot();
    if (!root) return;
    if (!(await ensureProActive(root))) return;
    const settings = getSettings();
    const outPath = path.join(root, ".github", "workflows", "mcp-budget-check.yml");
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, generateCiWorkflowYaml(settings.tokenBudget, settings.toolWarningLimit), "utf8");
    vscode.window.showInformationMessage(`Created CI budget workflow at ${outPath}`);
  });

  const openDashboardCmd = vscode.commands.registerCommand("mcpBudget.openDashboard", () => {
    const root = getWorkspaceRoot();
    if (!root) {
      vscode.window.showInformationMessage("Open a workspace folder to inspect MCP Budget.");
      return;
    }
    if (dashboardPanel) {
      dashboardPanel.reveal(vscode.ViewColumn.One);
      updateDashboardPanel(root);
      return;
    }
    dashboardPanel = vscode.window.createWebviewPanel(
      "mcpBudgetDashboard",
      "MCP Budget Dashboard",
      vscode.ViewColumn.One,
      { enableScripts: true }
    );
    dashboardPanel.onDidDispose(() => {
      dashboardPanel = null;
    });
    dashboardPanel.webview.onDidReceiveMessage(async (msg) => {
      if (!msg || !msg.command) return;
      if (msg.command === "toggleServer" && msg.filePath && msg.serverName) {
        const res = toggleServerDisabled(msg.filePath, msg.serverName);
        refreshStatusBar();
        updateDashboardPanel(root);
        const reload = await vscode.window.showInformationMessage(
          `${res.serverName} is now ${res.disabled ? "disabled" : "enabled"} (.bak saved). Reload window to apply in MCP client.`,
          "Reload Window"
        );
        if (reload === "Reload Window") {
          await vscode.commands.executeCommand("workbench.action.reloadWindow");
        }
      } else if (msg.command === "saveProfile") {
        await vscode.commands.executeCommand("mcpBudget.saveCurrentProfile");
        updateDashboardPanel(root);
      } else if (msg.command === "switchProfile") {
        await vscode.commands.executeCommand("mcpBudget.switchProfile");
        updateDashboardPanel(root);
      } else if (msg.command === "recommendStack") {
        await vscode.commands.executeCommand("mcpBudget.recommendStackProfile");
      } else if (msg.command === "generateCi") {
        await vscode.commands.executeCommand("mcpBudget.generateCiWorkflow");
      } else if (msg.command === "exportTeam") {
        await vscode.commands.executeCommand("mcpBudget.exportTeamProfiles");
      } else if (msg.command === "openCheckout") {
        vscode.env.openExternal(vscode.Uri.parse(DEFAULT_CHECKOUT_URL));
      } else if (msg.command === "activatePro") {
        await vscode.commands.executeCommand("mcpBudget.activatePro");
        updateDashboardPanel(root);
      } else if (msg.command === "refresh") {
        refreshStatusBar();
        updateDashboardPanel(root);
      }
    });
    updateDashboardPanel(root);
  });

  const exportTeamCmd = vscode.commands.registerCommand("mcpBudget.exportTeamProfiles", async () => {
    const root = getWorkspaceRoot();
    if (!root) return;
    if (!(await ensureProActive(root))) return;
    const exported = exportSanitizedTeamProfiles(root);
    const outPath = path.join(root, ".mcp-budget", "team-profiles.json");
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, JSON.stringify(exported, null, 2) + "\n", "utf8");
    vscode.window.showInformationMessage(`Exported sanitized team profiles to ${outPath}`);
  });

  context.subscriptions.push(
    statusBarItem,
    outputChannel,
    openDashboardCmd,
    showAuditCmd,
    saveProfileCmd,
    switchProfileCmd,
    activateProCmd,
    recommendStackCmd,
    generateCiCmd,
    exportTeamCmd,
    watcher
  );
  const initialReport = refreshStatusBar();
  maybeNudgeOverBudget(getWorkspaceRoot(), initialReport);
}

function deactivate() {}

module.exports = { activate, deactivate };
