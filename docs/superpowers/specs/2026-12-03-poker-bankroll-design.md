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
The dashboard's **Total withdrawn** card has separate **Withdraw** and **History** actions. **Withdraw** opens an amount-only popup, and new withdrawals automatically capture the local date and time at submission. **History** opens a right-side panel showing date, time (if recorded), and amount, newest first, for both dashboard and legacy withdrawals. New withdrawals are not assigned to a session. Each new record stores a positive USD amount in cents, the local date and time, a unique ID, and a creation timestamp.

Dashboard available bankroll is the sum of session balances minus dashboard withdrawals. Legacy withdrawals still reduce their original session balance; new withdrawals do not affect individual session progress or tournament profit. The write transaction reads the shared ledger, queries the session list, and reads current session balances before appending the record. Session creation and deletion atomically advance the ledger's `sessionRosterVersion` so withdrawals retry if the session list changes. Firestore rules must allow the app's existing users to read and write `poker_overview/withdrawals` for withdrawals and session creation/deletion. This feature records cash movements only; it does not transfer money.

## Progress Chart and Animation (2026-12-04)
Show the **Bankroll over time** chart below the dashboard summary cards. It starts at zero and plots cumulative net profit (payout minus buy-in) after each completed tournament across all sessions. Order timed results by finish time and manual results by logged date and time. The horizontal axis counts tournaments, not dates. Draw a green line on a dark background with a right-hand dollar scale. Deposits, withdrawals, and running tournaments do not affect the line. The tooltip and accessible data table show each tournament's net result and cumulative profit.

Animate both session-list and selected-session progress bars on entry and width changes. Animate the chart line and withdrawal drawer, respecting `prefers-reduced-motion`. Keep a stable responsive chart height and a clear empty state. Recharts is used instead of custom chart geometry for its chart, tooltip, and keyboard accessibility support.

## Session details and tournament merging
Present selected-session details in white cards on a bordered white-to-`#D7EFFF` gradient. Choosing a date selects that day's unmerged tournaments and keeps the date visible while the user reviews or adjusts the checkboxes. Only **Merge** saves the group; merging doesn't change the individual results or chart.