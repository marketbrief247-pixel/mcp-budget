# Changelog

## 0.2.2 - 2026-12-15
- Added personalized **Stack Savings Preview** in `MCP Budget: Show Token & Tool Audit`, calculating exact savable tokens/turn (`%`) and tool reduction based on detected workspace stack signals.
- Added a non-intrusive once-per-session action prompt when opening an over-budget audit, offering quick access to `Save Profile (Free)` or `Auto-Trim with Pro ($19)`.

## 0.2.1 - 2026-12-09
- Community feedback improvements:
  - Added zero-dependency JSONC parser (`src/jsonc.js`) so `.vscode/mcp.json` / `.cursor/mcp.json` files with `//` comments, `/* */` comments, and trailing commas parse cleanly without breaking URLs inside strings.
  - Added atomic temp-file write + rename retry on Windows file-lock errors (`EBUSY`/`EPERM`/`EACCES`) alongside `.bak` backups when applying profiles.
  - Separated **resident context-window tokens** from **~0.1x cached-prefix billed equivalent** in the audit report, with notes on per-server tool footprint and non-English tokenizer density.
  - Added a one-click **Reload Window** action after switching MCP profiles so the MCP client applies the updated server list.
  - Added an actionable `Next Steps` & Pro CTA section to the audit report (`formatAuditMarkdown`) and updated VS Code Marketplace install instructions.

## 0.2.0 - 2026-12-09
- Added Pro features (optional $19 one-time license via Polar.sh, while keeping all core audit and profile switching 100% free):
  - `MCP Budget Pro: Recommend Stack Profile` — auto-detect workspace stack (`package.json`, Playwright, Supabase, Prisma, Docker, Python) and suggest a lean MCP server subset
  - `MCP Budget Pro: Export Sanitized Team Profiles` — strip `env` secrets, auth headers, and token CLI flags so team profiles are safe to commit in Git
  - `mcp-budget` headless CI CLI (`bin/mcp-budget-cli.js`) with `--max-tokens` / `--max-tools` exit gates
  - Polar.sh License Key API activation (`MCP Budget Pro: Activate License Key`)

## 0.1.0 - 2026-12-07
- Initial release: live status bar MCP server/tool/token estimator, Cursor (~40 tools) and VS Code (128 tools) limit warnings, audit report view, and 1-click `.vscode/mcp.json` / `.cursor/mcp.json` profile switching with `.bak` backup.
