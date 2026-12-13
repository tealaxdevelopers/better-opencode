#!/usr/bin/env node
/**
 * validate-deep.mjs — Comprehensive Semantic, Contract & Schema Validator
 *
 * Performs deep multi-layer validation beyond syntax checks:
 *   1. OpenCode Schema & Config Structure
 *   2. Generated Config Simulation & Validation
 *   3. Official Skill Specification Compliance (Regex, folder match, length limits)
 *   4. Agent Permission Contracts (allow/ask/deny)
 *   5. Plugin Architecture & Entrypoint Contracts
 *   6. Model Catalog & Fallback Chain Integrity
 *   7. Manifest File Provenance & Tracked File Presence
 */

import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { parseJsonConfig } from "./sync-core.mjs";
import { validateConfigV2 } from "./validate-config-v2.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, "..");
const SOURCE = path.join(ROOT, "source");
const PACKAGES = path.join(ROOT, "packages");

let failures = 0;
let passes = 0;

function ok(msg) {
  passes++;
  console.log(`  ✓ ${msg}`);
}

function fail(msg) {
  failures++;
  console.error(`  ✗ ${msg}`);
}

async function exists(p) {
  try {
    await fs.access(p);
    return true;
  } catch {
    return false;
  }
}

async function readFrontmatter(filePath) {
  const content = (await fs.readFile(filePath, "utf-8")).replace(/\r\n/g, "\n");
  const match = content.match(/^---\n([\s\S]*?)\n---/);
  if (!match) return { raw: "", fields: {} };
  const raw = match[1];
  const fields = {};
  for (const line of raw.split("\n")) {
    const colonIdx = line.indexOf(":");
    if (colonIdx === -1) continue;
    const key = line.slice(0, colonIdx).trim();
    let value = line.slice(colonIdx + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    fields[key] = value;
  }
  return { raw, fields, body: content.slice(match[0].length).trim() };
}

console.log("\n[1/7] Validating OpenCode Schema & Configuration Template...");
try {
  const cfgRaw = await fs.readFile(path.join(SOURCE, "opencode.jsonc"), "utf8");
  const cfg = parseJsonConfig(cfgRaw);

  if (cfg.$schema === "https://opencode.ai/config.json") {
    ok("Schema references https://opencode.ai/config.json");
  } else {
    fail("Missing or incorrect $schema reference");
  }

  // V2 permissions are ordered rules; accept the V1 object form only as legacy input.
  const permissions = cfg.permissions ?? cfg.permission ?? [];
  const validLevels = ["allow", "ask", "deny"];
  let badPermissions = 0;
  if (Array.isArray(permissions)) {
    for (const [index, rule] of permissions.entries()) {
      if (!rule || typeof rule !== "object" || !validLevels.includes(rule.effect)) {
        fail(`permissions[${index}] invalid (needs action, resource and effect allow|ask|deny)`);
        badPermissions++;
      }
    }
  } else {
    for (const [perm, level] of Object.entries(permissions)) {
      if (!validLevels.includes(level)) {
        fail(`Permission '${perm}' has invalid level '${level}' (must be allow|ask|deny)`);
        badPermissions++;
      }
    }
  }
  if (badPermissions === 0) {
    ok(`All ${Array.isArray(permissions) ? permissions.length : Object.keys(permissions).length} permission contracts valid (allow|ask|deny)`);
  }

  const v2Errors = validateConfigV2(cfg);
  if (v2Errors.length) {
    for (const error of v2Errors) fail(`V2 schema rule: ${error}`);
  } else {
    ok("Template uses native V2 config fields only");
  }

  // MCP shapes check
  const mcp = cfg.mcp?.servers ?? cfg.mcp ?? {};
  let badMcp = 0;
  for (const [name, server] of Object.entries(mcp)) {
    if (!server.type || !Array.isArray(server.command)) {
      fail(`MCP server '${name}' missing required type or command array`);
      badMcp++;
    }
  }
  if (badMcp === 0) {
    ok(`All ${Object.keys(mcp).length} MCP servers conform to contract`);
  }
} catch (e) {
  fail(`opencode.jsonc validation failed: ${e.message}`);
}

console.log("\n[2/7] Validating Official Skill Specifications...");
const SKILL_NAME_REGEX = /^[a-z0-9]+(-[a-z0-9]+)*$/;
try {
  const skillsDir = path.join(SOURCE, "skills");
  const entries = await fs.readdir(skillsDir, { withFileTypes: true });
  const skillDirs = entries.filter((e) => e.isDirectory()).map((e) => e.name);

  let skillIssues = 0;
  for (const dirName of skillDirs) {
    const skillPath = path.join(skillsDir, dirName, "SKILL.md");
    if (!(await exists(skillPath))) {
      fail(`Skill folder '${dirName}' missing SKILL.md`);
      skillIssues++;
      continue;
    }

    const { fields, body } = await readFrontmatter(skillPath);
    if (!fields.name) {
      fail(`Skill '${dirName}' missing 'name' in frontmatter`);
      skillIssues++;
    } else {
      if (fields.name !== dirName) {
        fail(`Skill name mismatch: folder is '${dirName}', name is '${fields.name}'`);
        skillIssues++;
      }
      if (!SKILL_NAME_REGEX.test(fields.name)) {
        fail(`Skill name '${fields.name}' violates regex ^[a-z0-9]+(-[a-z0-9]+)*$`);
        skillIssues++;
      }
      if (fields.name.length > 64) {
        fail(`Skill name '${fields.name}' exceeds 64 characters (${fields.name.length})`);
        skillIssues++;
      }
    }

    if (!fields.description) {
      fail(`Skill '${dirName}' missing 'description'`);
      skillIssues++;
    } else if (fields.description.length > 1024) {
      fail(`Skill '${dirName}' description exceeds 1024 chars (${fields.description.length})`);
      skillIssues++;
    }

    if (!body || body.length < 20) {
      fail(`Skill '${dirName}' has insufficient body content (<20 chars)`);
      skillIssues++;
    }
  }

  if (skillIssues === 0) {
    ok(`All ${skillDirs.length} skills strictly conform to official OpenCode specification`);
  }
} catch (e) {
  fail(`Skill validation failed: ${e.message}`);
}

console.log("\n[3/7] Validating Plugin Resolution & Exports...");
try {
  const expectedPackages = [
    "agents-opencode",
    "opencode-continue",
    "openai-system-merge",
    "update-checker",
  ];
  let pkgIssues = 0;
  for (const pkg of expectedPackages) {
    const pkgDir = path.join(PACKAGES, pkg);
    const pkgJson = path.join(pkgDir, "package.json");
    const indexTs = path.join(pkgDir, "index.ts");

    if (!(await exists(pkgJson))) {
      fail(`Plugin package '${pkg}' missing package.json`);
      pkgIssues++;
      continue;
    }
    if (!(await exists(indexTs))) {
      fail(`Plugin package '${pkg}' missing index.ts entrypoint`);
      pkgIssues++;
      continue;
    }

    const parsed = JSON.parse(await fs.readFile(pkgJson, "utf8"));
    if (parsed.type !== "module") {
      fail(`Plugin package '${pkg}' type must be 'module'`);
      pkgIssues++;
    }
    if (!parsed.name.startsWith("better-opencode-")) {
      fail(`Plugin package '${pkg}' name '${parsed.name}' must start with 'better-opencode-'`);
      pkgIssues++;
    }
  }

  if (pkgIssues === 0) {
    ok(`All ${expectedPackages.length} plugins properly structured and resolvable`);
  }
} catch (e) {
  fail(`Plugin validation failed: ${e.message}`);
}

console.log("\n[4/7] Validating Model Resiliency Catalog...");
try {
  const rlPath = path.join(SOURCE, "configs", "rate-limit-fallback.json");
  if (!(await exists(rlPath))) {
    fail("Missing rate-limit-fallback.json");
  } else {
    const rl = JSON.parse(await fs.readFile(rlPath, "utf8"));
    if (!Array.isArray(rl.fallbackModels) || rl.fallbackModels.length === 0) {
      fail("rate-limit-fallback.json missing fallbackModels array");
    } else {
      let validModels = true;
      for (const m of rl.fallbackModels) {
        if (!m.providerID || !m.modelID) validModels = false;
      }
      if (validModels) {
        ok(`Fallback model catalog configured with ${rl.fallbackModels.length} fallback model targets`);
      } else {
        fail("fallbackModels entry missing providerID or modelID");
      }
    }
  }
} catch (e) {
  fail(`Model catalog validation failed: ${e.message}`);
}

console.log("\n[5/7] Simulating Generated Configuration Engine...");
try {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "validate-gen-"));
  const targetDir = path.join(tempDir, "target");

  try {
    const env = {
      ...process.env,
      OC_SOURCE: SOURCE,
      OC_TARGET: targetDir,
      OC_USERNAME: "TestUser",
      AGENT_USERNAME: "TestUser",
      OC_LANGUAGE: "Turkce",
      OC_ADDRESSING: "Tealax",
      OC_RULES_API: "",
      HAS_GITHUB: "1",
      OC_GH_MULTI: "1",
      GITHUB_TOKEN_COUNT: "3",
      HAS_BRAVE: "1",
    };

    execFileSync(process.execPath, [path.join(ROOT, "scripts", "build-config.mjs")], {
      env,
      stdio: "pipe",
    });

    const genCfgPath = path.join(targetDir, "opencode.jsonc");
    const genRulesPath = path.join(targetDir, "rules.md");

    if (!(await exists(genCfgPath))) {
      fail("build-config.mjs did not produce opencode.jsonc");
    } else {
      const genCfg = parseJsonConfig(await fs.readFile(genCfgPath, "utf8"));
      if (genCfg.mcp.servers.github.disabled !== false) fail("GitHub MCP should be enabled");
      if (!genCfg.mcp.servers.github.command.join(" ").includes("github-mcp-wrapper.mjs")) {
        fail("Multi-key GitHub should use github-mcp-wrapper.mjs");
      }
      if (genCfg.mcp.servers["brave-search"].disabled !== false) fail("Brave Search MCP should be enabled");
      const genErrors = validateConfigV2(genCfg);
      if (genErrors.length) {
        for (const error of genErrors) fail(`Generated config V2 rule: ${error}`);
      } else {
        ok("Generated opencode.jsonc is valid JSONC and native V2 schema-compatible");
      }
    }

    if (!(await exists(genRulesPath))) {
      fail("build-config.mjs did not produce rules.md");
    } else {
      const genRules = await fs.readFile(genRulesPath, "utf8");
      if (!genRules.includes("1. ARTICLE")) fail("rules.md missing Article 1");
      if (!genRules.includes("2. ARTICLE")) fail("rules.md missing Article 2");
      if (!genRules.includes("3. ARTICLE: PROACTIVE SKILL & TOOL ROUTING")) {
        fail("rules.md missing Article 3 (Proactive Skill & Tool Routing)");
      }
      if (!genRules.includes("sequential-thinking")) {
        fail("rules.md missing sequential-thinking directive");
      }
      ok("Generated rules.md includes Article 1, Article 2, and Article 3 (Proactive Routing)");
    }

    // Verify runtime scripts were copied
    const copiedWrapper = path.join(targetDir, "scripts", "github-mcp-wrapper.mjs");
    const copiedRotator = path.join(targetDir, "scripts", "github-token-rotator.cjs");
    const copiedProxyBridge = path.join(targetDir, "scripts", "proxy-bridge.mjs");
    if ((await exists(copiedWrapper)) && (await exists(copiedRotator)) && (await exists(copiedProxyBridge))) {
      ok("Runtime scripts (github-mcp-wrapper.mjs, github-token-rotator.cjs, proxy-bridge.mjs) copied to target");
    } else {
      fail("Runtime scripts missing from target/scripts directory");
    }
  } finally {
    await fs.rm(tempDir, { recursive: true, force: true });
  }
} catch (e) {
  fail(`Simulation of generated config failed: ${e.message}`);
}

console.log("\n[6/7] Validating Manifest File Provenance...");
try {
  const manifestPath = path.join(SOURCE, ".agents-opencode-manifest.json");
  if (await exists(manifestPath)) {
    const manifest = JSON.parse(await fs.readFile(manifestPath, "utf8"));
    const files = manifest.managedFiles || [];
    let missingFiles = 0;
    for (const f of files) {
      if (!(await exists(path.join(SOURCE, f)))) {
        fail(`Manifest tracks missing file: source/${f}`);
        missingFiles++;
      }
    }
    if (missingFiles === 0) {
      ok(`All ${files.length} managed files in manifest verified physically present`);
    }
  }
} catch (e) {
  fail(`Manifest verification failed: ${e.message}`);
}

console.log("\n[7/7] Validating Credential Helper & Rotator Modules...");
try {
  const verifyPath = path.join(ROOT, "scripts", "verify-credentials.mjs");
  const wrapperPath = path.join(ROOT, "scripts", "github-mcp-wrapper.mjs");
  const rotatorPath = path.join(ROOT, "scripts", "github-token-rotator.cjs");

  if ((await exists(verifyPath)) && (await exists(wrapperPath)) && (await exists(rotatorPath))) {
    ok("Credential verifier, MCP launcher wrapper, and runtime rotator modules all present");
  } else {
    fail("One or more credential/rotator modules missing from scripts/");
  }
} catch (e) {
  fail(`Module verification failed: ${e.message}`);
}

console.log(`\nValidation complete: ${passes} passed, ${failures} failed.`);
process.exit(failures ? 1 : 0);
