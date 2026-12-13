#!/usr/bin/env node
/**
 * verify-credentials.mjs — Cross-platform credential detection & live verification.
 * Used by setup.bat (Windows) and setup.sh (macOS/Linux).
 *
 * Usage:
 *   node scripts/verify-credentials.mjs detect-github [optional-key]
 *   node scripts/verify-credentials.mjs detect-brave [optional-key]
 *
 * Outputs key=value lines parseable by both batch (for /f) and shell (eval).
 */

import { execSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const command = process.argv[2] || "detect-github";
const explicitKey = process.argv[3];

function readWindowsRegistry(varName) {
  if (process.platform !== "win32") return null;
  try {
    const stdout = execSync(`reg query "HKCU\\Environment" /v ${varName} 2>nul`, {
      encoding: "utf8",
      timeout: 2000,
    });
    const match = stdout.match(new RegExp(`${varName}\\s+REG_[^\\s]+\\s+(.*)`, "i"));
    return match ? match[1].trim() : null;
  } catch {
    return null;
  }
}

function readEnvLocal(varName) {
  const envFile = path.join(
    os.homedir(),
    ".config",
    "opencode",
    "local-setup",
    ".env.local"
  );
  if (!fs.existsSync(envFile)) return null;
  try {
    const lines = fs.readFileSync(envFile, "utf8").split(/\r?\n/);
    for (const line of lines) {
      const trimmed = line.trim();
      if (trimmed.startsWith("#") || !trimmed.includes("=")) continue;
      const [k, ...v] = trimmed.replace(/^export\s+/, "").split("=");
      if (k.trim() === varName) {
        return v.join("=").trim().replace(/^['"]|['"]$/g, "");
      }
    }
  } catch {
    return null;
  }
  return null;
}

function findCredential(varName, candidates = []) {
  if (explicitKey) return explicitKey;
  const allNames = [varName, ...candidates];

  for (const name of allNames) {
    if (process.env[name] && process.env[name].trim()) {
      return process.env[name].trim();
    }
  }

  for (const name of allNames) {
    const regVal = readWindowsRegistry(name);
    if (regVal) return regVal;
  }

  for (const name of allNames) {
    const localVal = readEnvLocal(name);
    if (localVal) return localVal;
  }

  return null;
}

async function verifyGithub(token) {
  if (!token) return { status: "NOT_FOUND" };

  // Mask token for safe terminal display (e.g. ghp_...1234)
  const masked = token.length > 8
    ? `${token.slice(0, 4)}...${token.slice(-4)}`
    : "***";

  // Check multi-key count
  let count = 1;
  const countStr =
    process.env.GITHUB_TOKEN_COUNT ||
    readWindowsRegistry("GITHUB_TOKEN_COUNT") ||
    readEnvLocal("GITHUB_TOKEN_COUNT");
  if (countStr && Number.parseInt(countStr, 10) > 1) {
    count = Number.parseInt(countStr, 10);
  } else {
    // Probe GITHUB_API_KEY_2 to detect multi-token
    const key2 =
      process.env.GITHUB_API_KEY_2 ||
      readWindowsRegistry("GITHUB_API_KEY_2") ||
      readEnvLocal("GITHUB_API_KEY_2");
    if (key2) count = 2;
  }

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 3500);

    const res = await fetch("https://api.github.com/user", {
      headers: {
        Authorization: `Bearer ${token}`,
        "User-Agent": "OpenCode-Setup-Wizard",
        Accept: "application/vnd.github+json",
      },
      signal: controller.signal,
    });
    clearTimeout(timeout);

    if (res.ok) {
      const data = await res.json();
      return {
        status: "LIVE",
        login: data.login || "authenticated",
        count,
        masked,
        key: token,
      };
    }

    if (res.status === 401) {
      return { status: "INVALID", count, masked, key: token };
    }

    // Rate-limited or forbidden with valid token
    if (res.status === 403) {
      return { status: "RATE_LIMITED", count, masked, key: token };
    }

    return { status: "EXISTS", count, masked, key: token };
  } catch {
    // Network / DNS timeout -> treat as existing
    return { status: "EXISTS", count, masked, key: token };
  }
}

async function main() {
  if (command === "detect-github") {
    const token = findCredential("GITHUB_API_KEY", [
      "GITHUB_API_KEY_1",
      "GH_TOKEN",
      "GITHUB_TOKEN",
    ]);
    const result = await verifyGithub(token);
    console.log(`STATUS=${result.status}`);
    if (result.login) console.log(`LOGIN=${result.login}`);
    if (result.count) console.log(`COUNT=${result.count}`);
    if (result.masked) console.log(`MASKED=${result.masked}`);
    if (result.key) console.log(`KEY=${result.key}`);
    return;
  }

  if (command === "detect-brave") {
    const token = findCredential("BRAVE_API_KEY");
    if (token) {
      const masked = token.length > 6
        ? `${token.slice(0, 3)}...${token.slice(-3)}`
        : "***";
      console.log("STATUS=EXISTS");
      console.log(`MASKED=${masked}`);
      console.log(`KEY=${token}`);
    } else {
      console.log("STATUS=NOT_FOUND");
    }
    return;
  }

  console.error(`Unknown command: ${command}`);
  process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
