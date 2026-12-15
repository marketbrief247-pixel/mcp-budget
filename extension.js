const vscode = require("vscode");
const fs = require("node:fs");
const path = require("node:path");
const { analyzeWorkspace, discoverConfigFiles, formatAuditMarkdown } = require("./src/analyzer");
const { loadProfiles, saveProfile, applyProfile } = require("./src/profiles");
const { DEFAULT_CHECKOUT_URL, loadSavedLicense, saveLicenseState, validatePolarLicenseKey } = require("./src/license");
const { detectWorkspaceStack, exportSanitizedTeamProfiles } = require("./src/pro-rules");

let statusBarItem;
let outputChannel;
let nudgedThisSession = false;

function getWorkspaceRoot() {
  const folders = vscode.workspace.workspaceFolders;
  return folders && folders.length > 0 ? folders[0].uri.fsPath : null;
}

function getSettings() {
  const cfg = vscode.workspace.getConfiguration("mcpBudget");
  return {
    tokenBudget: cfg.get("tokenBudget", 25000),
    toolWarningLimit: cfg.get("toolWarningLimit", 40)
  };
}

function refreshStatusBar() {
  const root = getWorkspaceRoot();
  if (!root || !statusBarItem) return;

  const report = analyzeWorkspace(root, getSettings());
  const kTok = (report.totalTokens / 1000).toFixed(1);
  const icon = report.warnings.length > 0 ? "$(warning)" : "$(pulse)";
  statusBarItem.text = `${icon} MCP: ${report.activeCount} (${report.totalTools} tools / ~${kTok}k tok)`;
  statusBarItem.tooltip = report.warnings.length > 0
    ? report.warnings.map((w) => w.message).join("\n")
    : "MCP context footprint is within budget. Click to inspect audit.";
  statusBarItem.show();
}

function activate(context) {
  outputChannel = vscode.window.createOutputChannel("MCP Budget");
  statusBarItem = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 100);
  statusBarItem.command = "mcpBudget.showAudit";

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

    const savedLic = loadSavedLicense(root);
    if (!nudgedThisSession && report.warnings.length > 0 && !(savedLic && savedLic.active)) {
      nudgedThisSession = true;
      const msg =
        report.savingsPreview && report.savingsPreview.savableTokens > 0
          ? `MCP Budget: You could trim ~${report.savingsPreview.savableTokens.toLocaleString()} tokens/turn (-${report.savingsPreview.savablePct}%) by disabling ${report.savingsPreview.excessServerNames.length} unused server(s).`
          : `MCP Budget: Active MCP schemas use ~${report.totalTokens.toLocaleString()} tokens/turn (${report.totalTools} tools).`;
      vscode.window
        .showInformationMessage(msg, "Save Profile (Free)", "Auto-Trim with Pro ($19)")
        .then((choice) => {
          if (choice === "Save Profile (Free)") {
            vscode.commands.executeCommand("mcpBudget.saveCurrentProfile");
          } else if (choice === "Auto-Trim with Pro ($19)") {
            vscode.env.openExternal(vscode.Uri.parse(DEFAULT_CHECKOUT_URL));
          }
        });
    }
  });

  const saveProfileCmd = vscode.commands.registerCommand("mcpBudget.saveCurrentProfile", async () => {
    const root = getWorkspaceRoot();
    if (!root) return;
    const configs = discoverConfigFiles(root);
    if (configs.length === 0) {
      vscode.window.showWarningMessage("No .vscode/mcp.json or .cursor/mcp.json found in workspace.");
      return;
    }
    const name = await vscode.window.showInputBox({
      prompt: "Profile name (e.g. frontend-min, db-debug, docs)",
      placeHolder: "frontend-min"
    });
    if (!name) return;
    saveProfile(root, name.trim(), configs[0].filePath);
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
    const configs = discoverConfigFiles(root);
    if (configs.length === 0) return;
    const res = applyProfile(root, picked, configs[0].filePath);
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
      "This feature requires an MCP Budget Pro license key ($19 one-time).",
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
      vscode.window.showInformationMessage("MCP Budget Pro license activated!");
    } else {
      vscode.window.showErrorMessage(`License activation failed (${res.reason}).`);
    }
  });

  const recommendStackCmd = vscode.commands.registerCommand("mcpBudget.recommendStackProfile", async () => {
    const root = getWorkspaceRoot();
    if (!root) return;
    if (!(await ensureProActive(root))) return;
    const rec = detectWorkspaceStack(root);
    outputChannel.clear();
    outputChannel.appendLine("# MCP Budget Pro — Recommended Stack Profile\n");
    outputChannel.appendLine(`- Detected signals: ${rec.signals.join(", ") || "none"}`);
    outputChannel.appendLine(`- Lean MCP server set: ${rec.recommendedServers.join(", ")}`);
    outputChannel.show(true);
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
    showAuditCmd,
    saveProfileCmd,
    switchProfileCmd,
    activateProCmd,
    recommendStackCmd,
    exportTeamCmd,
    watcher
  );
  refreshStatusBar();
}

function deactivate() {}

module.exports = { activate, deactivate };
