# Fathomlight · Earth revival

[Board](Board.md) · [Direction](Direction.md) · [First prompt](Movement.md#p01) · [Fieldwork](Fieldwork.md)

Open the Pixi checkout, branch codex/mobile-revival. Start with P01. Copy one fenced block into Codex or Claude. In a continuing session, “Run P02 from docs/revival” is enough. The prompts are work orders, not implementation claims.

## Keep sessions short

- One player-visible outcome per pass. Capture the old behavior, implement, test and compare in the same session. No separate planning round unless a decision blocks the work.
- Follow AGENTS.md. Use the required project context, then go straight to the named code and relevant tests. Reuse the current session’s context and fixtures. Avoid pasting logs, entire source files or the full roadmap into chat.
- Keep a short comparison for changes Colin can see. Ask for feedback at meaningful boundaries such as swim feel, the first reef and the first creature. Continue technical fixes within scope without pausing for each tweak.
- On acceptance update the Board row with one sentence and a durable evidence path if available. Maintain required project records when shipping. Never mark a device test passed from emulation.
- If a fix grows into a second project, preserve the working slice and record the exact remaining dependency. No background rewrites.

## Starting point

The local mobile experiment already changes rendering and hints. Preserve those uncommitted changes. Record HEAD and working changes before comparisons. P00 is folded into P01 and Fieldwork. Prior experimentation is not device certification.
