# MCP Profile & Token Budget Manager (`mcp-budget`)

[![Open VSX Version](https://img.shields.io/open-vsx/v/marketbrief247-pixel/mcp-budget?label=Open%20VSX)](https://open-vsx.org/extension/marketbrief247-pixel/mcp-budget)
[![GitHub Release](https://img.shields.io/github/v/release/marketbrief247-pixel/mcp-budget)](https://github.com/marketbrief247-pixel/mcp-budget/releases/tag/v0.1.0)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)

Stop silently burning **30,000–50,000+ context tokens** every turn on idle MCP tool schemas — and avoid hitting Cursor (~40 tools) or VS Code (128 tools) limits mid-session.

## Install
- **Cursor / Windsurf / Open VSX**: Install from [Open VSX Registry](https://open-vsx.org/extension/marketbrief247-pixel/mcp-budget)
- **VS Code / Manual `.vsix`**: Download `mcp-budget-0.1.0.vsix` from [GitHub Releases](https://github.com/marketbrief247-pixel/mcp-budget/releases/tag/v0.1.0) and run:
  ```powershell
  code --install-extension mcp-budget-0.1.0.vsix
  ```

## Why Use This?
Every connected MCP server loads its full tool catalog and JSON input schemas into your LLM context window before you type a single word. Manually editing `.vscode/mcp.json` or `.cursor/mcp.json` every time you switch tasks is tedious and error-prone.

## Features
- **Live Status Bar Footprint**: Shows active MCP server count, estimated tool count, and estimated schema tokens per turn (e.g., `MCP: 3 (72 tools / ~30.5k tok)`).
- **41-Server Footprint Catalog**: Built-in estimates across popular servers (GitHub, Playwright, Supabase, PostgreSQL, Context7, Firecrawl, Stripe, Cloudflare, Sentry, Linear, Jira, Kubernetes, and more).
- **Tool Limit & Token Budget Warnings**: Alerts when you exceed your configurable token budget or approach Cursor (~40 tools) / VS Code (128 tools) limits, and flags uncatalogued servers.
- **1-Click Profile Switching**: Save your current MCP server setup as named profiles (e.g., `frontend-min`, `db-debug`, `docs`) and switch cleanly with an automatic `.bak` backup before every write.
- **Detailed Markdown Audit**: Run `MCP Budget: Show Token & Tool Audit` to inspect per-server estimates and warnings.
- **100% Local & Privacy-First**: Zero telemetry, zero network calls, zero source code or credentials leave your machine.

## Commands
- `MCP Budget: Show Token & Tool Audit` (`mcpBudget.showAudit`)
- `MCP Budget: Save Current Config as Profile` (`mcpBudget.saveCurrentProfile`)
- `MCP Budget: Switch Profile` (`mcpBudget.switchProfile`)

## Settings
- `mcpBudget.tokenBudget` (default: `25000`)
- `mcpBudget.toolWarningLimit` (default: `40`)

## Development & Tests

```powershell
node --test test/analyzer.test.mjs
node scripts/verify-catalog.mjs
```

## License
MIT — see [LICENSE](./LICENSE).
