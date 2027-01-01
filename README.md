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
- **Manual `.vsix`**: Download from [GitHub Releases](https://github.com/marketbrief247-pixel/mcp-budget/releases) and run `code --install-extension mcp-budget-*.vsix`.

## Free vs. Pro ($9 Launch · reg. $19 One-Time)

| Capability | Free (100% Local) | Pro ($9 Launch · reg. $19 · 5 Devices) |
|---|---|---|
| Live status bar footprint + Interactive Dashboard | Included | Included |
| 42-server catalog & JSONC config support (`.vscode`, `.cursor`, `~/.cursor/mcp.json`) | Included | Included |
| Per-server **Enable / Disable** toggles with `.bak` backup | Included | Included |
| Named profile save & 1-click switching | Included | Included |
| Personalized **Stack Savings Preview** in audits & dashboard | Included | Included |
| Auto-generate **`stack-lean`** profile from workspace stack | — | **Included** |
| Generate GitHub Actions PR budget check (`.github/workflows/mcp-budget-check.yml`) | — | **Included** |
| Export secret-stripped `.mcp-budget/team-profiles.json` for Git | — | **Included** |

**[Upgrade to MCP Budget Pro ($9 Launch · reg. $19 via Polar.sh)](https://buy.polar.sh/polar_cl_UVwLQ3fuwancYUbMbybixGiFaXIafwr1Owpii0VbumI?utm_source=github-readme&utm_medium=docs&utm_campaign=mcp-budget)** — *Limited launch offer, no subscription: cutting 30,000+ idle schema tokens/turn pays back $9 in days on frontier models.*  
*2-min setup after checkout: copy your Polar.sh license key -> run `MCP Budget Pro: Activate License Key` (or click **Enter License Key** in the dashboard) -> Pro unlocks across up to 5 devices.*

## Key Highlights
- **Interactive Dashboard**: Click the `MCP:` status bar item to open visual token/tool gauges, toggle individual servers on/off safely, and switch profiles in one click.
- **Resident vs. Cached-Prefix Accounting**: Audit reports show both resident context-window schema tokens and `~0.1x` cached-prefix billed equivalent.
- **100% Local & Privacy-First**: Zero telemetry; no source code or credentials ever leave your machine.

## Commands
- `MCP Budget: Open Interactive Dashboard` (`mcpBudget.openDashboard`)
- `MCP Budget: Show Token & Tool Audit` (`mcpBudget.showAudit`)
- `MCP Budget: Save Current Config as Profile` (`mcpBudget.saveCurrentProfile`)
- `MCP Budget: Switch Profile` (`mcpBudget.switchProfile`)
- `MCP Budget Pro: Recommend Stack Profile` (`mcpBudget.recommendStackProfile`)
- `MCP Budget Pro: Generate CI Budget Workflow` (`mcpBudget.generateCiWorkflow`)
- `MCP Budget Pro: Export Sanitized Team Profiles` (`mcpBudget.exportTeamProfiles`)
- `MCP Budget Pro: Activate License Key` (`mcpBudget.activatePro`)

## Headless / CI CLI

Run headless checks directly without cloning, or from a local checkout:

```bash
npx github:marketbrief247-pixel/mcp-budget --root . --max-tokens 25000 --max-tools 40
# or from a cloned repo:
node bin/mcp-budget-cli.js --root . --max-tokens 25000 --max-tools 40
```

## License
MIT — see [LICENSE](./LICENSE).
