# MCP Profile & Token Budget Manager (`mcp-budget`)

Stop silently burning **30,000–50,000+ context tokens** every turn on idle MCP tool schemas — and avoid hitting Cursor (~40 tools) or VS Code (128 tools) limits mid-session.

## Why Use This?
Every connected MCP server loads its full tool catalog and JSON input schemas into your LLM context window before you type a single word. Manually editing `.vscode/mcp.json` or `.cursor/mcp.json` every time you switch tasks is tedious and error-prone.

## Features
- **Live Status Bar Footprint**: Shows active MCP server count, estimated tool count, and estimated schema tokens per turn (e.g., `MCP: 3 (72 tools / ~30.5k tok)`).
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
```

## License
MIT — see [LICENSE](./LICENSE).
