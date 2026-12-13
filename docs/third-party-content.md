# Third-Party Content

This project includes or is inspired by content from the following sources.

## Skills

| Skill | Source | License | Changes |
|-------|--------|---------|---------|
| `claude-commit` | Claude Code (Anthropic) | MIT | Adapted to OpenCode SKILL.md format |
| `claude-code-review` | Claude Code (Anthropic) | MIT | Adapted to OpenCode SKILL.md format |
| `claude-debug` | Claude Code (Anthropic) | MIT | Adapted to OpenCode SKILL.md format |
| `claude-simplify` | Claude Code (Anthropic) | MIT | Adapted to OpenCode SKILL.md format |
| `claude-batch` | Claude Code (Anthropic) | MIT | Adapted to OpenCode SKILL.md format |
| `claude-loop` | Claude Code (Anthropic) | MIT | Adapted to OpenCode SKILL.md format |
| `deep-research` | [sanjay3290/ai-skills](https://github.com/sanjay3290/ai-skills/tree/main/skills/deep-research) | MIT | Rewritten to use built-in tools (removed Python/Gemini dependency) |

## Plugins

| Plugin | Source | License | Changes |
|--------|--------|---------|---------|
| `opencode-continue` | [hjzccc/opencode-auto-continue](https://github.com/hjzccc/opencode-auto-continue) | MIT | Extended with loop detection, thinking mode, cooldown |
| `openai-system-merge` | [different-ai/openwork#3970](https://github.com/different-ai/openwork/issues/3970) | MIT | Standalone plugin extracted |
| `anti-killswitch` | [Vincent550102/anti-claude-refusals](https://github.com/Vincent550102/anti-claude-refusals) | No license file upstream | Ported to a typed OpenCode plugin, shipped as a local file plugin |

## MCP Servers

Official `@modelcontextprotocol` packages:

- `@modelcontextprotocol/server-sequential-thinking`
- `@modelcontextprotocol/server-memory`
- `@modelcontextprotocol/server-github`
- `@modelcontextprotocol/server-filesystem`
- `@modelcontextprotocol/server-brave-search`

Community packages (the official fetch and time reference servers are Python-only):

- `fetch-mcp` ([zcaceres/fetch-mcp](https://github.com/zcaceres/fetch-mcp)) | MIT
- `time-mcp` ([yokingma/time-mcp](https://github.com/yokingma/time-mcp)) | MIT
- `grep-mcp` (grep.app GitHub code search client) | MIT

## External Tools Referenced

- [OpenCode](https://opencode.ai) — AI coding assistant platform
- [Cheat Engine](https://www.cheatengine.org/) — Memory scanning (game modding references)
- [Wireshark](https://www.wireshark.org/) — Network protocol analysis
