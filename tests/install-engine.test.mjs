import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import { parseJsonConfig } from "../scripts/sync-core.mjs";

const exec = promisify(execFile);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, "..");
const SOURCE = path.join(ROOT, "source");

test("cross-platform installer engine: target dir separation and multi-key rotation", async () => {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "install-test-"));
  const targetDir = path.join(tempDir, "user-target");

  try {
    const env = {
      ...process.env,
      OC_SOURCE: SOURCE,
      OC_TARGET: targetDir,
      OC_USERNAME: "AhmetPersona",
      AGENT_USERNAME: "AhmetPersona",
      WINDOWS_HOME: tempDir,
      OC_LANGUAGE: "Turkce",
      OC_ADDRESSING: "Tealax",
      OC_RULES_API: "",
      HAS_GITHUB: "1",
      OC_GH_MULTI: "1",
      GITHUB_TOKEN_COUNT: "2",
      HAS_BRAVE: "1",
    };

    await exec("node", [path.join(ROOT, "scripts", "build-config.mjs")], {
      cwd: ROOT,
      env,
    });

    // 1. Target directory must be created at OC_TARGET, not influenced by username
    assert.ok(
      await fs.stat(targetDir).then((s) => s.isDirectory()),
      "Target dir must exist at OC_TARGET"
    );

    // 2. Rules.md must have personalized username/addressing AND Article 3
    const rulesPath = path.join(targetDir, "rules.md");
    const rulesContent = await fs.readFile(rulesPath, "utf8");
    assert.ok(rulesContent.includes("Tealax"), "rules.md should include addressing");
    assert.ok(
      rulesContent.includes("3. ARTICLE: PROACTIVE SKILL & TOOL ROUTING"),
      "rules.md must include Article 3"
    );
    assert.ok(
      rulesContent.includes("sequential-thinking"),
      "rules.md must mandate sequential-thinking"
    );

    // 3. Runtime scripts must be copied to target/scripts
    const wrapperTarget = path.join(targetDir, "scripts", "github-mcp-wrapper.mjs");
    const rotatorTarget = path.join(targetDir, "scripts", "github-token-rotator.cjs");
    const proxyBridgeTarget = path.join(targetDir, "scripts", "proxy-bridge.mjs");
    assert.ok(await fs.stat(wrapperTarget).then((s) => s.isFile()), "github-mcp-wrapper.mjs copied");
    assert.ok(await fs.stat(rotatorTarget).then((s) => s.isFile()), "github-token-rotator.cjs copied");
    assert.ok(await fs.stat(proxyBridgeTarget).then((s) => s.isFile()), "proxy-bridge.mjs copied");

    // 4. opencode.jsonc must configure multi-token rotation launcher
    const cfgPath = path.join(targetDir, "opencode.jsonc");
    const cfg = parseJsonConfig(await fs.readFile(cfgPath, "utf8"));
    assert.equal(cfg.mcp.servers.github.disabled, false);
    assert.ok(
      cfg.mcp.servers.github.command.join("/").includes("github-mcp-wrapper.mjs"),
      "Multi-key mode should configure github-mcp-wrapper.mjs"
    );
    assert.equal(cfg.mcp.servers["brave-search"].disabled, false);
    assert.ok(Array.isArray(cfg.permissions), "V2 permissions must be an ordered array");
    assert.equal(cfg.permission, undefined, "V1 permission object must not be emitted");
  } finally {
    await fs.rm(tempDir, { recursive: true, force: true });
  }
});
