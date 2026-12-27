function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Render the interactive VS Code / Cursor Webview dashboard HTML for MCP Budget.
 */
function renderDashboardHtml(report, options = {}) {
  const isPro = Boolean(options.isPro);
  const checkoutUrl = String(options.checkoutUrl || "");
  const savedProfiles = Array.isArray(options.savedProfiles) ? options.savedProfiles : [];

  const tokenPct = report.tokenBudget > 0 ? Math.min(100, Math.round((report.totalTokens / report.tokenBudget) * 100)) : 0;
  const toolPct = report.toolWarningLimit > 0 ? Math.min(100, Math.round((report.totalTools / report.toolWarningLimit) * 100)) : 0;
  const cachedTok = report.cachedBilledTokens ?? Math.round(report.totalTokens * 0.1);

  const savings = report.savingsPreview;
  const cachedUsd = savings && typeof savings.estMonthlyCachedUsd === "number"
    ? savings.estMonthlyCachedUsd
    : Number((((savings ? savings.savableTokens : 0) * 2200) / 1_000_000 * 0.3).toFixed(2));
  const uncachedUsd = savings && typeof savings.estMonthlyUncachedUsd === "number"
    ? savings.estMonthlyUncachedUsd
    : Number((((savings ? savings.savableTokens : 0) * 2200) / 1_000_000 * 3.0).toFixed(2));
  const savingsBanner =
    savings && savings.savableTokens > 0
      ? `<div class="savings-box">
          <strong>Personalized Stack Savings:</strong> Based on your workspace (<code>${escapeHtml((savings.signals || []).join(", ") || "default")}</code>), disabling <strong>${savings.excessServerNames.length}</strong> non-stack server(s) (<code>${escapeHtml(savings.excessServerNames.join(", "))}</code>) saves <strong>~${savings.savableTokens.toLocaleString()} tokens/turn (-${savings.savablePct}%)</strong> and <strong>${savings.savableTools} tools</strong> — est. <strong>~$${cachedUsd.toFixed(2)}/mo</strong> (cached ~0.1x) to <strong>~$${uncachedUsd.toFixed(2)}/mo</strong> (uncached) at 2,200 turns/mo ($3/1M input).
        </div>`
      : "";

  const warningsHtml =
    report.warnings && report.warnings.length > 0
      ? `<div class="warn-box">${report.warnings.map((w) => `<div><strong>[${escapeHtml(w.code)}]</strong> ${escapeHtml(w.message)}</div>`).join("")}</div>`
      : `<div class="ok-box">Context footprint is within your configured budget (${report.tokenBudget.toLocaleString()} tokens / ${report.toolWarningLimit} tools).</div>`;

  const serverRows =
    report.servers && report.servers.length > 0
      ? report.servers
          .map((s) => {
            const btnLabel = s.disabled ? "Enable" : "Disable";
            const statusClass = s.disabled ? "pill-muted" : "pill-active";
            return `<tr>
              <td><strong>${escapeHtml(s.name)}</strong>${s.known ? "" : ' <span class="pill-warn">uncatalogued</span>'}</td>
              <td>${escapeHtml(s.sourceKind)}</td>
              <td><span class="pill ${statusClass}">${s.disabled ? "disabled" : "active"}</span></td>
              <td class="num">${s.estimatedTools}</td>
              <td class="num">~${s.estimatedTokens.toLocaleString()}</td>
              <td class="num"><button class="btn-sm" data-cmd="toggleServer" data-file="${escapeHtml(s.sourceFile)}" data-server="${escapeHtml(s.name)}">${btnLabel}</button></td>
            </tr>`;
          })
          .join("\n")
      : `<tr><td colspan="6" class="muted">No <code>.vscode/mcp.json</code>, <code>.cursor/mcp.json</code>, or <code>~/.cursor/mcp.json</code> servers found.</td></tr>`;

  const proHeadline =
    savings && savings.savableTokens > 0
      ? `Save est. ~$${cachedUsd.toFixed(2)}–$${uncachedUsd.toFixed(2)}/mo (~${savings.savableTokens.toLocaleString()} tok/turn) — Pro $9 Launch (reg. $19)`
      : report.warnings && report.warnings.length > 0
        ? `Budget Exceeded (~${report.totalTokens.toLocaleString()} tokens / ${report.totalTools} tools) — Automate Fixes with Pro ($9 Launch · reg. $19)`
        : "Upgrade to MCP Budget Pro — $9 Launch (reg. $19 One-Time)";

  const proCtaBlock = isPro
    ? `<div class="pro-header"><span class="badge-pro">PRO ACTIVE</span> Team &amp; CI automation unlocked</div>`
    : `<div class="pro-upsell">
        <div>
          <strong>${proHeadline}</strong>
          <div class="muted">One-time $9 launch price (reg. $19, no subscription · 5 devices). Unlocks immediately via Polar.sh license key: 1-click lean stack profiles, PR CI bloat gates, and secret-stripped team exports.</div>
        </div>
        <div class="btn-row">
          <button class="btn-primary" data-cmd="openCheckout">Upgrade to Pro ($9)</button>
          <button class="btn-secondary" data-cmd="activatePro">Enter License Key</button>
        </div>
      </div>`;

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline';">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>MCP Budget Dashboard</title>
  <style>
    body { font-family: var(--vscode-font-family, system-ui, sans-serif); color: var(--vscode-foreground); background: var(--vscode-editor-background); margin: 0; padding: 18px 22px 40px; line-height: 1.5; }
    .top { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 10px; margin-bottom: 14px; }
    h1 { font-size: 1.35rem; margin: 0; }
    h2 { font-size: 1.05rem; margin: 20px 0 8px; }
    .badge-free { background: rgba(128,128,128,0.22); padding: 2px 8px; border-radius: 99px; font-size: 0.75rem; font-weight: 700; }
    .badge-pro { background: #1e8e5a; color: #fff; padding: 2px 8px; border-radius: 99px; font-size: 0.75rem; font-weight: 700; }
    .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 12px; margin-bottom: 14px; }
    .card { background: var(--vscode-sideBar-background, rgba(128,128,128,0.08)); border: 1px solid var(--vscode-panel-border, rgba(128,128,128,0.25)); border-radius: 8px; padding: 12px 14px; }
    .label { font-size: 0.78rem; opacity: 0.75; text-transform: uppercase; }
    .val { font-size: 1.35rem; font-weight: 700; margin: 4px 0; }
    .bar { height: 7px; border-radius: 4px; background: rgba(128,128,128,0.25); overflow: hidden; margin-top: 6px; }
    .bar > div { height: 100%; background: var(--vscode-progressBar-background, #3794ff); }
    .bar-warn > div { background: #e5a50a; }
    .warn-box { border-left: 3px solid #e5a50a; background: rgba(229,165,10,0.12); padding: 10px 12px; border-radius: 4px; margin-bottom: 12px; font-size: 0.9rem; }
    .ok-box { border-left: 3px solid #1e8e5a; background: rgba(30,142,90,0.12); padding: 10px 12px; border-radius: 4px; margin-bottom: 12px; font-size: 0.9rem; }
    .savings-box { border: 1px solid rgba(55,148,255,0.4); background: rgba(55,148,255,0.1); padding: 10px 12px; border-radius: 6px; margin-bottom: 12px; font-size: 0.9rem; }
    .pro-upsell { border: 1px solid var(--vscode-focusBorder, #3794ff); background: rgba(55,148,255,0.08); border-radius: 8px; padding: 12px 14px; display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 12px; margin: 14px 0; }
    .muted { opacity: 0.78; font-size: 0.85rem; }
    .btn-row { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 8px; }
    button { cursor: pointer; border-radius: 5px; font-size: 0.85rem; padding: 6px 11px; border: 1px solid transparent; }
    .btn-primary { background: var(--vscode-button-background, #0e639c); color: var(--vscode-button-foreground, #fff); font-weight: 600; }
    .btn-secondary, .btn-sm { background: var(--vscode-button-secondaryBackground, rgba(128,128,128,0.22)); color: var(--vscode-button-secondaryForeground, inherit); border: 1px solid var(--vscode-panel-border, rgba(128,128,128,0.3)); }
    .btn-sm { padding: 3px 9px; font-size: 0.8rem; }
    table { width: 100%; border-collapse: collapse; margin-top: 6px; }
    th, td { text-align: left; padding: 8px 6px; border-bottom: 1px solid var(--vscode-panel-border, rgba(128,128,128,0.2)); font-size: 0.88rem; }
    .num { text-align: right; }
    .pill { padding: 2px 7px; border-radius: 4px; font-size: 0.76rem; font-weight: 600; }
    .pill-active { background: rgba(30,142,90,0.22); color: #4ec994; }
    .pill-muted { background: rgba(128,128,128,0.2); opacity: 0.75; }
    .pill-warn { background: rgba(229,165,10,0.22); color: #fbbf24; font-size: 0.72rem; padding: 1px 5px; border-radius: 3px; }
  </style>
</head>
<body>
  <div class="top">
    <div><h1>MCP Budget Dashboard</h1></div>
    <div class="btn-row">
      <span class="${isPro ? "badge-pro" : "badge-free"}">${isPro ? "PRO" : "FREE"}</span>
      <button class="btn-secondary" data-cmd="saveProfile">Save Profile</button>
      <button class="btn-secondary" data-cmd="switchProfile">Switch Profile (${savedProfiles.length})</button>
      <button class="btn-secondary" data-cmd="refresh">Refresh</button>
    </div>
  </div>

  ${warningsHtml}
  ${savingsBanner}

  <div class="grid">
    <div class="card">
      <div class="label">Resident Schema Tokens</div>
      <div class="val">~${report.totalTokens.toLocaleString()} <span class="muted">/ ${report.tokenBudget.toLocaleString()}</span></div>
      <div class="muted">Cached-prefix billed (~0.1x): ~${cachedTok.toLocaleString()} tok</div>
      <div class="bar ${report.totalTokens > report.tokenBudget ? "bar-warn" : ""}"><div style="width:${tokenPct}%"></div></div>
    </div>
    <div class="card">
      <div class="label">Active MCP Tools</div>
      <div class="val">${report.totalTools} <span class="muted">/ ${report.toolWarningLimit} soft (128 VS Code max)</span></div>
      <div class="muted">Active servers: ${report.activeCount} (disabled: ${report.disabledCount})</div>
      <div class="bar ${report.totalTools > report.toolWarningLimit ? "bar-warn" : ""}"><div style="width:${toolPct}%"></div></div>
    </div>
  </div>

  ${proCtaBlock}

  <div class="card">
    <strong>Pro Power Tools</strong> <span class="muted">(Free profile toggle works anytime below; automated stack/team/CI tools require Pro)</span>
    <div class="btn-row">
      <button class="btn-secondary" data-cmd="recommendStack">Auto-Generate Lean Profile (Pro)</button>
      <button class="btn-secondary" data-cmd="generateCi">Generate CI Budget Workflow (Pro)</button>
      <button class="btn-secondary" data-cmd="exportTeam">Export Secret-Safe Team Profiles (Pro)</button>
    </div>
  </div>

  <h2>Configured MCP Servers</h2>
  <table>
    <thead><tr><th>Server</th><th>Source</th><th>Status</th><th class="num">Est. Tools</th><th class="num">Est. Tokens</th><th class="num">Action</th></tr></thead>
    <tbody>${serverRows}</tbody>
  </table>
  <p class="muted" style="margin-top:12px;">Tip: Disabling/enabling creates a <code>.bak</code> backup automatically. Reload your window after config changes so your MCP client applies them.${!isPro && checkoutUrl ? ` <a href="${escapeHtml(checkoutUrl)}">Pro checkout</a>` : ""}</p>

  <script>
    (function () {
      const vscode = acquireVsCodeApi();
      document.addEventListener("click", function (ev) {
        const btn = ev.target.closest("button[data-cmd]");
        if (!btn) return;
        vscode.postMessage({
          command: btn.getAttribute("data-cmd"),
          filePath: btn.getAttribute("data-file") || "",
          serverName: btn.getAttribute("data-server") || ""
        });
      });
    })();
  </script>
</body>
</html>`;
}

module.exports = { renderDashboardHtml };
