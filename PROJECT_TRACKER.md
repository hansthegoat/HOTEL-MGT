# Megalos Charis Inn Project Tracker

This document is a living tracker for the hotel management application. It is intended to help the team monitor product status, priorities, technical debt, and implementation progress across modules.

## 1. Executive Summary

This project is a React + TypeScript hotel operations dashboard for a serviced apartment and hospitality business. The app is built around a mock data layer, role-based navigation, and route-driven screens for front desk, operations, finance, guest communication, and maintenance workflows.

Current status:
- Core shell and navigation are in place.
- Front desk, calendar, overview, finance, and operational modules are scaffolded and partially functional.
- The project is intentionally mock-first and is not production-secure yet.
- The app is structured to support future backend integration by isolating mock services behind `src/lib/*` adapters.

## 2. Technical Overview

### Stack
- React 19
- Vite
- TypeScript
- TanStack Router
- TanStack Query
- Tailwind CSS
- shadcn-style component pattern
- Vitest for testing

### Main architecture
- App shell and auth gating: `src/routes/_shell.tsx`
- Router setup: `src/router.tsx`
- Mock data and seeded records: `src/lib/mock-data.ts`
- Operations logic and role checks: `src/lib/operations.ts`
- Finance logic: `src/lib/finance.ts`
- Hospitality logic: `src/lib/hospitality.ts`
- Authentication helper: `src/lib/auth.ts`

### Design/System considerations
The app already includes a clear design language:
- warm neutral palette with brass accent
- modular status pills and shared UI primitives
- currency, date, and motion utility patterns
- reduced-motion support and accessibility-minded focus styles

This is a strength because it keeps the product visually consistent as each module grows.

## 3. Current Review Findings

### What is working well
- Clear modular folder structure (`features/`, `components/`, `routes/`, `lib/`)
- Good separation between mock adapters and route UI
- Strong route-level organization, especially around shell layout and finance/operations sub-routes
- Broad use of reusable UI components and shared design tokens
- Good pace of feature coverage across the hotel operations domain

### Risks and concerns
- Mock-only authentication and authorization are still in place. This is clearly documented as not production-safe.
- Data is kept in memory and does not survive reload.
- Multiple modules depend on mock services rather than a real backend API.
- Some features are described as partially verified or intentionally future work.
- There is a clear need for a real server-side auth and permissions model before production deployment.

### Important project note
The repository documents that this is a mock-phase app and that server-side authorization and durable storage are required before true production rollout. That is an important project constraint and should remain explicit in the tracking plan.

## 4. Workstreams and Status Tracker

| Workstream | Status | Notes |
|---|---|---|
| App shell and layout | In progress / Stable | Core page layout and shell guarding are established |
| Overview dashboard | Completed | Dashboard patterns and summary views exist |
| Front desk | Functional | Reservation and check-in workflows are scaffolded |
| Calendar | Functional | Calendar and occupancy-related views exist |
| Housekeeping / operational tasks | Functional | Boards, task detail, and maintenance flows included |
| Maintenance / issue reporting | Functional | Issue reporting and detail views are present |
| Finance | Functional mock phase | Finance paths are present and wired to mock logic |
| Guest communication / CRM | Planned / scaffolded | Uses hospitality mock adapter |
| Reports | Planned / scaffolded | Existing routes suggest reporting modules |
| Settings / approvals | Planned / scaffolded | Role and settings surfaces are present |
| Real backend integration | Not started | Requires API layer, persistence, auth, and validation |
| Production security hardening | Not started | Server-side auth and data enforcement are pending |

## 5. Active Project Priorities

### Priority 1: Production-readiness foundation
- Replace mock auth with real secure auth
- Replace in-memory mock persistence with real storage/data access
- Define server-side role authorization and route protection

### Priority 2: Data model and API contracts
- Standardize API boundaries for reservations, units, housekeeping, maintenance, and finance
- Define canonical schemas and validation rules
- Remove mock-only assumptions from UI logic

### Priority 3: Quality and verification
- Add integration tests for finance and operations flows
- Validate accessibility and keyboard behavior
- Exhaustively test reduced-motion and error states
- Check cross-module optimistic update reliability

### Priority 4: Deployment and operations
- Add environment configuration
- Establish error monitoring
- Draft support flows and admin operations procedures

## 6. Known Technical Debt

- Client-side role checks are scaffold only
- Mock data is not persistent
- Route-level access constraints are not a security boundary
- Future phases are clearly called out as pending in project documentation
- Some modules are functional but still run on mock business logic rather than a production data layer

## 7. Milestones

### Phase 1: UI foundation and mock flows
Status: largely complete
Focus: app shell, overview, front desk, calendar, operations, design system

### Phase 2: Finance and operational workflows
Status: in active progress / mock-complete
Focus: finance pages, reconciliation, invoices, refunds, payment requests, operational detail views

### Phase 3: Real backend and auth replacement
Status: not started
Focus: secure auth, durable database, real service adapters, server-level authorization

### Phase 4: Production readiness
Status: not started
Focus: hardening, monitoring, QA, deployment, support, audit logs

## 8. Suggested Tracking Checklist

Use the following checklist as a minimum tracking board for this project:

- [ ] Authentication and authorization are server enforced
- [ ] All modules use real data adapters instead of mock data
- [ ] Database schema and migrations are defined
- [ ] Unit/inventory and reservation business rules are validated
- [ ] Finance posting and reconciliation rules are tested end-to-end
- [ ] Housekeeping and maintenance workflows have live ownership and status trails
- [ ] Reporting modules are wired to real data
- [ ] Error monitoring and logging are active
- [ ] QA checklist is passed for desktop and mobile
- [ ] Deployment and rollback plan is documented

## 9. Recommended Next Actions

1. Confirm current product scope and define MVP vs future modules.
2. Convert mock data access into a formal API layer contract.
3. Build real auth and authorization before continuing major feature work.
4. Prioritize bug-fix and QA pass around operations and finance flows.
5. Track each major module in a project board with owners, status, and risk fields.

## 10. Final Note

This is a strong front-end prototype with a mature design system and useful operational flows, but it should be treated as a mock-phase product until the backend, security, and persistence layers are implemented. The current codebase is well-structured for progression, and this tracker should be used to maintain discipline as the project moves from UI scaffolding toward production readiness.
