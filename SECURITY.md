# Security policy

## Scope

AgentOps is a front-end template with no backend, no authentication layer, no database and no telemetry. Everything it renders is deterministic sample data generated in the browser or at build time. The only outbound request the application makes is to the public OpenRouter model list (`https://openrouter.ai/api/v1/models`), without a key, from the server in `next start` mode or once at build time in the static export. A few settings are kept in `localStorage`; see [docs/getting-started.md](docs/getting-started.md#browser-storage).

Because there is no server-side state, the attack surface is the client bundle itself (dependencies, the inline theme script, rendering of user-entered text) and the sample data.

## Reporting a vulnerability

Open a [GitHub issue](https://github.com/kevindargas/agentops/issues/new/choose) using the bug report template and prefix the title with `security:`. There is no private channel because nothing in this repository holds user data; if you believe a finding should not be public, say so in the issue and keep the details to a minimum until it is fixed.

Please include the affected route or component, the browser, and steps to reproduce.

## Deploying safely

- The app ships without authentication. Put it behind your identity provider before exposing it beyond a trusted network.
- If you deploy with a strict Content Security Policy, allow the inline theme script in `app/layout.tsx` with a nonce or hash.
- Replace `lib/data` before wiring real users so nobody mistakes fixtures for records.

More in [docs/development/deployment.md](docs/development/deployment.md#security-notes).
