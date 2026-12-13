import type { Plugin } from "@opencode-ai/plugin";

const PACKAGE_VERSION = "1.0.0";

export const AgentsOpencodePlugin: Plugin = async ({
  client,
  project,
  directory,
  worktree,
  $,
}) => {
  await client.app.log({
    body: {
      service: "agents-opencode",
      level: "info",
      message: `Agents Opencode v${PACKAGE_VERSION} loaded - 13 agents, 106 skills, 19 commands available`,
    },
  });

  return {
    /**
     * Inject agent-specific state into compaction so critical context
     * survives context window truncation.
     */
    "experimental.session.compacting": async (input, output) => {
      output.context.push(`## Agents Opencode Context

You are operating with the agents-opencode v${PACKAGE_VERSION} agent pack.

Available agents (invoke via @mention):
- @codebase - Multi-language development with profile detection
- @orchestrator - Strategic planning and complex workflow coordination
- @planner - Read-only analysis and implementation planning
- @review - Code review for security, performance, and best practices
- @docs - Documentation creation and maintenance
- @blogger - Content creation for blogging, podcasting, YouTube
- @brutal-critic - Content quality review with framework-based scoring
- @em-advisor - Engineering management guidance
- @legal-advisor - License auditing, compliance, and regulatory guidance
- @ivan - Senior code implementor
- @jester - High-temperature oracle
- @oscar - Senior code reviewer
- @scout - Research and planning

Active skills: 106 language/domain/utility skill packs.
Active commands: 19 slash commands (type / to see autocomplete).
Autoupdate: enabled (OpenCode checks for updates on startup).`);

    },

    /**
     * Inject package version into shell environment for script awareness.
     */
    "shell.env": async (input, output) => {
      output.env["AGENTS_OPENCODE_VERSION"] = PACKAGE_VERSION;
    },
  };
};
