# Changelog

## 0.2.0 - 2026-12-09
- Added Pro features (optional $19 one-time license via Polar.sh, while keeping all core audit and profile switching 100% free):
  - `MCP Budget Pro: Recommend Stack Profile` — auto-detect workspace stack (`package.json`, Playwright, Supabase, Prisma, Docker, Python) and suggest a lean MCP server subset
  - `MCP Budget Pro: Export Sanitized Team Profiles` — strip `env` secrets, auth headers, and token CLI flags so team profiles are safe to commit in Git
  - `mcp-budget` headless CI CLI (`bin/mcp-budget-cli.js`) with `--max-tokens` / `--max-tools` exit gates
  - Polar.sh License Key API activation (`MCP Budget Pro: Activate License Key`)

## 0.1.0 - 2026-12-07
- Initial release: live status bar MCP server/tool/token estimator, Cursor (~40 tools) and VS Code (128 tools) limit warnings, audit report view, and 1-click `.vscode/mcp.json` / `.cursor/mcp.json` profile switching with `.bak` backup.
