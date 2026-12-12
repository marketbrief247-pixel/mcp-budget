# MCP Profile & Token Budget Manager (`mcp-budget`)

[![VS Code Marketplace](https://img.shields.io/visual-studio-marketplace/v/marketbrief247-pixel.mcp-budget?label=VS%20Code%20Marketplace)](https://marketplace.visualstudio.com/items?itemName=marketbrief247-pixel.mcp-budget)
[![Open VSX Version](https://img.shields.io/open-vsx/v/marketbrief247-pixel/mcp-budget?label=Open%20VSX)](https://open-vsx.org/extension/marketbrief247-pixel/mcp-budget)
[![GitHub Release](https://img.shields.io/github/v/release/marketbrief247-pixel/mcp-budget)](https://github.com/marketbrief247-pixel/mcp-budget/releases)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)

Stop silently burning **30,000–50,000+ context tokens** every turn on idle MCP tool schemas — and avoid hitting Cursor (~40 tools) or VS Code (128 tools) limits mid-session.

## Install
- **VS Code Marketplace**: Install from [Visual Studio Marketplace](https://marketplace.visualstudio.com/items?itemName=marketbrief247-pixel.mcp-budget) or run:
  ```powershell
  code --install-extension marketbrief247-pixel.mcp-budget
  ```
- **Cursor / Windsurf / Open VSX**: Install from [Open VSX Registry](https://open-vsx.org/extension/marketbrief247-pixel/mcp-budget)
- **Manual `.vsix`**: Download a `.vsix` from [GitHub Releases](https://github.com/marketbrief247-pixel/mcp-budget/releases) and run:
  ```powershell
  code --install-extension mcp-budget-*.vsix
  ```

## Free Core Features (100% Free & Local)
- **Live Status Bar Footprint**: Shows active MCP server count, estimated tool count, and estimated schema tokens per turn (e.g., `MCP: 3 (72 tools / ~30.5k tok)`).
- **41-Server Footprint Catalog & JSONC Support**: Built-in estimates across popular servers (GitHub, Playwright, Supabase, PostgreSQL, Context7, Firecrawl, Stripe, Cloudflare, Sentry, Linear, Jira, Kubernetes, and more), with full JSONC support (`//` comments and trailing commas) for `.vscode/mcp.json` and `.cursor/mcp.json`.
- **Tool Limit & Token Budget Warnings**: Alerts when you exceed your configurable token budget or approach Cursor (~40 tools) / VS Code (128 tools) limits, and flags uncatalogued servers.
- **1-Click Profile Switching**: Save your current MCP server setup as named profiles (e.g., `frontend-min`, `db-debug`, `docs`), switch cleanly with atomic `.bak` backups, and trigger a one-click **Reload Window** prompt so your MCP client applies changes immediately.
- **Detailed Markdown Audit**: Run `MCP Budget: Show Token & Tool Audit` to inspect per-server estimates, resident context-window tokens vs. `~0.1x` cached-prefix billed equivalent, and warnings.
- **100% Local & Privacy-First**: Zero telemetry, zero source code or credentials leave your machine.

## Pro Upgrade ($19 One-Time — Optional)
For teams and CI workflows, **[MCP Budget Pro ($19 one-time)](https://buy.polar.sh/polar_cl_UVwLQ3fuwancYUbMbybixGiFaXIafwr1Owpii0VbumI)** unlocks:
- **Workspace Stack Auto-Recommendation** (`MCP Budget Pro: Recommend Stack Profile`): Inspects your repo stack (`package.json`, Playwright, Supabase, Prisma, Docker, Python) to suggest the leanest MCP server subset.
- **Secret-Stripped Team Profile Export** (`MCP Budget Pro: Export Sanitized Team Profiles`): Redacts `env` secrets, auth headers, and sensitive CLI args so shared `.mcp-budget/team-profiles.json` files are safe to commit.
- **Headless CI Budget Gate CLI**: Run `npx mcp-budget --max-tokens 25000 --max-tools 40` in PR checks to fail builds when someone adds bloated MCP configs.

## Commands
- `MCP Budget: Show Token & Tool Audit` (`mcpBudget.showAudit`)
- `MCP Budget: Save Current Config as Profile` (`mcpBudget.saveCurrentProfile`)
- `MCP Budget: Switch Profile` (`mcpBudget.switchProfile`)
- `MCP Budget Pro: Recommend Stack Profile` (`mcpBudget.recommendStackProfile`)
- `MCP Budget Pro: Export Sanitized Team Profiles` (`mcpBudget.exportTeamProfiles`)
- `MCP Budget Pro: Activate License Key` (`mcpBudget.activatePro`)

## Settings
- `mcpBudget.tokenBudget` (default: `25000`)
- `mcpBudget.toolWarningLimit` (default: `40`)

## Development & Tests

```powershell
node --test test/analyzer.test.mjs test/pro.test.mjs
node scripts/verify-catalog.mjs
```

## License
MIT — see [LICENSE](./LICENSE).
