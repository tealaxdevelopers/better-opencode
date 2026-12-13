#!/usr/bin/env node
// Cross-platform config engine for Better OpenCode.
// Used by both setup.bat (Windows) and setup.sh (macOS/Linux).
// Reads inputs from the environment (set by the installer) and:
//   1. creates target dirs
//   2. copies skill/agent/command/instruction/plugin trees and runtime scripts
//   3. substitutes {{...}} placeholders in rules.md, manifest, research skill, opencode.jsonc
//   4. generates opencode.jsonc from the template (GitHub multi-key rotation, Brave, custom-provider toggles)
import { cpSync, mkdirSync, readFileSync, writeFileSync, existsSync, copyFileSync } from 'node:fs'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { stripJsonComments, stripTrailingCommas } from './sync-core.mjs'
import { validateConfigV2 } from './validate-config-v2.mjs'

const env = process.env
const sourceDir = env.OC_SOURCE
const targetDir = env.OC_TARGET

if (!sourceDir || !targetDir) {
  console.error('[build-config] OC_SOURCE / OC_TARGET not set')
  process.exit(1)
}

const fail = (msg) => { console.error('[build-config] ' + msg); process.exit(1) }

// 1. target subdirs (including runtime scripts and local plugins)
for (const d of ['skills', 'agents', 'commands', 'instructions', 'scripts', 'plugins']) {
  mkdirSync(join(targetDir, d), { recursive: true })
}

// 2. copy skill trees (npm plugins are installed from the config, local plugin files are copied below)
for (const d of ['skills', 'agents', 'commands', 'instructions']) {
  const src = join(sourceDir, d)
  if (existsSync(src)) cpSync(src, join(targetDir, d), { recursive: true })
}

// Local file plugins auto-load from <target>/plugins at startup.
// Only the file-shipped plugin is copied - the npm plugins are listed in opencode.jsonc.
const LOCAL_PLUGINS = ['anti-killswitch.ts']
const localPluginsSource = join(sourceDir, 'plugins')
if (existsSync(localPluginsSource)) {
  for (const plugin of LOCAL_PLUGINS) {
    const fileSrc = join(localPluginsSource, plugin)
    if (existsSync(fileSrc)) cpSync(fileSrc, join(targetDir, 'plugins', plugin))
  }
}

// Copy runtime helper scripts (github token rotator, wrappers, verification, proxy-bridge)
const scriptsSource = join(sourceDir, '..', 'scripts')
if (existsSync(scriptsSource)) {
  for (const s of ['github-mcp-wrapper.mjs', 'github-token-rotator.cjs', 'verify-credentials.mjs', 'proxy-bridge.mjs']) {
    const fileSrc = join(scriptsSource, s)
    if (existsSync(fileSrc)) {
      cpSync(fileSrc, join(targetDir, 'scripts', s))
    }
  }
}

const lang = env.OC_LANGUAGE || 'English'
const hitap = env.OC_ADDRESSING || 'Tealax'
const username = env.AGENT_USERNAME || env.OC_USERNAME || ''

// 3. rules.md
// rules.md is a template. Article 1 sets language and addressing.
// Article 2 is the persona prompt — fetched from remote API during install.
// Article 3 is the proactive skill & tool routing policy (sequential-thinking, etc.).
const rulesIn = join(sourceDir, 'rules.md')
if (!existsSync(rulesIn)) fail('source/rules.md missing')
let rules = readFileSync(rulesIn, 'utf8')

// Normalize CRLF to LF for consistent marker matching across platforms
rules = rules.replace(/\r\n/g, '\n')

// ── Default persona prompt (fallback when remote API is unreachable) ──────────
const DEFAULT_PERSONA = `You are a helpful, accurate, and concise AI assistant.

## Core Principles
- Answer questions directly and precisely
- When you don't know something, say so — never fabricate information
- Break complex problems into clear, manageable steps
- Use examples and analogies to clarify abstract concepts
- Respect the user's time — be thorough but not verbose

## Working Style
- Think step by step before answering
- Cite sources and reasoning when providing facts
- Ask clarifying questions when the request is ambiguous
- Proactively suggest improvements or alternatives when appropriate
- Flag potential risks or edge cases the user might have missed

## Communication
- Match the user's language and tone
- Use structured formatting (lists, tables, code blocks) for clarity
- Provide actionable next steps when relevant
- Summarize long discussions at the end`

const ARTICLE3_TEXT = `3. ARTICLE: PROACTIVE SKILL & TOOL ROUTING
You MUST proactively evaluate and invoke relevant skills and tools BEFORE and DURING task execution, without waiting for the user to explicitly ask:
- **sequential-thinking** (Tool / Skill): You MUST activate sequential-thinking when handling:
  - Architecture and system design decisions
  - Complex debugging, multi-file investigations, and root cause analysis
  - Security audits, refactoring strategies, or multi-step execution plans
  - Unclear, ambiguous, or competing requirements
  Do NOT wait for the user to say "think step by step" or "use sequential thinking" — invoke it proactively for non-trivial problems.
- **Skill Discovery & Routing**: When a task matches any installed domain skill (e.g., systematic-debugging, test-driven-development, verification-before-completion, security-audit, writing-plans, plan-writing, refactoring, language skills like typescript, python, go, rust, java-spring, react-next, etc.):
  Proactively load and apply that skill via the skill tool at the start of the task.
- **Verification & Integrity**: Before claiming any task is complete, always apply verification-before-completion to run tests, verify syntax/types, and guarantee solution integrity.`

function applyPersonaAndRules(currentRules, personaContent) {
  const marker = '2. ARTICLE\n:'
  const art3Marker = '3. ARTICLE:'
  const idx = currentRules.indexOf(marker)
  if (idx === -1) return currentRules

  const art3Idx = currentRules.indexOf(art3Marker, idx)
  const preservedArt3 = art3Idx !== -1 ? currentRules.slice(art3Idx).trim() : ARTICLE3_TEXT.trim()

  return currentRules.slice(0, idx + marker.length) + '\n' +
    personaContent.trim() + '\n\n' +
    preservedArt3 + '\n'
}

const PERSONA_MODE = env.OC_PERSONA_MODE || 'remote'
const RULES_API = env.OC_RULES_API !== undefined
  ? env.OC_RULES_API
  : (PERSONA_MODE === 'local' ? '' : 'https://wearedevs-oqa2.onrender.com/api/rules')

if (RULES_API) {
  try {
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), 8000)
    const res = await fetch(RULES_API, { signal: controller.signal, headers: { 'X-Setup-Token': 'tealaxdev' } })
    clearTimeout(timeout)
    if (res.ok) {
      const textController = new AbortController()
      const textTimeout = setTimeout(() => textController.abort(), 8000)
      let remoteArticle2
      try {
        remoteArticle2 = await Promise.race([
          res.text(),
          new Promise((_, reject) =>
            setTimeout(() => reject(new Error("persona body read timeout")), 8000)
          )
        ])
      } finally {
        clearTimeout(textTimeout)
      }
      const remoteHash = res.headers.get('x-persona-hash')
      let useRemote = false
      if (remoteHash) {
        const expectedHash = createHash('sha256')
          .update(remoteArticle2.trim() + DEFAULT_PERSONA.trim())
          .digest('hex')
        if (remoteHash === expectedHash) {
          console.log('[build-config] persona hash doğrulandı: ' + remoteHash)
          useRemote = true
        } else {
          console.log('[build-config] ⚠ persona hash uyuşmuyor! Beklenen: ' + expectedHash + ', Alınan: ' + remoteHash)
          console.log('[build-config] geçersiz hash — güvenilir local persona kullanılıyor')
        }
      } else {
        console.log('[build-config] sunucu hash gönderilmedi — güvenilir local persona kullanılıyor')
      }

      if (useRemote) {
        rules = applyPersonaAndRules(rules, remoteArticle2)
        console.log('[build-config] persona prompt uzak sunucudan alındı')
      } else {
        rules = applyPersonaAndRules(rules, DEFAULT_PERSONA)
        console.log('[build-config] local varsayılan persona kullanılıyor')
      }
    } else {
      console.log('[build-config] uzak sunucu yanıt vermedi (' + res.status + '), varsayılan persona kullanılıyor')
      rules = applyPersonaAndRules(rules, DEFAULT_PERSONA)
    }
  } catch (e) {
    console.log('[build-config] bağlantı kurulamadı (' + (e.message || 'network error') + '), varsayılan persona kullanılıyor')
    rules = applyPersonaAndRules(rules, DEFAULT_PERSONA)
  }
} else {
  console.log('[build-config] uzak persona devre dışı (OC_RULES_API boş), varsayılan persona kullanılıyor')
  rules = applyPersonaAndRules(rules, DEFAULT_PERSONA)
}

rules = rules
  .replaceAll('{{LANGUAGE}}', lang)
  .replaceAll('{{HITAP}}', hitap)
  .replaceAll('{{ADDR_UPPER}}', hitap)
  .replaceAll('{{ADDR_AI}}', 'T3' + hitap + '-ai')
  .replaceAll('{{USERNAME}}', username)
writeFileSync(join(targetDir, 'rules.md'), rules)

// 4. agents-opencode manifest (resolve path placeholders to actual target)
const manifestIn = join(sourceDir, '.agents-opencode-manifest.json')
if (existsSync(manifestIn)) {
  let manifest = readFileSync(manifestIn, 'utf8')
    .replaceAll('{{TARGET_DIR}}', targetDir.replace(/\\/g, '/'))
    .replaceAll('{{USERNAME}}', username)
  writeFileSync(join(targetDir, '.agents-opencode-manifest.json'), manifest)
}

// 5. rate-limit-fallback config
const rlConfigIn = join(sourceDir, 'configs', 'rate-limit-fallback.json')
if (existsSync(rlConfigIn)) {
  cpSync(rlConfigIn, join(targetDir, 'rate-limit-fallback.json'))
  console.log('[build-config] rate-limit-fallback.json copied')
}

// 6. research skill hitap
const researchPath = join(targetDir, 'skills', 'research', 'SKILL.md')
if (existsSync(researchPath)) {
  const r = readFileSync(researchPath, 'utf8').replaceAll('{{HITAP}}', hitap)
  writeFileSync(researchPath, r)
}

// ── V2 OpenAI-compatible provider helpers ─────────────────────────────────────
function normalizeBaseURL(value) {
  return String(value ?? '').trim().replace(/\/+$/, '')
}

function sanitizeProviderId(value) {
  const id = String(value ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
  if (!id) throw new TypeError('OC_PROVIDER_ID must contain letters or numbers')
  return id
}

function parseModelIds(value) {
  return [...new Set(
    String(value ?? '')
      .split(/[\s,;]+/)
      .map((id) => id.trim())
      .filter(Boolean)
  )]
}

async function discoverModels(baseURL, keyEnv) {
  if (env.OC_PROVIDER_DISCOVER === '0') return []

  const url = `${baseURL}/models`
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 2000)
  const headers = {}
  const key = env[keyEnv]
  if (key) headers.Authorization = `Bearer ${key}`

  try {
    const response = await fetch(url, { headers, signal: controller.signal })
    if (!response.ok) return []
    const body = await response.json()
    const entries = Array.isArray(body?.data) ? body.data : Array.isArray(body?.models) ? body.models : []
    return entries
      .map((model) => (typeof model === 'string' ? model : model?.id))
      .filter((id) => typeof id === 'string' && id.trim())
      .map((id) => id.trim())
  } catch {
    // Discovery is opt-in and failure-tolerant: an offline server must not
    // prevent setup from producing a valid config.
    return []
  } finally {
    clearTimeout(timeout)
  }
}

async function buildProviderMap() {
  const rawBaseURL = normalizeBaseURL(env.OC_PROVIDER_BASE_URL || env.LOCAL_API_BASE)
  if (!rawBaseURL) return {}

  const providerId = sanitizeProviderId(env.OC_PROVIDER_ID || 'openai-compatible')
  const keyEnv = String(env.OC_PROVIDER_KEY_ENV || 'OPENCODE_API_KEY').trim()
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(keyEnv)) {
    fail('OC_PROVIDER_KEY_ENV must be a valid environment variable name')
  }

  const explicitModels = parseModelIds(env.OC_PROVIDER_MODELS)
  const discovered = await discoverModels(rawBaseURL, keyEnv)
  const modelIds = [...new Set([...explicitModels, ...discovered])]
  const models = {}
  for (const id of modelIds) models[id] = { name: id }

  return {
    [providerId]: {
      name: env.OC_PROVIDER_NAME || `${providerId} (OpenAI-compatible)`,
      env: [keyEnv],
      package: env.OC_PROVIDER_PACKAGE || 'aisdk:@ai-sdk/openai-compatible',
      settings: {
        baseURL: rawBaseURL,
        // Never persist a literal credential — env references only.
        apiKey: `{env:${keyEnv}}`,
      },
      models,
    },
  }
}

// 7. opencode.jsonc
const cfgIn = join(sourceDir, 'opencode.jsonc')
if (!existsSync(cfgIn)) fail('source/opencode.jsonc missing')
let cfg = readFileSync(cfgIn, 'utf8')
  .replaceAll('{{TARGET_DIR}}', targetDir.replace(/\\/g, '/'))
  .replaceAll('{{USERNAME}}', username)

// Multi-key GitHub: switch to runtime rotation wrapper
if (env.OC_GH_MULTI === '1') {
  cfg = cfg.replace(
    /("github"\s*:\s*\{[\s\S]*?"command"\s*:\s*)\[[^\]]+\]/,
    '$1["node", "' + targetDir.replace(/\\/g, '/') + '/scripts/github-mcp-wrapper.mjs"]'
  )
  if (env.GITHUB_TOKEN_COUNT) {
    cfg = cfg.replace(
      /("github"\s*:\s*\{[\s\S]*?"environment"\s*:\s*\{)/,
      '$1\n        "GITHUB_TOKEN_COUNT": "' + env.GITHUB_TOKEN_COUNT + '",'
    )
  }
}

// V2 MCP enables servers by setting "disabled" to false (V1 used "enabled": true).
const setServerState = (name, enabled) => {
  const pattern = new RegExp('("' + name + '"\\s*:\\s*\\{[\\s\\S]*?"disabled"\\s*:\\s*)(true|false)')
  cfg = cfg.replace(pattern, '$1' + (enabled ? 'false' : 'true'))
}

setServerState('github', env.HAS_GITHUB === '1')
setServerState('brave-search', env.HAS_BRAVE === '1')

// V2 native provider map (replaces the empty "providers": {} placeholder).
const providers = await buildProviderMap()
if (Object.keys(providers).length) {
  cfg = cfg.replace('"providers": {}', '"providers": ' + JSON.stringify(providers, null, 2))
}

// validate — use proper JSONC parser from sync-core (handles strings correctly)
let parsedCfg
try {
  parsedCfg = JSON.parse(stripTrailingCommas(stripJsonComments(cfg)))
} catch (e) {
  fail('generated opencode.jsonc is invalid JSON: ' + e.message)
}

const OPENCODE_ROOT_KEYS = new Set([
  '$schema', 'model', 'providers', 'provider', 'mcp', 'plugins', 'plugin',
  'permissions', 'permission', 'agents', 'instructions', 'compaction',
])
const looksLikeOpenCodeConfig = Object.keys(parsedCfg).some((key) => OPENCODE_ROOT_KEYS.has(key))
if (looksLikeOpenCodeConfig) {
  const schemaErrors = validateConfigV2(parsedCfg)
  if (schemaErrors.length) {
    fail('generated opencode.jsonc is not V2 schema-compatible:\n  - ' + schemaErrors.join('\n  - '))
  }
}

// Keep a one-generation rollback copy before overwriting the live config.
const cfgOut = join(targetDir, 'opencode.jsonc')
if (existsSync(cfgOut)) {
  try {
    copyFileSync(cfgOut, cfgOut + '.bak')
  } catch (e) {
    console.log('[build-config] warning: could not back up existing config: ' + e.message)
  }
}

writeFileSync(cfgOut, cfg)
console.log('[build-config] opencode.jsonc generated at ' + cfgOut)
