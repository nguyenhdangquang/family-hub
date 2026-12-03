# Poker Bankroll

## Approved Design
Add a Poker navigation tab and dashboard at `/poker`. Users create named sessions with a USD starting bankroll and higher target (for example, $100 to $1,000). Each session owns dated tournament records with a name, buy-in, and total payout. Net is payout minus buy-in; balance is starting bankroll plus all tournament nets. Net is derived, never independently entered.

## Approaches
Use the existing Next.js client-page and Firestore approach, keeping poker data separate from finances and utilities. Browser-only storage would lose cross-device access; a new server backend is unnecessary for the existing architecture.

## Scope
Dashboard totals, session list and progress, session creation/editing/deletion, tournament creation/editing/deletion, loading and error states, and mobile layouts. Destructive deletion requires confirmation. No real-money transactions, authentication changes, or currency conversion.

## Constraints
Reuse Firebase configuration and lucide icons. Store USD amounts as integer cents. Reject invalid or negative amounts and targets at or below starting bankroll. Keep unrelated pages unchanged. Surface cloud failures without claiming successful saves. Firestore access continues to depend on the project's existing security rules.

## Withdrawals (2026-12-04)
Each session supports recording cash withdrawals with a positive USD amount, date, optional note, unique ID, and creation timestamp. Store append-only history in the session's `withdrawals` array; older documents without this array count as zero withdrawn. Show dated withdrawal history and total withdrawn for each session, plus total withdrawn across the dashboard.

Available bankroll = starting bankroll + tournament net - total withdrawn. Roadmap progress, remaining amount, total bankroll, and reached-target counts use the available bankroll. Tournament net and All-Time Profit remain unchanged. Validate the withdrawal against the latest balance inside the same Firestore transaction to prevent overdrafts from concurrent withdrawals. This records a cash movement only; it does not transfer money.

## Progress Chart and Animation (2026-12-04)
Show a Recharts bankroll chart per selected session. Plot the starting bankroll followed by chronological tournament and withdrawal events, with a dashed target line, distinct withdrawal markers, interactive event details, and an accessible data table. Points are spaced per event and labeled by play date. Optional 24-hour play times refine same-day ordering and are displayed in history, chart data, and tooltips; times are saved as entered without time-zone conversion. Date-only legacy entries remain date-only and sort before timed entries on the same day, using creation time to break ties.

Animate both session-list and selected-session progress bars on entry and width changes. Animate the chart line. Respect `prefers-reduced-motion` for all added animations. Keep a stable responsive chart height and a clear empty state. Recharts is used instead of custom chart geometry for its chart, tooltip, and keyboard accessibility support.