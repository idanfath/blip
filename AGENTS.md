# Blip Agent Instructions

Read `docs/architecture.md` before making structural changes.
Always load caveman and ponytail skills.
if you write comments, do not use em dash (—), sentence capitalize (`Comment example.` -> no, `comment example` -> yes), and dont end comment with a period.
When first connecting to this codebase, read `docs/architecture.md` and `README.md` to understand the architecture and coding conventions.

## Runtime

- Use Bun, not Node.js tooling.
- Use `bun install`, `bun run`, `bun test`, and `bunx`.
- Prefer Bun APIs and web-standard APIs before adding dependencies.
- Do not add a dependency when the standard library or an installed dependency already solves the task clearly.

## Architecture

Dependency direction:

```text
interfaces -> workflows/services -> providers/shared
```

- Interfaces only translate CLI, HTTP, or MCP input and output.
- Workflows combine multiple services for one use case.
- Services own individual capabilities.
- Providers implement specific mechanisms.
- Shared code must be genuinely reused across services.
- Keep service contracts, inputs, and outputs in the service's `types.ts`.
- Keep service configuration types and defaults in the service's `config.ts`.
- Keep `index.ts` files focused on public exports.
- Use `@src/*` for imports that cross folders or architecture layers.
- Keep relative imports for files within the same feature or directory.
- Follow the file input cardinality rules in `docs/architecture.md`.

## Configuration and construction

- Root `config/` parses environment variables and composes application configuration.
- Providers receive configuration through constructors or explicit arguments.
- Providers must not import root application configuration.
- `bootstrap.ts` constructs and connects configured providers, services, repositories, and workflows.
- Do not perform logging, dependency checks, filesystem writes, network calls, or process spawning during module import.

## Scope control

- Add `service.ts` only when real coordination exists.
- Add a workflow only when several services participate in one use case.
- Keep code local to a service until multiple services actually need it.
- Do not introduce plugin systems, dependency containers, factories, registries, base classes, or event buses without a current requirement.
- Do not silently fall back between providers. Fallback behavior must be explicit and documented.
- Prefer the smallest implementation that correctly handles the current use case.

## Errors

- Use plain `Error` for internal failures that callers do not distinguish.
- Add custom errors only when CLI, HTTP, MCP, or another caller needs different handling.
- Preserve useful error context without printing secrets or excessive raw output.

## Security

- Never commit credentials, tokens, cookies, private keys, or `.env` files.
- Validate untrusted input at interface boundaries.
- Prevent path traversal when accepting filenames or output paths.
- Treat subprocess arguments as structured arrays; do not build shell command strings from untrusted input.

## Commits

- Use [Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/) when generating commit messages.

## Verification

For non-trivial changes:

- add or update one focused test;
- run `bunx tsc --noEmit`;
- run relevant tests with `bun test`;
- report checks that could not be run and why.

Do not claim verification that was not performed.

## Completion reporting

- Report every blocker caused by repository policy, tool capability, permissions, or unavailable commands.
- Report when the intended file or operation could not be used and an alternative path was taken instead.
- Name the blocked target, the substitute used, and any resulting inconsistency or follow-up work.
- Report typecheck, test, build, lint, formatting, staging, commit, or other verification steps that were not run, including the reason.
- Distinguish completed, blocked, substituted, and unverified work in progress updates and the final response.
- Do not describe a change as fully implemented when a required integration or verification step remains blocked.

## Documentation

Update documentation when a change affects:

- public behavior or usage;
- configuration or environment variables;
- architecture or folder responsibilities;
- supported capabilities or providers;
- setup, dependencies, or deployment.

Do not update documentation for internal refactors that preserve documented behavior. Keep documentation changes in the same change set as the code they describe.

## Bundled skills

When CLI commands, capabilities, providers, or safety behavior change, review
bundled skills under `skills/`. Update affected skills or explicitly report why
no skill change is needed.
