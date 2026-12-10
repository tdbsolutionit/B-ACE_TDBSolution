# B-ACE CRM — Project Guide

## Purpose and modules

Internal, tenant-aware CRM for managing customers, sales opportunities/projects,
quotes, tasks, activities, and customer support. The current schema and seed
target an initial internal tenant; treat multi-tenant isolation as a critical
invariant.

- `apps/web`: Next.js CRM UI — dashboard, customers, deals/opportunities,
  projects, quotes, tasks, calendar, reports, users, settings, tickets,
  integrations, search, and profile.
- `apps/api`: NestJS REST API — authentication, authorization, customers,
  opportunities, quotes, users, tasks, dashboard, search, activities, files,
  chat/realtime, settings, roles/teams, stages, tenants, tickets, and
  integrations.
- `packages/shared`: shared Zod schemas/types and business validation.
- `apps/api/prisma`: PostgreSQL schema, migrations, seed, and supplementary
  tenant RLS SQL.

## Technology

- Node.js >=20; npm workspaces; TypeScript 5.9, strict mode.
- Web: Next.js 15, React 19, Tailwind CSS.
- API: NestJS 11, Prisma 6, PostgreSQL; JWT authentication, RBAC, Swagger.
- Shared validation: Zod. Docker Compose provides local PostgreSQL on host
  port 5433.
- Server deployment configuration uses PM2 on Windows and GitHub Actions with
  a self-hosted Windows runner.

## Local development and validation

Prerequisites: Node.js 20+, npm, Docker Desktop. Never copy secrets or customer
data into documentation, logs, commits, or test output.

```bash
docker compose up -d postgres
npm ci
npm run build -w @bace/shared
npm run db:generate
npm run db:migrate
npm run db:seed
npm run dev:api
npm run dev:web
```

The API is on `http://localhost:3001` (Swagger UI at `/docs`); the web app is
on `http://localhost:3000`. Start the API and web in separate terminals.

Useful repository commands:

```bash
npm test                       # API tenant test
npm run lint -w @bace/api      # API TypeScript check
npm run lint -w @bace/web      # Web TypeScript check
npm run build                  # shared, API, then web
npm run db:generate            # generate Prisma client
npm run db:migrate             # Prisma migrate deploy via repo env wrapper
npm run db:seed                # seed the database
```

Database commands can modify data. Do not run migrations, seeding, database
pushes, or destructive database operations without explicit approval.

## Code conventions

- Follow the existing feature-module layout: Nest controllers, services, DTOs,
  and modules under `apps/api/src/<feature>/`; wire API modules in
  `apps/api/src/app.module.ts`.
- Keep TypeScript strict and use existing shared Zod schemas where appropriate.
- Scope business data by the authenticated tenant; derive tenant identity from
  the verified auth context, not client-supplied tenant identifiers.
- Preserve existing Prisma naming/mapping conventions and add schema changes
  through reviewed migrations. Check all affected UI/API surfaces and tests.
- Use focused tests and type-check/build commands. CI runs API tests, API
  TypeScript checking, and shared/API/web builds.
- Use a separate `fix/...` or `perf/...` branch for each approved change and
  conventional commit prefixes (`fix`, `feat`, `refactor`, `test`, `docs`,
  `ci`, `chore`).

## Windows deployment

The current `.github/workflows/deploy.yml` deploys to **production** when a
GitHub Release is published, using a self-hosted Windows x64 runner. It checks
out the release in `C:\apps\bace`, writes runtime environment files from GitHub
Actions secrets, installs dependencies, builds shared/API/web, starts PM2, and
checks the web and API endpoints. `DEPLOY.md` documents PM2 operations and
release practices.

Operational constraints:

- The project owner has stated SSH access is limited to reading logs and
  restarting the CRM service. Do not use SSH to edit files, install/build,
  deploy, run migrations, or access the database. All code changes must go
  through Git and the approved pipeline.
- Do not deploy directly to production. Obtain explicit approval before any
  production release/deployment.
- There is no staging workflow/environment in the inspected repository. Do not
  represent the production release workflow as staging; propose a separate
  staging environment and validated pipeline before using one.
- The current workflow includes `pm2 delete all`, `git reset --hard` and
  `git clean -fd` in the deployment workspace, and runs `prisma db push`.
  These are high-risk operations; review and obtain approval before changing
  or triggering deployment. A database backup step exists but runs after the
  health check, and no automatic rollback is defined in this workflow.
- For the next approved release, use a GitHub Actions PR/CI gate and an
  explicitly configured staging target first. Verify build, health checks,
  backup timing, rollback behavior, runner permissions, and required secrets.
  Keep all secret values out of logs and documentation.

## High-risk areas

- **Migrations/schema:** `apps/api/prisma/schema.prisma`, migration history,
  seed, and deployment DB commands can change persistent data. Review forward
  and rollback implications; never run without approval.
- **Authentication/authorization:** JWT secrets and token handling, global
  guards, RBAC, tenant scoping, and customer/user visibility are security
  boundaries. Do not weaken them to make tests pass.
- **Tenant isolation:** most business records carry `tenantId`. Application
  queries must remain tenant-scoped. `rls.sql` only covers a subset of tables,
  and PostgreSQL table owners bypass RLS unless using a restricted role; RLS is
  an additional layer, not a substitute for application scoping.
- **Quotes/payments:** quote calculations, discounts, VAT, payment terms, and
  monetary types can affect commercial records; require focused regression
  tests and review.
- **Deployment:** production workflow can alter PM2 processes, replace the
  checkout, and synchronize schema. Do not trigger it without explicit
  authorization.
- **Sensitive data:** never print, commit, or copy passwords, tokens, private
  connection details, or customer data. Use environment/secrets management.

## Known technical debt / follow-up

- No staging deployment or automatic rollback is present in the inspected
  workflow. Deployment should be redesigned and validated before the next
  production release.
- Deployment currently relies on `prisma db push` even though versioned Prisma
  migrations exist. Select and document one safe production schema-change
  process before using it.
- RLS covers only selected tables; review its coverage and database role
  behavior before relying on it as a tenant-isolation boundary.
- Automated tests are currently narrow (`apps/api/test/tenant.test.ts`); add
  focused coverage for auth/RBAC, tenant boundaries, quotes, and critical
  workflows as approved work requires.
- The web workspace's lint script is a TypeScript check; the CI workflow does
  not run a separate web lint/test suite.

## Current repository state (2026-12-04)

- Branch is `main`, tracking `origin/main`; the last 20 commits were inspected.
  The latest commits include an Odoo integration page/loading refactor and
  customer import/export and project-detail loading changes.
- The worktree was already dirty at inspection. Existing uncommitted changes
  span root dependency manifests/lockfile and `ecosystem.config.js`, API
  package/schema and common, customers, dashboard, quotes, roles, tasks,
  tenants, tickets, and users; web customer, calendar, dashboard, reports,
  settings/email, tasks, tickets, users, layout, and error handling; plus new
  common services/dashboard DTO files and an email-settings component.
- These pre-existing changes were not inspected, modified, staged, or
  committed. Preserve them and establish their ownership/intended scope before
  starting implementation work.
- No production log path or target module has been provided yet. Before step 2,
  obtain both; read only the requested recent logs through the permitted
  read-only access. Report performance findings with file and line references,
  then wait for approval before modifying code.
- Next step: wait for the owner to confirm this project summary and choose the
  log path/module before proceeding to step 2.
