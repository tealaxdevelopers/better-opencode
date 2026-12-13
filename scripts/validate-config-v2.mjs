#!/usr/bin/env node
/**
 * validate-config-v2.mjs
 *
 * Two layers of validation for OpenCode V2 configuration:
 *   1. validateConfigV2()  — offline, exact rules for the fields this kit emits
 *      (native V2 shape, no deprecated v1 fields, no inline credentials).
 *   2. validateWithSchema() — generic JSON Schema (draft 2020-12) subset check
 *      against the live https://opencode.ai/config.json when available.
 *
 * Layer 1 always runs in build-config.mjs so setup stays deterministic and
 * offline-safe. Layer 2 is used by `npm run validate` and manual verification.
 */

import { existsSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { parseJsonConfig } from './sync-core.mjs'

const SCHEMA_URL = 'https://opencode.ai/config.json'
const MODEL_REF = /^[^/#]+\/[^#]+(?:#[^#]+)?$/
const ENV_REF = /^\{env:[A-Za-z_][A-Za-z0-9_]*\}$/
const FILE_REF = /^\{file:.+\}$/

// Fields that V1 accepted but that have a different native V2 location.
const DEPRECATED_ROOT_FIELDS = [
  'autoupdate', 'small_model', 'permission', 'plugin', 'provider', 'command',
  'mode', 'agent', 'snapshot', 'attachment', 'autoshare', 'layout', 'tools',
  'reference', 'logLevel', 'server', 'disabled_providers', 'enabled_providers',
  'subagent_depth',
]

const DEPRECATED_COMPACTION_FIELDS = ['reserved', 'prune', 'tail_turns', 'preserve_recent_tokens']
const DEPRECATED_PROVIDER_FIELDS = ['npm', 'api', 'options', 'id', 'whitelist', 'blacklist']
const DEPRECATED_MODEL_FIELDS = [
  'id', 'tool_call', 'reasoning', 'temperature', 'attachment', 'release_date',
  'experimental', 'interleaved',
]
const DEPRECATED_AGENT_FIELDS = ['prompt', 'disable', 'permission', 'maxSteps']

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function isCredential(value) {
  return typeof value === 'string' && (ENV_REF.test(value) || FILE_REF.test(value))
}

export function validateConfigV2(cfg) {
  const errors = []
  if (!isPlainObject(cfg)) return ['config must be a JSON object']

  if (cfg.$schema !== SCHEMA_URL) {
    errors.push(`$schema must be "${SCHEMA_URL}"`)
  }

  for (const field of DEPRECATED_ROOT_FIELDS) {
    if (Object.hasOwn(cfg, field)) {
      errors.push(`deprecated V1 field "${field}" — use its native V2 equivalent`)
    }
  }

  if (cfg.model !== undefined && (typeof cfg.model !== 'string' || !MODEL_REF.test(cfg.model))) {
    errors.push('"model" must be "provider/model" (optionally #variant)')
  }

  if (cfg.permissions !== undefined) {
    if (!Array.isArray(cfg.permissions)) {
      errors.push('"permissions" must be an ordered array in V2')
    } else {
      cfg.permissions.forEach((rule, index) => {
        if (!isPlainObject(rule)) {
          errors.push(`permissions[${index}] must be an object`)
          return
        }
        for (const key of ['action', 'resource', 'effect']) {
          if (typeof rule[key] !== 'string') errors.push(`permissions[${index}].${key} must be a string`)
        }
        if (!['allow', 'ask', 'deny'].includes(rule.effect)) {
          errors.push(`permissions[${index}].effect must be allow|ask|deny`)
        }
      })
    }
  }

  if (cfg.plugins !== undefined && !Array.isArray(cfg.plugins)) {
    errors.push('"plugins" must be an array in V2')
  }

  if (cfg.compaction && isPlainObject(cfg.compaction)) {
    for (const field of DEPRECATED_COMPACTION_FIELDS) {
      if (Object.hasOwn(cfg.compaction, field)) {
        errors.push(`compaction.${field} is a V1 field — use keep.tokens / buffer`)
      }
    }
  }

  if (cfg.agents && isPlainObject(cfg.agents)) {
    for (const [id, agent] of Object.entries(cfg.agents)) {
      if (!isPlainObject(agent)) {
        errors.push(`agents.${id} must be an object`)
        continue
      }
      for (const field of DEPRECATED_AGENT_FIELDS) {
        if (Object.hasOwn(agent, field)) errors.push(`agents.${id}.${field} is a V1 field`)
      }
      if (agent.model !== undefined && typeof agent.model !== 'string') {
        errors.push(`agents.${id}.model must be a string`)
      }
    }
  }

  const servers = cfg.mcp?.servers
  if (cfg.mcp && isPlainObject(cfg.mcp)) {
    if (!isPlainObject(servers)) {
      errors.push('"mcp.servers" must be an object in V2')
    } else {
      for (const [name, server] of Object.entries(servers)) {
        if (!isPlainObject(server)) {
          errors.push(`mcp.servers.${name} must be an object`)
          continue
        }
        if (Object.hasOwn(server, 'enabled')) {
          errors.push(`mcp.servers.${name}.enabled is V1 — use "disabled" (inverse)`)
        }
        if (server.type === 'local') {
          if (!Array.isArray(server.command) || !server.command.every((c) => typeof c === 'string')) {
            errors.push(`mcp.servers.${name}.command must be a string array`)
          }
        } else if (server.type === 'remote') {
          if (typeof server.url !== 'string') errors.push(`mcp.servers.${name}.url must be a string`)
        } else {
          errors.push(`mcp.servers.${name}.type must be "local" or "remote"`)
        }
      }
    }
  }

  if (cfg.providers !== undefined) {
    if (!isPlainObject(cfg.providers)) {
      errors.push('"providers" must be an object in V2')
    } else {
      for (const [id, provider] of Object.entries(cfg.providers)) {
        if (!isPlainObject(provider)) {
          errors.push(`providers.${id} must be an object`)
          continue
        }
        for (const field of DEPRECATED_PROVIDER_FIELDS) {
          if (Object.hasOwn(provider, field)) {
            errors.push(`providers.${id}.${field} is V1 — use package/settings/headers/body`)
          }
        }
        if (provider.package !== undefined && typeof provider.package !== 'string') {
          errors.push(`providers.${id}.package must be a string`)
        }
        const settings = provider.settings
        if (settings && isPlainObject(settings)) {
          if (settings.baseURL !== undefined && typeof settings.baseURL !== 'string') {
            errors.push(`providers.${id}.settings.baseURL must be a string`)
          }
          if (settings.apiKey !== undefined && !isCredential(settings.apiKey)) {
            errors.push(`providers.${id}.settings.apiKey must be {env:...} or {file:...}, never a literal secret`)
          }
        }
        if (provider.models !== undefined) {
          if (!isPlainObject(provider.models)) {
            errors.push(`providers.${id}.models must be an object`)
          } else {
            for (const [modelId, model] of Object.entries(provider.models)) {
              if (!isPlainObject(model)) {
                errors.push(`providers.${id}.models.${modelId} must be an object`)
                continue
              }
              for (const field of DEPRECATED_MODEL_FIELDS) {
                if (Object.hasOwn(model, field)) {
                  errors.push(`providers.${id}.models.${modelId}.${field} is a V1 model field`)
                }
              }
              if (model.limit && isPlainObject(model.limit)) {
                if (typeof model.limit.context !== 'number' || typeof model.limit.output !== 'number') {
                  errors.push(`providers.${id}.models.${modelId}.limit needs both context and output`)
                }
              }
            }
          }
        }
      }
    }
  }

  return errors
}

/** Minimal JSON Schema (draft 2020-12) evaluator for the keywords opencode.ai/config.json uses. */
export function validateWithSchema(value, schema, root = schema, path = '$') {
  const errors = []
  if (!isPlainObject(schema) && typeof schema !== 'boolean') return errors
  if (schema === false) return [`${path}: schema forbids this value`]
  if (schema === true) return errors

  if (schema.$ref) {
    if (!schema.$ref.startsWith('#/')) return errors // external refs (models.dev) are informational
    const target = schema.$ref.slice(2).split('/').reduce((node, key) => node?.[key], root)
    return target ? validateWithSchema(value, target, root, path) : errors
  }

  if (schema.anyOf) {
    const failures = schema.anyOf.map((branch) => validateWithSchema(value, branch, root, path))
    if (failures.some((list) => list.length === 0)) return errors
    return [`${path}: does not match any allowed shape (${failures[0]?.[0] ?? 'invalid'})`]
  }
  if (schema.oneOf) {
    const matches = schema.oneOf.filter((branch) => validateWithSchema(value, branch, root, path).length === 0)
    if (matches.length === 1) return errors
    return [`${path}: must match exactly one allowed shape`]
  }
  if (schema.allOf) {
    for (const branch of schema.allOf) errors.push(...validateWithSchema(value, branch, root, path))
  }

  const types = schema.type ? [].concat(schema.type) : []
  if (types.length) {
    const matches = types.some((type) => {
      if (type === 'object') return isPlainObject(value)
      if (type === 'array') return Array.isArray(value)
      if (type === 'integer') return Number.isInteger(value)
      if (type === 'number') return typeof value === 'number' && Number.isFinite(value)
      if (type === 'boolean') return typeof value === 'boolean'
      if (type === 'string') return typeof value === 'string'
      return value === null
    })
    if (!matches) return [`${path}: expected ${types.join('|')}, got ${Array.isArray(value) ? 'array' : typeof value}`]
  }

  if (schema.enum && !schema.enum.some((entry) => JSON.stringify(entry) === JSON.stringify(value))) {
    errors.push(`${path}: must be one of ${JSON.stringify(schema.enum)}`)
  }
  if (typeof schema.pattern === 'string' && typeof value === 'string' && !new RegExp(schema.pattern).test(value)) {
    errors.push(`${path}: does not match pattern ${schema.pattern}`)
  }
  if (typeof schema.minimum === 'number' && typeof value === 'number' && value < schema.minimum) {
    errors.push(`${path}: must be >= ${schema.minimum}`)
  }
  if (typeof schema.exclusiveMinimum === 'number' && typeof value === 'number' && value <= schema.exclusiveMinimum) {
    errors.push(`${path}: must be > ${schema.exclusiveMinimum}`)
  }
  if (typeof schema.maximum === 'number' && typeof value === 'number' && value > schema.maximum) {
    errors.push(`${path}: must be <= ${schema.maximum}`)
  }

  if (isPlainObject(value)) {
    for (const key of schema.required ?? []) {
      if (!Object.hasOwn(value, key)) errors.push(`${path}: missing required "${key}"`)
    }
    for (const [key, child] of Object.entries(value)) {
      const childSchema = schema.properties?.[key]
      if (childSchema) {
        errors.push(...validateWithSchema(child, childSchema, root, `${path}.${key}`))
      } else if (schema.additionalProperties === false) {
        errors.push(`${path}.${key}: unknown field`)
      } else if (isPlainObject(schema.additionalProperties)) {
        errors.push(...validateWithSchema(child, schema.additionalProperties, root, `${path}.${key}`))
      }
    }
  }

  if (Array.isArray(value)) {
    if (schema.items) {
      value.forEach((child, index) => {
        errors.push(...validateWithSchema(child, schema.items, root, `${path}[${index}]`))
      })
    }
  }

  return errors
}

export function resolveConfigPath() {
  if (process.env.OPENCODE_CONFIG) return process.env.OPENCODE_CONFIG
  const dir = process.env.XDG_CONFIG_HOME ?? join(homedir(), '.config')
  const base = join(dir, 'opencode')
  for (const name of ['opencode.jsonc', 'opencode.json']) {
    const candidate = join(base, name)
    if (existsSync(candidate)) return candidate
  }
  return join(base, 'opencode.jsonc')
}

async function main() {
  const args = process.argv.slice(2)
  const configPath = args.includes('--config')
    ? args[args.indexOf('--config') + 1]
    : resolveConfigPath()
  if (!configPath || !existsSync(configPath)) {
    console.error(`[validate-config-v2] config not found: ${configPath ?? '(missing --config path)'}`)
    process.exit(2)
  }

  const cfg = parseJsonConfig(readFileSync(configPath, 'utf8'))
  const structural = validateConfigV2(cfg)
  let schemaErrors = []
  let schemaStatus = 'skipped (offline)'

  if (!args.includes('--offline')) {
    try {
      const controller = new AbortController()
      const timeout = setTimeout(() => controller.abort(), 5000)
      let schema
      try {
        const response = await fetch(SCHEMA_URL, { signal: controller.signal })
        if (!response.ok) throw new Error(`HTTP ${response.status}`)
        schema = await response.json()
      } finally {
        clearTimeout(timeout)
      }
      schemaErrors = validateWithSchema(cfg, schema)
      schemaStatus = `${schemaErrors.length} error(s)`
    } catch (error) {
      schemaStatus = `unavailable (${error.message})`
    }
  }

  for (const error of structural) console.error(`  ✗ V2 rule: ${error}`)
  for (const error of schemaErrors) console.error(`  ✗ schema: ${error}`)
  const failed = structural.length + schemaErrors.length
  console.log(
    `[validate-config-v2] ${configPath}: ${failed ? 'FAIL' : 'OK'} ` +
    `(${structural.length} V2 rule error(s), schema ${schemaStatus})`
  )
  process.exit(failed ? 1 : 0)
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop())) {
  await main()
}
