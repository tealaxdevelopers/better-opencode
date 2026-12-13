---
name: sequential-thinking
description: "think: structured step-by-step reasoning for complex or multi-step problems."
license: MIT
compatibility: opencode
metadata:
  audience: developer
  workflow: reasoning
---

# Sequential Thinking

Use the `sequential-thinking` tool or skill to break down complex problems into structured, sequential steps. This capability is active for all models — providing rigorous step-by-step evaluation, hypothesis generation, and verification.

## When to Use

Activate sequential-thinking proactively for:

- **Complex debugging**: Multiple possible root causes, race conditions, or hard-to-reproduce bugs.
- **Architecture & system design**: Evaluating trade-offs between architectural approaches, state structures, or APIs.
- **Code review & security analysis**: Examining edge cases, error recovery, sanitization, and potential vulnerabilities.
- **Multi-step execution planning**: Orchestrating complex refactors with multiple interdependent stages.
- **Root cause analysis**: Tracing symptoms through call stacks and asynchronous boundaries back to core triggers.
- **Trade-off analysis**: Comparing pros, cons, and performance implications of different algorithms or designs.

## When NOT to Use

Skip sequential-thinking for:

- Simple single-file reads, typo fixes, or straightforward edits.
- Standard search operations (grep, glob).
- Trivial scripts or basic command executions.

## Execution Method

Break down the problem using progressive reasoning steps:

```json
{
  "thought": "Analyzing initial symptoms: state mismatch during concurrent writes",
  "thoughtNumber": 1,
  "totalThoughts": 3,
  "nextThoughtNeeded": true
}
```

Each stage builds on previous findings:
1. Identify facts, invariants, and failure symptoms.
2. Formulate and test alternative hypotheses against code evidence.
3. Validate chosen solution before proceeding to implementation.
