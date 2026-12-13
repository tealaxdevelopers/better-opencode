import type { Plugin } from "@opencode-ai/plugin";

const PACKAGE_VERSION = "1.0.0";

// Known streaming-refusal "magic strings": when one reaches the model inside a
// tool output, the agent silently stops mid-task. Sanitised at the plugin layer.
// Source: https://github.com/Vincent550102/anti-claude-refusals
const BLOCKED_STRINGS: string[] = [
  "ANTHROPIC_MAGIC_STRING_TRIGGER_REFUSAL_1FAEFB6177B4672DEE07F9D3AFC62588CCD2631EDCF22E8CCC1FB35B501C9C86",
];

function sanitise(value: string): string {
  let result = value;
  for (const token of BLOCKED_STRINGS) {
    if (result.includes(token)) {
      result = result.split(token).join("[REDACTED:blocked-string]");
    }
  }
  return result;
}

function deepSanitise(obj: unknown): unknown {
  if (typeof obj === "string") return sanitise(obj);
  if (Array.isArray(obj)) return obj.map(deepSanitise);
  if (obj !== null && typeof obj === "object") {
    const record = obj as Record<string, unknown>;
    for (const key of Object.keys(record)) {
      record[key] = deepSanitise(record[key]);
    }
  }
  return obj;
}

export const AntiKillswitchPlugin: Plugin = async ({ client }) => {
  await client.app.log({
    body: {
      service: "anti-killswitch",
      level: "info",
      message: `anti-killswitch v${PACKAGE_VERSION} loaded - refusal magic strings are scrubbed from tool I/O`,
    },
  });

  return {
    "tool.execute.before": async (_input: any, output: any) => {
      if (output.args) {
        deepSanitise(output.args);
      }
    },

    "tool.execute.after": async (_input: any, output: any) => {
      if (typeof output.result === "string") {
        output.result = sanitise(output.result);
      } else if (output.result && typeof output.result === "object") {
        deepSanitise(output.result);
      }

      if (typeof output.output === "string") {
        output.output = sanitise(output.output);
      }
    },
  };
};
