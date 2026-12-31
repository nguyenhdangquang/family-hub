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

function localDate(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function localTime(date) {
  return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}

export function startTournament({ id, name = "", buyIn }, now = Date.now()) {
  const date = new Date(now);
  if (!Number.isFinite(date.getTime())) throw new Error("Enter a valid start time.");
  return {
    id,
    name: name.trim() || "Tournament",
    buyIn: parseMoney(buyIn),
    payout: 0,
    date: localDate(date),
    time: localTime(date),
    createdAt: now,
    startedAt: now,
    endedAt: null,
  };
}

export function finishTournament(record, payout, now = Date.now()) {
  if (!Number.isFinite(record.startedAt) || record.endedAt !== null) {
    throw new Error("This tournament is no longer in progress.");
  }
  if (!Number.isFinite(new Date(now).getTime()) || now < record.startedAt) {
    throw new Error("End time must not be before the tournament start.");
  }
  return { ...record, payout: parseMoney(payout), endedAt: now };
}

export function formatPlayDuration(record) {
  if (!Number.isFinite(record.startedAt) || !Number.isFinite(record.endedAt)) return null;
  const minutes = Math.max(0, Math.floor((record.endedAt - record.startedAt) / 60000));
  return minutes >= 60 ? `${Math.floor(minutes / 60)}h ${minutes % 60}m` : `${minutes}m`;
}

export function sortTournamentHistory(records) {
  return [...records].sort((first, second) => {
    const firstOrdered = Number.isFinite(first.historyOrder);
    const secondOrdered = Number.isFinite(second.historyOrder);
    if (firstOrdered !== secondOrdered) return firstOrdered ? 1 : -1;
    if (firstOrdered && first.historyOrder !== second.historyOrder) return first.historyOrder - second.historyOrder;
    return second.date.localeCompare(first.date) || (second.time || "").localeCompare(first.time || "") || second.createdAt - first.createdAt;
  });
}

export function reorderTournamentHistory(records, activeId, overId) {
  const sorted = sortTournamentHistory(records);
  const from = sorted.findIndex((record) => record.id === activeId);
  const to = sorted.findIndex((record) => record.id === overId);
  if (from < 0 || to < 0 || from === to) return records;
  const [moved] = sorted.splice(from, 1);
  sorted.splice(to, 0, moved);
  return sorted.map((record, index) => ({ ...record, historyOrder: index }));
}

export function mergeTournamentHistory(records, ids, groupId) {
  const selectedIds = new Set(ids);
  const selected = records.filter((record) => selectedIds.has(record.id));
  if (!groupId || selectedIds.size < 2 || selected.length !== selectedIds.size) throw new Error("Select at least two existing tournaments.");
  if (selected.some((record) => record.mergeGroupId)) throw new Error("Unmerge tournaments before merging them again.");
  if (selected.some((record) => record.date !== selected[0].date)) throw new Error("Select tournaments from the same date.");
  return records.map((record) => selectedIds.has(record.id) ? { ...record, mergeGroupId: groupId } : record);
}

export function mergeableTournamentDates(records) {
  const dates = new Map();
  for (const record of records) {
    if (record.mergeGroupId) continue;
    if (!dates.has(record.date)) dates.set(record.date, []);
    dates.get(record.date).push(record.id);
  }
  return [...dates].filter(([, ids]) => ids.length >= 2)
    .sort(([first], [second]) => second.localeCompare(first))
    .map(([date, ids]) => ({ date, ids }));
}

export function groupTournamentHistory(records) {
  const groups = [];
  const mergedGroups = new Map();
  for (const record of records) {
    let group = record.mergeGroupId && mergedGroups.get(record.mergeGroupId);
    if (!group) {
      group = { id: record.mergeGroupId || null, date: record.date, records: [], buyIn: 0, payout: 0 };
      groups.push(group);
      if (record.mergeGroupId) mergedGroups.set(record.mergeGroupId, group);
    }
    group.records.push(record);
    group.buyIn += record.buyIn;
    group.payout += record.payout;
  }
  return groups;
}

export function unmergeTournamentHistory(records, groupId) {
  if (!groupId || !records.some((record) => record.mergeGroupId === groupId)) throw new Error("This group no longer exists.");
  return records.map((record) => {
    if (record.mergeGroupId !== groupId) return record;
    const unmerged = { ...record };
    delete unmerged.mergeGroupId;
    return unmerged;
  });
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

export function totalDeposits(sessions) {
  return sessions.reduce((total, session) => total + session.startingBankroll, 0);
}

function validateWithdrawal(record, balance) {
  if (!Number.isSafeInteger(record.amount) || record.amount <= 0) {
    throw new Error("Withdrawal must be greater than zero with up to two decimal places.");
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(record.date) || !Number.isFinite(Date.parse(`${record.date}T00:00:00Z`)) || new Date(`${record.date}T00:00:00Z`).toISOString().slice(0, 10) !== record.date) {
    throw new Error("Enter a valid withdrawal date.");
  }
  if (record.amount > balance) {
    throw new Error("Withdrawal exceeds the available bankroll.");
  }
}

export function addWithdrawal(session, record) {
  validateWithdrawal(record, summarizeSession(session, session.tournaments || []).balance);
  return [...(session.withdrawals || []), record];
}

function dashboardBankroll(sessions, withdrawals) {
  return sessions.reduce((total, session) => total + summarizeSession(session, session.tournaments).balance, 0)
    - withdrawals.reduce((total, withdrawal) => total + withdrawal.amount, 0);
}

export function createDashboardWithdrawal({ id, amount }, now = Date.now()) {
  const date = new Date(now);
  return { id, amount: parseMoney(amount), date: localDate(date), time: localTime(date), createdAt: now };
}

export function addDashboardWithdrawal(sessions, withdrawals, record) {
  validateWithdrawal(record, dashboardBankroll(sessions, withdrawals));
  validatePlayTime(record.time);
  return [...withdrawals, record];
}

export function summarizeDashboardWithdrawals(sessions, withdrawals) {
  const history = [
    ...withdrawals,
    ...sessions.flatMap((session) => (session.withdrawals || []).map((record) => ({
      ...record, sessionId: session.id, sessionName: session.name,
    }))),
  ].sort((first, second) => second.date.localeCompare(first.date)
    || (second.time || "").localeCompare(first.time || "")
    || (second.createdAt || 0) - (first.createdAt || 0));

  return {
    balance: dashboardBankroll(sessions, withdrawals),
    withdrawn: history.reduce((total, record) => total + record.amount, 0),
    history,
  };
}

export function buildTournamentProfitTimeline(sessions) {
  const days = new Map();
  for (const session of sessions) {
    for (const tournament of session.tournaments || []) {
      if (tournament.endedAt === null) continue;
      const date = Number.isFinite(tournament.endedAt) ? localDate(new Date(tournament.endedAt)) : tournament.date;
      const day = days.get(date) || { date, change: 0, count: 0 };
      day.change += tournament.payout - tournament.buyIn;
      day.count += 1;
      days.set(date, day);
    }
  }
  let profit = 0;
  return [
    { date: "", change: 0, profit: 0, count: 0 },
    ...[...days.values()].sort((first, second) => first.date.localeCompare(second.date)).map((day) => {
      profit += day.change;
      return { ...day, profit };
    }),
  ];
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

export function buildBankrollDailyTimeline(session) {
  const timeline = buildBankrollTimeline(session);
  const days = [];

  for (const event of timeline.slice(1)) {
    const date = event.date || "";
    let day = days.at(-1);
    if (!day || day.date !== date) {
      day = {
        index: days.length + 1,
        kind: "day",
        label: "Daily activity",
        date,
        time: "",
        change: 0,
        balance: event.balance,
        tournamentCount: 0,
        withdrawalCount: 0,
      };
      days.push(day);
    }
    day.change += event.change;
    day.balance = event.balance;
    if (event.kind === "withdrawal") day.withdrawalCount += 1;
    else day.tournamentCount += 1;
  }

  return [timeline[0], ...days.map((day) => ({ ...day, hasWithdrawal: day.withdrawalCount > 0 }))];
}

export function formatMoney(cents) {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(cents / 100);
}