/**
 * github-token-rotator.cjs — Runtime Multi-Token GitHub Rotation Engine.
 *
 * Intercepts outbound GitHub API requests made by @modelcontextprotocol/server-github
 * (and any other Node-based tool). Automatically detects:
 *   - 401 Bad credentials / Unauthorized
 *   - 403 / 429 Rate limit exceeded / Abuse detection
 *   - x-ratelimit-remaining: 0
 *
 * Transparently rotates to the next available GitHub token and retries the request,
 * providing true seamless high-availability across multiple GitHub keys without restarting.
 */

const https = require("node:https");
const http = require("node:http");

// Gather all tokens from environment
function collectTokens() {
  const list = [];
  if (process.env.GITHUB_ROTATOR_TOKENS) {
    for (const t of process.env.GITHUB_ROTATOR_TOKENS.split(",")) {
      const trimmed = t.trim();
      if (trimmed && !list.includes(trimmed)) list.push(trimmed);
    }
  }

  // Scan GITHUB_API_KEY_1 .. N
  const count = Number.parseInt(process.env.GITHUB_TOKEN_COUNT || "10", 10);
  for (let i = 1; i <= Math.max(count, 20); i++) {
    const t = process.env[`GITHUB_API_KEY_${i}`];
    if (t && t.trim() && !list.includes(t.trim())) {
      list.push(t.trim());
    }
  }

  // Fallback single-token names
  for (const name of ["GITHUB_PERSONAL_ACCESS_TOKEN", "GITHUB_API_KEY", "GH_TOKEN", "GITHUB_TOKEN"]) {
    const t = process.env[name];
    if (t && t.trim() && !list.includes(t.trim())) {
      list.push(t.trim());
    }
  }

  return list;
}

const tokens = collectTokens();
let activeIndex = 0;

function getCurrentToken() {
  return tokens[activeIndex];
}

function rotateToken(reason) {
  if (tokens.length <= 1) return tokens[0];
  const prev = activeIndex + 1;
  activeIndex = (activeIndex + 1) % tokens.length;
  const next = activeIndex + 1;
  const maskedPrev = tokens[prev - 1].length > 8 ? `${tokens[prev - 1].slice(0, 4)}...` : "***";
  const maskedNext = tokens[next - 1].length > 8 ? `${tokens[next - 1].slice(0, 4)}...` : "***";
  process.stderr.write(
    `[github-rotator] ${reason} on key #${prev} (${maskedPrev}). Auto-rotating to key #${next} (${maskedNext}) [${tokens.length} total keys available]\n`
  );
  process.env.GITHUB_PERSONAL_ACCESS_TOKEN = tokens[activeIndex];
  return tokens[activeIndex];
}

function isGithubUrl(url) {
  if (!url) return false;
  const s = String(url);
  return s.includes("api.github.com") || s.includes("github.com/api");
}

function isRateLimitOrAuthFailure(status, headers, bodyText) {
  if (status === 401) return "HTTP 401 Unauthorized";
  if (status === 429) return "HTTP 429 Too Many Requests";
  if (status === 403) {
    const rem = headers?.["x-ratelimit-remaining"] || headers?.get?.("x-ratelimit-remaining");
    if (rem === "0") return "GitHub API Rate Limit Exceeded (x-ratelimit-remaining: 0)";
    if (bodyText && (bodyText.includes("rate limit") || bodyText.includes("secondary rate limit"))) {
      return "GitHub Secondary Rate Limit";
    }
    return "HTTP 403 Forbidden / Rate Limit";
  }
  return null;
}

// 1. Hook globalThis.fetch
if (typeof globalThis.fetch === "function" && tokens.length > 1) {
  const originalFetch = globalThis.fetch;

  globalThis.fetch = async function (input, init = {}) {
    const url = typeof input === "string" ? input : input?.url || "";

    if (!isGithubUrl(url)) {
      return originalFetch.apply(this, arguments);
    }

    let retries = 0;
    const maxRetries = tokens.length;

    while (retries < maxRetries) {
      const currentToken = getCurrentToken();
      const headers = new Headers(init.headers || (typeof input === "object" && input.headers ? input.headers : {}));
      headers.set("Authorization", `Bearer ${currentToken}`);

      const requestInit = { ...init, headers };

      try {
        const response = await originalFetch.call(this, input, requestInit);
        const reason = isRateLimitOrAuthFailure(response.status, response.headers);

        if (reason && retries + 1 < maxRetries) {
          rotateToken(reason);
          retries++;
          continue;
        }

        return response;
      } catch (err) {
        if (retries + 1 < maxRetries) {
          rotateToken(`Network/Fetch error: ${err.message}`);
          retries++;
          continue;
        }
        throw err;
      }
    }

    return originalFetch.apply(this, arguments);
  };
}

module.exports = {
  tokens,
  getCurrentToken,
  rotateToken,
};
