# GearLoop diagrams — IT3180 Group 7

Open an SVG to review the diagram or its PlantUML source to edit it. Story IDs indicate scope, **not implementation or acceptance**. Use cases and classes describe the intended domain, not a list of live routes or TypeScript classes. Activities and sequences distinguish current behavior from planned steps. The ERD describes storage, not permissions or workflows.

## Checklist evidence

The local workbook `docs/presentation/172880_SE_xx_Checklist_Template.xlsx` is untracked. Link evidence manually in the **Checklist** sheet, column O. Use `docs/architecture/diagrams/README.md` for the overview and copy the repository-relative SVG paths below into the corresponding rows.

- **Item 6 — UML Diagrams:** 15 diagrams across **six types**: 1 use case, 6 activity, 2 class, 4 sequence, 1 component and 1 deployment. Do not count the Mermaid state diagrams as activities.
- **Item 7 — Database ERD:** one schema in three overlapping views. Include all three paths plus `docs/architecture/database-design.md`, `prisma/schema.prisma` and `prisma/migrations/`. Repeated entities provide context, not additional tables.

| Item / type | SVG evidence path | Source | Scope and related stories | Main inputs |
| --- | --- | --- | --- | --- |
| 6 · Use case | [docs/architecture/diagrams/use-case-overview.svg](./use-case-overview.svg) | [PUML](./use-case-overview.puml) | Guest and role goals, US-001–US-013 | Stories, decisions |
| 6 · Activity | [docs/architecture/diagrams/activity-booking-approval.svg](./activity-booking-approval.svg) | [PUML](./activity-booking-approval.puml) | Owner approval or rejection, US-005–US-007, US-009 | Booking, API §§4, 8 |
| 6 · Activity | [docs/architecture/diagrams/activity-booking-cancellation.svg](./activity-booking-cancellation.svg) | [PUML](./activity-booking-cancellation.puml) | Pre-pickup cancellation, US-008, US-009 | Booking, Q5–Q6 |
| 6 · Activity | [docs/architecture/diagrams/activity-deposit-auto-release.svg](./activity-deposit-auto-release.svg) | [PUML](./activity-deposit-auto-release.puml) | Release on read, US-009, US-011 | Deposits, Q4 |
| 6 · Activity | [docs/architecture/diagrams/activity-pickup-return.svg](./activity-pickup-return.svg) | [PUML](./activity-pickup-return.puml) | Condition reports, US-010, US-011 | Handover, Q7 |
| 6 · Activity | [docs/architecture/diagrams/activity-damage-claim-resolution.svg](./activity-damage-claim-resolution.svg) | [PUML](./activity-damage-claim-resolution.puml) | Review and intended settlement, US-009, US-012 | Claims, API §§6–7 |
| 6 · Activity | [docs/architecture/diagrams/activity-admin-moderation.svg](./activity-admin-moderation.svg) | [PUML](./activity-admin-moderation.puml) | Intended account and listing controls, US-013 | Stories, Q9–Q10 |
| 6 · Class | [docs/architecture/diagrams/class-rental-domain.svg](./class-rental-domain.svg) | [PUML](./class-rental-domain.puml) | Roles, listings, calendar and ledger, US-001–US-009 | Stories, schema |
| 6 · Class | [docs/architecture/diagrams/class-handover-claims.svg](./class-handover-claims.svg) | [PUML](./class-handover-claims.puml) | Evidence and disputes, US-009–US-012 | Stories, schema |
| 6 · Sequence | [docs/architecture/diagrams/sequence-concurrent-booking.svg](./sequence-concurrent-booking.svg) | [PUML](./sequence-concurrent-booking.puml) | Competing requests and rollback, US-005, US-006, US-009 | Booking, API §4 |
| 6 · Sequence | [docs/architecture/diagrams/sequence-damage-claim-resolution.svg](./sequence-damage-claim-resolution.svg) | [PUML](./sequence-damage-claim-resolution.puml) | Admin review and planned award, US-009, US-012 | Claims, API §§6–8 |
| 6 · Sequence | [docs/architecture/diagrams/sequence-pickup-return.svg](./sequence-pickup-return.svg) | [PUML](./sequence-pickup-return.puml) | Handover writes, US-010, US-011 | Handover, API §5.1 |
| 6 · Sequence | [docs/architecture/diagrams/sequence-authentication-authorization.svg](./sequence-authentication-authorization.svg) | [PUML](./sequence-authentication-authorization.puml) | Login, session and access checks, US-001 | Auth, API §3 |
| 6 · Component | [docs/architecture/diagrams/component-system.svg](./component-system.svg) | [PUML](./component-system.puml) | Application layers supporting US-001–US-013 | Overview, ADR-006 |
| 6 · Deployment | [docs/architecture/diagrams/deployment-local-docker.svg](./deployment-local-docker.svg) | [PUML](./deployment-local-docker.puml) | Local runtime for US-001–US-013 | Compose, Dockerfile |
| 7 · ERD | [docs/architecture/diagrams/erd-identity-catalog.svg](./erd-identity-catalog.svg) | [PUML](./erd-identity-catalog.puml) | Accounts, catalog and policies, US-001–US-004 | Schema, migrations |
| 7 · ERD | [docs/architecture/diagrams/erd-rental-transaction.svg](./erd-rental-transaction.svg) | [PUML](./erd-rental-transaction.puml) | Reservations, ledger and notifications, US-005–US-009 | Schema, migrations |
| 7 · ERD | [docs/architecture/diagrams/erd-handover-administration.svg](./erd-handover-administration.svg) | [PUML](./erd-handover-administration.puml) | Reports, claims and audit, US-010–US-013 | Schema, migrations |

## Inputs and discrepancies

Follow the [source hierarchy](../../README.md) §3. The [stories](../../user-stories/gearloop_user_stories.md) and [specifications](../../user-stories/gearloop_user_story_specs.md) define requirements. The [task plan](../../planning/gearloop_project_plan.md) and checklist use Sprint 0–3, not the six weekly sprints in the [roadmap](../../planning/sprints/ROADMAP.md). See [backlog](../../planning/backlog.md) §§2, 5: use the dated Q1–Q14 decisions, not older proposals or fallback text. Cross-check the [API contract](../api-contract.md) against [routes](../../../src/app/api/) and services.

- **Booking:** [booking.service.ts](../../../src/server/services/booking.service.ts) reserves every requested `FREE` day or rolls back. Story `REQUESTED` means pending: creation starts at `REQUESTED` and commits at `DEPOSIT_HELD`; owner decisions accept either. Story `CONFIRMED` is `APPROVED`. Q3 excludes 24-hour expiry, `EXPIRED` and `NTF-004`.
- **Deposits:** Q1 sets 20–50% of `replacementValueVnd`, not rent. Story `HOLD` is a positive `DEPOSIT_HELD` entry in the simulated `DepositLedger`. Per ADR-009, rejection and pre-pickup cancellation free days and append `RELEASE` for the remaining hold (historical `VOID` entries remain intact). Q5–Q6 specify a late-cancellation warning, not a fee, and an owner cancellation strike, not a cash penalty. Per ADR-010, owner cancellation of an `APPROVED` booking logs the strike, sets `rentalRefundPolicyVnd` (simulated 100% rent refund), and issues a one-time 10% `RentalVoucher` (restored if a booking using it is rejected/cancelled).
- **Handover:** [condition-report.service.ts](../../../src/server/services/condition-report.service.ts) follows US-010/011 and API §5.1: the renter confirms pickup, then the owner moves `PICKED_UP` directly to `RETURNED`. [Database design](../database-design.md) §5 instead lists owner pickup and diagrams `RETURN_PENDING`. Neither the schema nor these booking and handover flows implement `PickupPoint` selection or one-time handover codes (E-R8/E-R6).
- **Claims:** [claim-review.service.ts](../../../src/server/services/claim-review.service.ts) supports the admin queue and `OPEN → UNDER_REVIEW` via `POST /api/admin/claims/:id/review`, not settlement. Claim creation and `POST /api/admin/claims/:id/resolve` have no handlers. BR-012-01 allows resolution from `OPEN` or `UNDER_REVIEW` while the booking is `RETURNED`; database design §5 shows `DISPUTED` before `RESOLVED`. API §6 requires `UNDER_REVIEW` and an integer `amountAwardedVnd` capped at the deposit, not the story’s 0–100% input. [error-catalog.ts](../../../src/lib/error-catalog.ts) still describes `ERR-USR-019` as a percent-range error, conflicting with API §6’s VND amount validation. Prisma has one `RESOLVED` claim status, not separate deduction and release outcomes.
- **Moderation and auth:** US-013 admin account and listing mutation routes are absent. Q9–Q10 describe intended restrictions and reasons. `User.isActive` and `Item.status` (`ACTIVE`, `ARCHIVED`, `SUSPENDED`) are not proof of those routes. [Auth.js Credentials](../../../src/features/auth/auth.ts) uses server actions and JWT sessions with an eight-hour `maxAge`; [token validation](../../../src/features/auth/session-token.ts) reloads role and activity and checks revocation. Logout revokes the session ID. [Server guards](../../../src/server/middleware/requireRole.ts) enforce access, not just UI visibility.
- **Structure:** [ADR-006](../adrs/006-layered-architecture.md) defines Route → Service → Repository → Prisma. The [overview](../system-overview.md) reflects [services](../../../src/server/services/) and [repositories](../../../src/server/repositories/). The [schema](../../../prisma/schema.prisma) and [migrations](../../../prisma/migrations/) cover **20 models** and **9 migrations** at `HEAD` (**19 models** and **7 migrations** at `v1.0.0`), including `RevokedAuthSession`, `Notification`, `RentalVoucher`, and `ConditionPhotoUpload`. [Compose](../../../docker-compose.yml) and the [Dockerfile](../../../Dockerfile) describe local deployment only: app `4300:3000`, PostgreSQL 16 `55433:5432`, internal `db:5432`.

## Render locally

From the repository root, put Java 21 and Graphviz (`dot`) on `PATH`. Download PlantUML 1.2026.1 to a temporary directory and render beside the sources. Keep each SVG with its matching `.puml`; do not commit the JAR.

```sh
(
  set -e
  tmp=$(mktemp -d)
  trap 'rm -rf "$tmp"' EXIT
  curl -fsSL https://repo.maven.apache.org/maven2/net/sourceforge/plantuml/plantuml/1.2026.1/plantuml-1.2026.1.jar -o "$tmp/plantuml.jar"
  java -jar "$tmp/plantuml.jar" -charset UTF-8 -tsvg -nometadata docs/architecture/diagrams/*.puml
)
```
