# Contributing to AgentOps

Thanks for taking the time. AgentOps is a UI template, so most contributions are new surfaces, fixes to existing ones, or documentation. Small, focused pull requests are easiest to review.

## Before you start

- Open an issue first for anything larger than a bug fix so the scope is agreed before you write code.
- Read [docs/development/conventions.md](docs/development/conventions.md). It is the house style: Base UI not Radix, `render` prop not `asChild`, `clock()` for every timestamp, tokens instead of palette classes, `PageHeader` and `StatGrid` on every page, `createListStore` for every client-mutable list, truthful toasts, confirmed destructive actions, and an audit event for every mutation.
- Adding a page? Follow [docs/development/adding-a-module.md](docs/development/adding-a-module.md).

## Local setup

```bash
pnpm install
pnpm dev
```

Node 20 or newer and pnpm 9 or newer. No environment variables or API keys are needed.

## Before you open a pull request

```bash
pnpm typecheck && pnpm lint && pnpm test
pnpm format
```

- Put tests next to the code as `*.test.ts` or `*.test.tsx`. Data changes must keep `lib/data/integrity.test.ts` green.
- Keep sample data deterministic: seeded generators and `clock()`, never `Date.now()` or `Math.random()` in render or data modules.
- Update the docs under `docs/` when behaviour changes; the README and the feature guides are expected to match the code.
- Copy style: no em or en dashes, no emoji, sentence case headings except product names.

## Reporting bugs and requesting features

Use the [issue templates](.github/ISSUE_TEMPLATE/). For a bug, include the route, the browser and a screenshot if the problem is visual. For a feature, describe the operator workflow it supports.

## License

By contributing you agree that your contributions are licensed under the [MIT License](LICENSE).
