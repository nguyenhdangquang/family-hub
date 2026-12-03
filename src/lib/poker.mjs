export function parseMoney(value) {
  const text = String(value).trim();
  if (!/^\d+(\.\d{1,2})?$/.test(text)) {
    throw new Error("Enter a non-negative USD amount with up to two decimal places.");
  }
  const [whole, fraction = ""] = text.split(".");
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  if (!Number.isSafeInteger(cents)) {
    throw new Error("Amount is too large.");
  }
  return cents;
}

export function summarizeSession(session, tournaments = []) {
  const buyIns = tournaments.reduce((sum, tournament) => sum + tournament.buyIn, 0);
  const payouts = tournaments.reduce((sum, tournament) => sum + tournament.payout, 0);
  const net = payouts - buyIns;
  const withdrawn = (session.withdrawals || []).reduce((sum, withdrawal) => sum + withdrawal.amount, 0);
  const balance = session.startingBankroll + net - withdrawn;
  const distance = session.targetBankroll - session.startingBankroll;
  return {
    buyIns,
    payouts,
    net,
    withdrawn,
    balance,
    count: tournaments.length,
    progress: distance > 0 ? Math.min(100, Math.max(0, (balance - session.startingBankroll) / distance * 100)) : 0,
    remaining: Math.max(0, session.targetBankroll - balance),
  };
}

export function addWithdrawal(session, record) {
  if (!Number.isSafeInteger(record.amount) || record.amount <= 0) {
    throw new Error("Withdrawal must be greater than zero with up to two decimal places.");
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(record.date) || !Number.isFinite(Date.parse(`${record.date}T00:00:00Z`)) || new Date(`${record.date}T00:00:00Z`).toISOString().slice(0, 10) !== record.date) {
    throw new Error("Enter a valid withdrawal date.");
  }
  const summary = summarizeSession(session, session.tournaments || []);
  if (record.amount > summary.balance) {
    throw new Error("Withdrawal exceeds the available bankroll.");
  }
  return [...(session.withdrawals || []), record];
}

export function validatePlayTime(time = "") {
  if (time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) {
    throw new Error("Enter a valid time in 24-hour format.");
  }
}

export function buildBankrollTimeline(session) {
  const events = [
    ...(session.tournaments || []).map((tournament) => ({
      ...tournament,
      kind: "tournament",
      label: tournament.name,
      change: tournament.payout - tournament.buyIn,
    })),
    ...(session.withdrawals || []).map((withdrawal) => ({
      ...withdrawal,
      kind: "withdrawal",
      label: withdrawal.note || "Withdrawal",
      change: -withdrawal.amount,
    })),
  ].sort((first, second) => first.date.localeCompare(second.date)
    || (first.time || "").localeCompare(second.time || "")
    || (first.createdAt || 0) - (second.createdAt || 0)
    || String(first.id).localeCompare(String(second.id)));
  let balance = session.startingBankroll;
  return [
    { index: 0, kind: "start", label: "Starting bankroll", date: "", time: "", change: 0, balance },
    ...events.map((event, index) => {
      balance += event.change;
      return { ...event, index: index + 1, time: event.time || "", balance };
    }),
  ];
}

export function formatMoney(cents) {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(cents / 100);
}