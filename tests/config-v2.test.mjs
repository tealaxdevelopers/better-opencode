import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import { parseJsonConfig } from "../scripts/sync-core.mjs";
import { validateConfigV2 } from "../scripts/validate-config-v2.mjs";

const exec = promisify(execFile);
const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

test("generated V2 config: schema-compatible fields and no persisted secrets", async () => {
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), "opencode-v2-config-"));
  const source = path.join(temp, "source");
  const target = path.join(temp, "target");
  const secret = "sk-this-must-never-touch-disk-9f8e7d";

  try {
    await fs.mkdir(source);
    await fs.writeFile(path.join(source, "rules.md"), "{{LANGUAGE}} {{HITAP}}\n");
    await fs.copyFile(path.join(root, "source", "opencode.jsonc"), path.join(source, "opencode.jsonc"));

    await exec("node", [path.join(root, "scripts", "build-config.mjs")], {
      cwd: root,
      env: {
        ...process.env,
        OC_SOURCE: source,
        OC_TARGET: target,
        OC_RULES_API: "",
        OC_LANGUAGE: "Turkce",
        OC_ADDRESSING: "Tealax",
        HAS_GITHUB: "1",
        HAS_BRAVE: "1",
        OC_PROVIDER_ID: "9router",
        OC_PROVIDER_BASE_URL: "http://127.0.0.1:20128/v1",
        OC_PROVIDER_MODELS: "model-one, model-two",
        OC_PROVIDER_DISCOVER: "0",
        OC_PROVIDER_KEY_ENV: "OPENCODE_API_KEY",
        OPENCODE_API_KEY: secret,
      },
    });

    const configPath = path.join(target, "opencode.jsonc");
    const raw = await fs.readFile(configPath, "utf8");
    const cfg = parseJsonConfig(raw);

    assert.equal(raw.includes(secret), false, "raw API key must not be persisted");
    assert.deepEqual(validateConfigV2(cfg), [], "config must use native V2 fields only");

    assert.equal(cfg.$schema, "https://opencode.ai/config.json");
    assert.equal(cfg.update, "notify");
    assert.equal(cfg.permission, undefined);
    assert.equal(cfg.provider, undefined);
    assert.equal(cfg.plugin, undefined);
    assert.equal(cfg.small_model, undefined);
    assert.equal(cfg.agents.title.model, "anthropic/claude-3-5-haiku-20241022");
    assert.ok(Array.isArray(cfg.permissions));
    assert.ok(cfg.permissions.every((rule) => rule.effect && rule.action && rule.resource));

    const provider = cfg.providers["9router"];
    assert.ok(provider, "OpenAI-compatible provider must be configured");
    assert.equal(provider.package, "aisdk:@ai-sdk/openai-compatible");
    assert.equal(provider.settings.baseURL, "http://127.0.0.1:20128/v1");
    assert.equal(provider.settings.apiKey, "{env:OPENCODE_API_KEY}");
    assert.deepEqual(Object.keys(provider.models).sort(), ["model-one", "model-two"]);

    assert.equal(cfg.mcp.servers.github.disabled, false);
    assert.equal(cfg.mcp.servers["brave-search"].disabled, false);

    // A rerun must keep a rollback copy before overwriting.
    await fs.writeFile(configPath, raw + "\n// changed\n", "utf8");
    await exec("node", [path.join(root, "scripts", "build-config.mjs")], {
      cwd: root,
      env: {
        ...process.env,
        OC_SOURCE: source,
        OC_TARGET: target,
        OC_RULES_API: "",
        OC_LANGUAGE: "Turkce",
        OC_PROVIDER_DISCOVER: "0",
      },
    });
    assert.ok(
      (await fs.readFile(configPath + ".bak", "utf8")).includes("// changed"),
      "previous config must be backed up as opencode.jsonc.bak"
    );
  } finally {
    await fs.rm(temp, { recursive: true, force: true });
  }
});
