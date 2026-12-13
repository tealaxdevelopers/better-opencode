#!/usr/bin/env node
/**
 * github-mcp-wrapper.mjs — OpenCode GitHub MCP Server Launcher with Multi-Token Rotation.
 *
 * Launched by OpenCode when GitHub MCP is enabled. If multiple GitHub tokens are configured,
 * it injects the runtime token rotation engine (github-token-rotator.cjs) so that any
 * 401s or rate limits trigger instant, transparent failover across your key pool.
 */

import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Collect tokens from environment
function getAvailableTokens() {
  const tokens = [];

  const count = Number.parseInt(process.env.GITHUB_TOKEN_COUNT || "10", 10);
  for (let i = 1; i <= Math.max(count, 20); i++) {
    const t = process.env[`GITHUB_API_KEY_${i}`];
    if (t && t.trim() && !tokens.includes(t.trim())) tokens.push(t.trim());
  }

  for (const name of ["GITHUB_PERSONAL_ACCESS_TOKEN", "GITHUB_API_KEY", "GH_TOKEN", "GITHUB_TOKEN"]) {
    const t = process.env[name];
    if (t && t.trim() && !tokens.includes(t.trim())) tokens.push(t.trim());
  }

  return tokens;
}

const tokens = getAvailableTokens();
const primaryToken = tokens[0] || process.env.GITHUB_PERSONAL_ACCESS_TOKEN || "";

const rotatorScript = path.join(__dirname, "github-token-rotator.cjs");
const hasRotator = fs.existsSync(rotatorScript);

const childEnv = { ...process.env };
childEnv.GITHUB_PERSONAL_ACCESS_TOKEN = primaryToken;

if (tokens.length > 1 && hasRotator) {
  childEnv.GITHUB_ROTATOR_TOKENS = tokens.join(",");
  const safePath = rotatorScript.replace(/\\/g, "/");
  const existingNodeOptions = process.env.NODE_OPTIONS || "";
  childEnv.NODE_OPTIONS = `--require "${safePath}" ${existingNodeOptions}`.trim();
  process.stderr.write(
    `[github-mcp-wrapper] Multi-token mode active: ${tokens.length} GitHub keys loaded with runtime auto-rotation\n`
  );
} else if (tokens.length === 1) {
  process.stderr.write(`[github-mcp-wrapper] Single GitHub token mode active\n`);
} else {
  process.stderr.write(`[github-mcp-wrapper] Warning: No GitHub API keys detected in environment\n`);
}

const cmd = process.platform === "win32" ? "npx.cmd" : "npx";
const args = ["-y", "@modelcontextprotocol/server-github@2025.4.8"];

const child = spawn(cmd, args, {
  env: childEnv,
  stdio: "inherit",
  shell: process.platform === "win32",
});

child.on("error", (err) => {
  process.stderr.write(`[github-mcp-wrapper] Failed to start GitHub MCP server: ${err.message}\n`);
  process.exit(1);
});

child.on("exit", (code, signal) => {
  if (signal) {
    process.kill(process.pid, signal);
  } else {
    process.exit(code ?? 0);
  }
});
