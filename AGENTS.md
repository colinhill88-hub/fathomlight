# Fathomlight · PixiJS

Start with [Start](docs/revival/Start.md), the assigned row of the [board](docs/revival/Board.md) and that prompt only. If Colin supplied the prompt, use it directly. The [source map](docs/AI_DEVELOPMENT_HANDOFF.md) is for lookup. Search relevant symbols before reading whole files. Load history only for a specific question.

- Verify the checkout, branch, HEAD and local changes. Preserve others’ work. Use the assigned feature branch. Keep review work local until authorized. Use a PR for integration. Merging deploys to GitHub Pages and requires Colin’s request.
- Preserve `fathomlight.save.v1`. Add optional fields with safe defaults. Use disposable test profiles. Never print save codes. Define bindings only in `src/controls/bindings.ts`. Route new rewards through `grant(...)` in `src/main.ts`.
- Anchor procedural overlays to the painted features they represent. Follow the [art direction](docs/revival/Direction.md) when fitting and lighting assets.
- Original painterly art only, drawn in code or generated. Reserve cyan, violet and magenta for the Choir. Keep procedural fallbacks, optimize for phones and log art in `docs/art/SOURCES.md`. Bundle only public-domain or CC0 audio and log it in `public/audio/CREDITS.md`.
- For implementation use Node 22, `npm ci`, `npm run typecheck`, `npm run build`, `node scripts/test-progression.mjs`. Test real controls against `vite preview`. For Markdown alone check links, instructions and diff. Keep checks in your own checkout.
- Speak plainly. Ask Colin about unresolved design choices. Update the board for status, the map for changed ownership and the direction for lasting decisions. Avoid duplicate session logs.
