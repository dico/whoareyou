# WhoareYou Developer Documentation

> Developer reference for the WhoareYou Personal Relationship Manager. For end-user documentation, see the [project README](../README.md).

## Documentation Index

Start with [CLAUDE.md](../CLAUDE.md): what to read for what you touch, and how docs are kept.

| Document | Description |
|----------|-------------|
| [Principles](principles.md) | App-standard v1: the shared rules for all the owner's apps, plus this app's additions |
| [Conventions](conventions.md) | Code rules for backend and app: one place per thing, layers, done means |
| [Design Guidelines](design.md) | UI rules for the app (Norwegian) |
| [web/README.md](../web/README.md) | The app's folders, component catalogue, texts and build rules |
| [Features](features.md) | How each area behaves: people, posts, groups, map, household, cleanup, export, settings |
| [Gifts](gifts.md) | The gift plan, products, wishlists and the gift card |
| [Relationships](relationships.md) | Storage convention, display logic, suggestions, family tree, consistency |
| [Architecture](architecture.md) | Tech stack, project structure, backend layers, the app, deployment |
| [Database](database.md) | Schema overview, key tables, migration conventions |
| [API Reference](api.md) | REST endpoints grouped by module |
| [Security](security.md) | Index, principles and audit log; split into auth, access, network and public |
| [Security model](security-model.md) | What is public on purpose, trust boundaries, accepted risks |
| [Review log](review-log.md) | One line per `/app-review` |
| [Testing](testing.md) | Unit, API and browser tests, and when to run them |
| [AI agent access](ai-agent.md) | Short-lived API tokens, what an agent may do, recipes |
| [Integrations](integrations.md) | MomentGarden import, DB-IP (countries), SMTP, Brreg, Monica |
| [Family Portal](portal.md) | Portal architecture, guest auth, share links (switched off until it has pages) |
| [Photo books](books.md) | The book API and `layout_options` (no pages yet) |
| [Export](export.md) | Data export formats, JSON field reference, security |
| [TODO](todo.md) | Open work: owner's requests, phase 8 pages, product and technical |
| [Feature Ideas](feature-ideas.md) | Brainstormed future features, not committed |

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
1. **One design system.** Build pages from `web/src/lib/ui`. Read the [Design Guidelines](design.md) and check the catalogue in [web/README.md](../web/README.md#catalogue-libui) before making something new.
2. **Contracts first.** Every API answer has a zod schema in `shared/contracts`. Change the route and the contract in the same commit.
3. **Only the owner writes.** Each table has one owner in `backend/src/domain/ownership.ts`; writes go through that area's service.
4. **Tenant isolation.** Every query MUST filter by `tenant_id`.
5. **i18n.** Every user-facing string uses `t('key')`. Add keys to both `web/src/locales/nb.json` and `en.json`.

The full rules are in [Conventions](conventions.md), and the project structure in [Architecture](architecture.md#project-structure).
