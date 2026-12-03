# Poker Bankroll Implementation Plan

> **For agentic workers:** Use executing-plans to implement this plan task-by-task.

**Goal:** Add a persistent poker bankroll dashboard with session targets and tournament history.

**Architecture:** A client page subscribes to Firestore session documents containing tournament arrays. Transactions preserve concurrent edits; deleting one document removes its entire history. Pure helpers compute integer-cent bankroll summaries. Existing navigation gains one link.

**Tech Stack:** Next.js, React, Firebase Firestore, Tailwind, lucide-react, Node test runner.

**Spec:** docs/superpowers/specs/2026-12-03-poker-bankroll-design.md

## Global Constraints
- USD amounts stored in integer cents; net = payout - buy-in.
- No changes to authentication, security rules, or unrelated pages.
- Work in the current user workspace; do not commit or create branches.

## Review Focus
- Decimal arithmetic: 10.10 buy-in and 20.30 payout yield 10.20 net.
- Zero payouts are valid losses; negative and malformed inputs are rejected.
- Progress stays between zero and 100 even below starting balance or above target.
- Cloud errors preserve forms and never report success.
- Mobile forms and historical rows fit without hiding actions behind navigation.

### Task 1: Bankroll Calculations
**Files:** src/lib/poker.mjs, src/lib/poker.test.mjs
- [x] Write tests for parsing amounts, net, balance, losses, and clamped progress.
- [x] Run `node --test src/lib/poker.test.mjs` and confirm missing implementation fails.
- [x] Implement `parseMoney(value)`, `summarizeSession(session, tournaments)`, and `formatMoney(cents)`.
- [x] Rerun tests and confirm all pass.

### Task 2: Dashboard and Navigation
**Files:** src/app/poker/page.js, src/components/Navigation.js
- [x] Implement Firestore persistence, dashboard totals, session forms, tournament history and forms, confirmation, and loading/error states.
- [x] Add Poker link and selected-state styling.
- [x] Run focused ESLint, calculation tests, and production build.
- [x] Verify desktop/mobile rendering and interactions in the production preview at port 3002 (existing dev server holds the shared dev lock).

## Execution Record
Approved by user after dashboard/session/history proposal and payout clarification. Execute inline with focused tests; no commits or isolated branches because the current workspace is the requested edit surface.

Verified: four Node tests, focused ESLint, production build, mobile 390px and desktop 1440px with no horizontal overflow. Browser-created session and tournament saved to Firestore; $10 buy-in / $50 payout showed +$40 net and $140 balance. Editing payout to zero showed -$10 net and $90 balance after reload. Temporary verification data was removed and the empty dashboard confirmed. Native confirmation appeared, but accepting it through the browser harness was not reliable; cleanup was completed with the Firebase SDK. Cloud permission failure and concurrent-tab retry scenarios were not exercised end to end.

## Withdrawal Follow-Up (2026-12-04)
- [x] Add failing tests for withdrawal totals, adjusted progress, unchanged profit, legacy documents, history preservation, invalid amounts/dates, and overdrafts.
- [x] Implement `addWithdrawal(session, record)` and withdrawal-aware `summarizeSession`.
- [x] Add transaction-based withdrawal recording with amount, date, and optional note; show history and withdrawn totals.
- [x] Pass eight Node tests, focused ESLint, and production build.
- [x] Verify mobile 390px and desktop 1440px without horizontal overflow. Persist a $100 withdrawal from a $500 bankroll, confirm $400 balance, 25% progress, $200 unchanged profit, and dated history with note after reload. Verify the form rejects an overdrawn amount.
- [x] Remove only the temporary verification session; confirm existing user sessions remain.

Preview: `http://localhost:3004/poker`. Simultaneous multi-client transactions and permission failures were not exercised end to end.

## Chart Follow-Up (2026-12-04)
- [x] Add failing tests for chronological events, same-day ordering, legacy dates, empty sessions, exact balances, and optional-time validation.
- [x] Implement `buildBankrollTimeline(session)` and `validatePlayTime(time)`.
- [x] Install Recharts and add a responsive chart with target line, event details, withdrawal markers, and accessible chart data.
- [x] Save optional play/withdrawal times without changing existing date-only records.
- [x] Animate progress-bar entry and updates, respecting reduced-motion preferences for bars and chart.
- [x] Pass twelve Node tests, focused ESLint, editor diagnostics, and production build.
- [x] Verify desktop/mobile chart rendering, tooltips, time persistence, and reduced-motion behavior in browser; remove temporary verification data.

Dependency audit after installation: 24 vulnerabilities (4 critical), with Recharts itself not flagged. Unrelated dependency upgrades are out of scope.

Browser verification: mobile 390px and desktop 1440px render a nonempty chart without horizontal overflow. A temporary session persisted 09:00 and 20:00 tournaments with a 12:00 withdrawal, producing chronological balances of $100, $600, $550, and $530 after reload. Tooltip showed the withdrawal time, note, amount, and resulting bankroll. Confirmed dashed target line, distinct withdrawal marker, date/time axis labels, accessible chart data, normal 0.7-second progress animation, and animation/transition disabled under reduced motion. Removed the temporary session and preserved existing user sessions. Final preview: `http://localhost:3005/poker`.