const vscode = require("vscode");
const { analyzeWorkspace, discoverConfigFiles, formatAuditMarkdown } = require("./src/analyzer");
const { loadProfiles, saveProfile, applyProfile } = require("./src/profiles");

let statusBarItem;
let outputChannel;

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
    vscode.window.showInformationMessage(`Switched MCP profile to '${res.appliedProfile}' (${res.serverCount} servers).`);
  });

  const watcher = vscode.workspace.createFileSystemWatcher("**/{.vscode,.cursor}/mcp.json");
  watcher.onDidChange(refreshStatusBar);
  watcher.onDidCreate(refreshStatusBar);
  watcher.onDidDelete(refreshStatusBar);

  context.subscriptions.push(statusBarItem, outputChannel, showAuditCmd, saveProfileCmd, switchProfileCmd, watcher);
  refreshStatusBar();
}

function deactivate() {}

module.exports = { activate, deactivate };
