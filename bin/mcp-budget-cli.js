#!/usr/bin/env node
const { analyzeWorkspace, formatAuditMarkdown } = require("../src/analyzer");

function parseArgs(argv) {
  const opts = {
    root: process.cwd(),
    tokenBudget: 25000,
    toolWarningLimit: 40,
    format: "text"
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--root" && argv[i + 1]) {
      opts.root = argv[++i];
    } else if (arg === "--max-tokens" && argv[i + 1]) {
      opts.tokenBudget = Number(argv[++i]);
    } else if (arg === "--max-tools" && argv[i + 1]) {
      opts.toolWarningLimit = Number(argv[++i]);
    } else if (arg === "--json") {
      opts.format = "json";
    }
  }
  return opts;
}

function runCli(argv = process.argv.slice(2)) {
  const opts = parseArgs(argv);
  const report = analyzeWorkspace(opts.root, {
    tokenBudget: opts.tokenBudget,
    toolWarningLimit: opts.toolWarningLimit
  });

  const exceeded = report.totalTokens > opts.tokenBudget || report.totalTools > opts.toolWarningLimit;
  if (opts.format === "json") {
    console.log(JSON.stringify({ ...report, exceeded }, null, 2));
  } else {
    console.log(formatAuditMarkdown(report));
  }

  return exceeded ? 1 : 0;
}

if (require.main === module) {
  process.exitCode = runCli();
}

module.exports = { runCli, parseArgs };
