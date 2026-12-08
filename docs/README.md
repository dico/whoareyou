# WhoareYou Developer Documentation

> Developer reference for the WhoareYou Personal Relationship Manager. For end-user documentation, see the [project README](../README.md).

## Documentation Index

| Document | Description |
|----------|-------------|
| [Architecture](architecture.md) | Tech stack, project structure, backend layers, the app, deployment |
| [Design Guidelines](v2-design.md) | UI rules for the app (Norwegian) |
| [web/README.md](../web/README.md) | The app's folders, components, texts and build rules |
| [Database](database.md) | Schema overview, key tables, migration conventions |
| [API Reference](api.md) | REST endpoints grouped by module |
| [Testing](testing.md) | Unit, API and browser tests, and when to run them |
| [AI agent access](ai-agent.md) | Short-lived API tokens, what an agent may do, recipes |
| [Security](security.md) | Auth flow, tenant isolation, IP security, audit history |
| [Integrations](integrations.md) | MomentGarden import, ipgeolocation.io, SMTP |
| [Family Portal](portal.md) | Portal architecture, guest auth, share links |
| [Relationships](relationships.md) | Storage convention, display logic, suggestions, family tree, consistency |
| [Export](export.md) | Data export formats, JSON field reference, security |
| [TODO](todo.md) | Development backlog: refactoring, known issues, planned improvements |
| [Feature Ideas](feature-ideas.md) | Brainstormed future features, not committed |
| [v2 plan](v2-plan.md) | The plan for v2 (Norwegian): SvelteKit SPA, service layer and events, live updates. Decision log |

## Quick Start for Contributors

### Prerequisites
- Node.js 24 (as in the Docker images)
- MySQL 8+
- Docker (for the dev server, tests and deployment)

### Development Setup
```bash
# Clone
git clone git@github.com:dico/whoareyou.git
cd whoareyou

# API and app in Docker
cp .env.example .env     # Database connection, JWT_SECRET …
docker compose up -d     # app (nginx + API, --watch) and web (Vite with hot reload)

# Or only the app, locally, against a running API
npm run setup            # npm ci in shared/contracts and web
npm run dev:web          # Vite on http://localhost:5173/
```

For a local Vite, set the API's address in `web/.env.local` (`DEV_PROXY_TARGET=http://…`). See [web/README.md](../web/README.md).

### Key Principles
1. **One design system.** Build pages from `web/src/lib/ui`. Read the [Design Guidelines](v2-design.md) and check `/_ui` before making something new.
2. **Contracts first.** Every API answer has a zod schema in `shared/contracts`. Change the route and the contract in the same commit.
3. **Only the owner writes.** Each table has one owner in `backend/src/domain/ownership.ts`; writes go through that area's service.
4. **Tenant isolation.** Every query MUST filter by `tenant_id`.
5. **i18n.** Every user-facing string uses `t('key')`. Add keys to both `web/src/locales/nb.json` and `en.json`.

The project structure is in [Architecture](architecture.md#project-structure).
