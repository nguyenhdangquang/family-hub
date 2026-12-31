import test from "node:test";
import assert from "node:assert/strict";
import { parseMoney, summarizeSession, formatMoney, addWithdrawal, buildBankrollTimeline, validatePlayTime } from "./poker.mjs";
import * as poker from "./poker.mjs";

test("withdrawals record the submitted amount and local date and time automatically", () => {
  const now = new Date(2027, 0, 1, 0, 5, 42).getTime();
  assert.deepEqual(poker.createDashboardWithdrawal({ id: "new", amount: "12.50" }, now), {
    id: "new", amount: 1250, date: "2027-01-01", time: "00:05", createdAt: now,
  });
});

test("dashboard withdrawal totals deduct global records once and retain dated legacy history", () => {
  const legacy = { id: "legacy", amount: 1000, date: "2026-12-04", time: "18:00" };
  const global = { id: "global", amount: 2000, date: "2026-12-04", time: "19:00" };
  const sessions = [
    { id: "first", name: "Evening", startingBankroll: 10000, withdrawals: [legacy] },
    { id: "second", startingBankroll: 5000, tournaments: [{ buyIn: 500, payout: 3000 }] },
  ];
  const overview = poker.summarizeDashboardWithdrawals(sessions, [global]);
  assert.equal(overview.balance, 14500);
  assert.equal(overview.withdrawn, 3000);
  assert.deepEqual(overview.history.map(({ id, sessionName }) => [id, sessionName]), [["global", undefined], ["legacy", "Evening"]]);
  assert.equal(summarizeSession(sessions[0]).balance, 9000);
});

test("global withdrawals cannot overdraw the remaining balance after prior withdrawals", () => {
  const sessions = [{ startingBankroll: 10000, withdrawals: [{ amount: 3000 }] }];
  const previous = [{ amount: 2000 }];
  const record = { id: "new", amount: 5000, date: "2026-12-04" };
  assert.deepEqual(poker.addDashboardWithdrawal(sessions, previous, record), [...previous, record]);
  assert.throws(() => poker.addDashboardWithdrawal(sessions, previous, { ...record, amount: 5001 }), /exceeds/);
  assert.throws(() => poker.addDashboardWithdrawal(sessions, previous, { ...record, amount: 0 }), /greater than zero/);
  assert.throws(() => poker.addDashboardWithdrawal(sessions, previous, { ...record, date: "2026-02-30" }), /valid withdrawal date/);
});

test("tournament profit chart uses completed results across sessions and groups them by finish day", () => {
  const sessions = [{
    startingBankroll: 10000,
    withdrawals: [{ amount: 1000, date: "2026-12-06" }],
    tournaments: [
      { date: "2026-12-04", endedAt: new Date(2026, 11, 5, 1).getTime(), buyIn: 1000, payout: 4000, mergeGroupId: "group" },
      { date: "2026-12-04", endedAt: null, buyIn: 9000, payout: 0, mergeGroupId: "group" },
    ],
  }, {
    tournaments: [
      { date: "2026-12-05", buyIn: 500, payout: 0 },
      { date: "2026-12-03", buyIn: 1000, payout: 0 },
    ],
  }];
  assert.deepEqual(poker.buildTournamentProfitTimeline(sessions), [
    { date: "", change: 0, profit: 0, count: 0 },
    { date: "2026-12-03", change: -1000, profit: -1000, count: 1 },
    { date: "2026-12-05", change: 2500, profit: 1500, count: 2 },
  ]);
  assert.equal(poker.buildTournamentProfitTimeline([{ tournaments: [sessions[0].tournaments[1]] }]).length, 1);
});

test("quick date selection includes only unmerged tournaments on eligible dates", () => {
  const records = [
    { id: "old-1", date: "2026-12-04" },
    { id: "new-1", date: "2026-12-06" },
    { id: "grouped", date: "2026-12-06", mergeGroupId: "group-1" },
    { id: "single", date: "2026-12-05" },
    { id: "old-2", date: "2026-12-04" },
    { id: "new-2", date: "2026-12-06" },
  ];
  assert.deepEqual(poker.mergeableTournamentDates(records), [
    { date: "2026-12-06", ids: ["new-1", "new-2"] },
    { date: "2026-12-04", ids: ["old-1", "old-2"] },
  ]);
  assert.equal(records[2].mergeGroupId, "group-1");
});

test("merging same-day tournaments preserves individual records and bankroll totals", () => {
  const records = [
    { id: "first", date: "2026-12-04", buyIn: 1000, payout: 3000, startedAt: 100, endedAt: 200 },
    { id: "second", date: "2026-12-04", buyIn: 500, payout: 0, startedAt: 300, endedAt: null },
    { id: "other", date: "2026-12-05", buyIn: 200, payout: 100 },
  ];
  const merged = poker.mergeTournamentHistory(records, ["first", "second"], "group-1");
  assert.deepEqual(merged.map((record) => record.mergeGroupId || null), ["group-1", "group-1", null]);
  assert.equal(merged[0].startedAt, 100);
  assert.equal(merged[1].endedAt, null);
  assert.equal(records[0].mergeGroupId, undefined);
  assert.deepEqual(summarizeSession({ startingBankroll: 10000, targetBankroll: 20000 }, merged), summarizeSession({ startingBankroll: 10000, targetBankroll: 20000 }, records));
});

test("merging rejects mixed dates, missing records and already grouped tournaments", () => {
  const records = [
    { id: "first", date: "2026-12-04" },
    { id: "second", date: "2026-12-04", mergeGroupId: "existing" },
    { id: "other", date: "2026-12-05" },
  ];
  assert.throws(() => poker.mergeTournamentHistory(records, ["first", "other"], "new"), /same date/);
  assert.throws(() => poker.mergeTournamentHistory(records, ["first", "missing"], "new"), /existing tournaments/);
  assert.throws(() => poker.mergeTournamentHistory(records, ["first", "second"], "new"), /Unmerge/);
  assert.throws(() => poker.mergeTournamentHistory(records, ["first"], "new"), /at least two/);
});

test("history groups show combined amounts and can be unmerged without changing records", () => {
  const records = [
    { id: "first", date: "2026-12-04", buyIn: 1000, payout: 3000, mergeGroupId: "group-1" },
    { id: "other", date: "2026-12-03", buyIn: 200, payout: 0 },
    { id: "second", date: "2026-12-04", buyIn: 500, payout: 100, mergeGroupId: "group-1" },
  ];
  const groups = poker.groupTournamentHistory(records);
  assert.equal(groups.length, 2);
  assert.deepEqual(groups[0].records.map((record) => record.id), ["first", "second"]);
  assert.equal(groups[0].buyIn, 1500);
  assert.equal(groups[0].payout, 3100);
  assert.deepEqual(groups[1].records.map((record) => record.id), ["other"]);
  const unmerged = poker.unmergeTournamentHistory(records, "group-1");
  assert.deepEqual(unmerged.map((record) => record.id), ["first", "other", "second"]);
  assert.equal(unmerged[0].mergeGroupId, undefined);
  assert.equal(unmerged[2].payout, 100);
  assert.equal(records[0].mergeGroupId, "group-1");
});

test("tournament history keeps a manually reordered list while new entries appear first", () => {
  const records = [
    { id: "old", date: "2026-12-01", createdAt: 1 },
    { id: "middle", date: "2026-12-02", createdAt: 2 },
    { id: "new", date: "2026-12-03", createdAt: 3 },
  ];
  assert.deepEqual(poker.sortTournamentHistory(records).map((record) => record.id), ["new", "middle", "old"]);
  const reordered = poker.reorderTournamentHistory(records, "old", "new");
  assert.deepEqual(poker.sortTournamentHistory(reordered).map((record) => record.id), ["old", "new", "middle"]);
  assert.deepEqual(poker.sortTournamentHistory([...reordered, { id: "latest", date: "2026-12-04", createdAt: 4 }]).map((record) => record.id), ["latest", "old", "new", "middle"]);
  assert.deepEqual(records.map((record) => record.id), ["old", "middle", "new"]);
});

test("reordering downwards and stale drag targets preserves the remaining records", () => {
  const records = [
    { id: "first", date: "2026-12-03", createdAt: 3 },
    { id: "second", date: "2026-12-02", createdAt: 2 },
    { id: "third", date: "2026-12-01", createdAt: 1 },
  ];
  assert.deepEqual(poker.sortTournamentHistory(poker.reorderTournamentHistory(records, "first", "third")).map((record) => record.id), ["second", "third", "first"]);
  assert.deepEqual(poker.reorderTournamentHistory(records, "missing", "third"), records);
  assert.deepEqual(poker.reorderTournamentHistory(records, "first", "missing"), records);
});

test("quick add captures save time and immediately debits the buy-in", () => {
  const now = new Date(2026, 11, 4, 23, 30).getTime();
  const record = poker.startTournament({ id: "quick", name: "  ", buyIn: "12.50" }, now);
  assert.equal(record.name, "Tournament");
  assert.equal(record.startedAt, now);
  assert.equal(record.createdAt, now);
  assert.equal(record.endedAt, null);
  assert.equal(record.date, "2026-12-04");
  assert.equal(record.time, "23:30");
  assert.equal(record.buyIn, 1250);
  assert.equal(record.payout, 0);
  assert.equal(summarizeSession({ startingBankroll: 10000, targetBankroll: 20000 }, [record]).balance, 8750);
});

test("finishing captures an overnight end time and credits payout without resetting the start", () => {
  const record = poker.startTournament({ id: "quick", name: " Night game ", buyIn: "10" }, Date.UTC(2026, 11, 4, 23, 30));
  const finished = poker.finishTournament(record, "40", Date.UTC(2026, 11, 5, 1, 5));
  assert.equal(finished.startedAt, Date.UTC(2026, 11, 4, 23, 30));
  assert.equal(finished.endedAt, Date.UTC(2026, 11, 5, 1, 5));
  assert.equal(finished.name, "Night game");
  assert.equal(finished.payout, 4000);
  assert.equal(record.endedAt, null);
  assert.equal(poker.formatPlayDuration(finished), "1h 35m");
  assert.equal(summarizeSession({ startingBankroll: 10000, targetBankroll: 20000 }, [finished]).balance, 13000);
});

test("completion rejects legacy, repeated, reversed-time and malformed payout submissions", () => {
  const record = poker.startTournament({ id: "quick", buyIn: "0" }, 100000);
  assert.throws(() => poker.finishTournament({ buyIn: 100, payout: 0 }, "0", 200000));
  assert.throws(() => poker.finishTournament(record, "0", 99999));
  for (const payout of ["", "-1", "1.001"]) assert.throws(() => poker.finishTournament(record, payout, 200000));
  const finished = poker.finishTournament(record, "0", 200000);
  assert.throws(() => poker.finishTournament(finished, "100", 300000));
  assert.equal(poker.formatPlayDuration(finished), "1m");
  assert.equal(poker.formatPlayDuration(record), null);
  assert.equal(poker.formatPlayDuration({}), null);
});

test("quick add rejects malformed buy-ins and invalid timestamps", () => {
  for (const buyIn of ["", "-1", "1.001"]) assert.throws(() => poker.startTournament({ id: "quick", buyIn }, 100000));
  assert.throws(() => poker.startTournament({ id: "quick", buyIn: "10" }, NaN));
});

test("parses USD amounts as integer cents without accepting malformed amounts", () => {
  assert.equal(parseMoney("10.10"), 1010);
  assert.equal(parseMoney("0"), 0);
  for (const value of ["", "-1", "1.001", "Infinity", "1e3", "abc"]) {
    assert.throws(() => parseMoney(value));
  }
});

test("payout minus buy-in determines net and bankroll", () => {
  const summary = summarizeSession({ startingBankroll: 10000, targetBankroll: 100000 }, [
    { buyIn: 1000, payout: 5000 },
  ]);
  assert.equal(summary.net, 4000);
  assert.equal(summary.balance, 14000);
  assert.equal(summary.buyIns, 1000);
  assert.equal(summary.payouts, 5000);
  assert.equal(summary.count, 1);
  assert.equal(summary.remaining, 86000);
});

test("decimal profits are exact and zero-payout tournaments count as losses", () => {
  const session = { startingBankroll: 10000, targetBankroll: 20000 };
  assert.equal(summarizeSession(session, [{ buyIn: 1010, payout: 2030 }]).net, 1020);
  const loss = summarizeSession(session, [{ buyIn: 2000, payout: 0 }]);
  assert.equal(loss.net, -2000);
  assert.equal(loss.balance, 8000);
  assert.equal(loss.progress, 0);
});

test("empty sessions retain initial balance and completed targets clamp progress", () => {
  const session = { startingBankroll: 10000, targetBankroll: 20000 };
  assert.equal(summarizeSession(session, []).balance, 10000);
  assert.equal(summarizeSession(session, []).progress, 0);
  const completed = summarizeSession(session, [{ buyIn: 0, payout: 30000 }]);
  assert.equal(completed.progress, 100);
  assert.equal(completed.remaining, 0);
  assert.equal(formatMoney(1020), "$10.20");
});

test("total deposits sum session starting bankrolls, independent of activity", () => {
  assert.equal(poker.totalDeposits([]), 0);
  assert.equal(poker.totalDeposits([
    { startingBankroll: 10010, tournaments: [{ buyIn: 1000, payout: 3000 }], withdrawals: [{ amount: 500 }] },
    { startingBankroll: 25025 },
  ]), 35035);
});

test("withdrawals reduce bankroll and progress but leave tournament profit unchanged", () => {
  const session = {
    startingBankroll: 30000,
    targetBankroll: 70000,
    withdrawals: [{ amount: 6000 }, { amount: 4000 }],
  };
  const summary = summarizeSession(session, [{ buyIn: 1000, payout: 21000 }]);
  assert.equal(summary.withdrawn, 10000);
  assert.equal(summary.balance, 40000);
  assert.equal(summary.net, 20000);
  assert.equal(summary.progress, 25);
  assert.equal(summary.remaining, 30000);
  assert.equal(summary.count, 1);
});

test("legacy sessions have no withdrawals and a full withdrawal resets target progress", () => {
  const session = { startingBankroll: 10000, targetBankroll: 20000 };
  assert.equal(summarizeSession(session).withdrawn, 0);
  const summary = summarizeSession({ ...session, withdrawals: [{ amount: 20000 }] }, [{ buyIn: 0, payout: 10000 }]);
  assert.equal(summary.balance, 0);
  assert.equal(summary.progress, 0);
  assert.equal(summary.remaining, 20000);
  assert.equal(summary.net, 10000);
});

test("recording a withdrawal preserves history without mutating the session", () => {
  const session = { startingBankroll: 10000, targetBankroll: 20000, tournaments: [] };
  const record = { id: "withdrawal-1", amount: 1000, date: "2026-12-04", note: "Cash out", createdAt: 1 };
  const records = addWithdrawal(session, record);
  assert.deepEqual(records, [record]);
  assert.equal(session.withdrawals, undefined);
  assert.equal(addWithdrawal({ ...session, withdrawals: records }, { ...record, id: "withdrawal-2", amount: 9000 }).length, 2);
});

test("withdrawals reject zero, negative, unsafe, fractional-cent, and overdrawn amounts", () => {
  const session = { startingBankroll: 10000, targetBankroll: 20000, withdrawals: [{ amount: 9000 }] };
  for (const amount of [0, -100, 1.5, Infinity, Number.MAX_SAFE_INTEGER + 1, 1001]) {
    assert.throws(() => addWithdrawal(session, { amount, date: "2026-12-04" }));
  }
  for (const date of ["", "2026-02-30", "not-a-date"]) {
    assert.throws(() => addWithdrawal(session, { amount: 100, date }));
  }
});

test("bankroll timeline starts at the initial bankroll and orders play times and withdrawals", () => {
  const session = {
    startingBankroll: 10000,
    targetBankroll: 100000,
    tournaments: [
      { id: "late", name: "Evening", date: "2026-12-04", time: "20:30", buyIn: 1000, payout: 5000, createdAt: 1 },
      { id: "early", name: "Morning", date: "2026-12-04", time: "09:00", buyIn: 1000, payout: 0, createdAt: 2 },
    ],
    withdrawals: [{ id: "cashout", amount: 2000, date: "2026-12-05", time: "10:00", note: "Cash out", createdAt: 3 }],
  };
  const timeline = buildBankrollTimeline(session);
  assert.deepEqual(timeline.map((point) => point.kind), ["start", "tournament", "tournament", "withdrawal"]);
  assert.deepEqual(timeline.map((point) => point.balance), [10000, 9000, 13000, 11000]);
  assert.equal(timeline[1].time, "09:00");
  assert.equal(timeline[3].change, -2000);
  assert.equal(timeline.at(-1).balance, summarizeSession(session, session.tournaments).balance);
  assert.equal(session.tournaments[0].id, "late");
});

test("bankroll chart groups tournament results by registration date", () => {
  const timeline = poker.buildBankrollDailyTimeline({
    startingBankroll: 10000,
    tournaments: [
      { id: "overnight", name: "Overnight", date: "2026-12-04", time: "23:30", buyIn: 1000, payout: 0, endedAt: Date.UTC(2026, 11, 5, 2) },
      { id: "morning", name: "Morning", date: "2026-12-04", time: "09:00", buyIn: 500, payout: 2000 },
      { id: "next-day", name: "Next day", date: "2026-12-05", time: "10:00", buyIn: 0, payout: 3000 },
    ],
    withdrawals: [{ id: "cashout", amount: 1000, date: "2026-12-04", time: "18:00" }],
  });

  assert.deepEqual(timeline.map(({ date }) => date), ["", "2026-12-04", "2026-12-05"]);
  assert.deepEqual(timeline.map(({ balance }) => balance), [10000, 9500, 12500]);
  assert.deepEqual(timeline.slice(1).map(({ change }) => change), [-500, 3000]);
});

test("timeline supports empty and legacy sessions without inventing play times", () => {
  assert.equal(buildBankrollTimeline({ startingBankroll: 10000 }).length, 1);
  const timeline = buildBankrollTimeline({ startingBankroll: 10000, tournaments: [
    { id: "later", name: "Later", date: "2026-12-05", buyIn: 1010, payout: 2030, createdAt: 1 },
    { id: "first", name: "First", date: "2026-12-04", buyIn: 1000, payout: 0, createdAt: 3 },
  ] });
  assert.equal(timeline[1].label, "First");
  assert.equal(timeline[1].time, "");
  assert.equal(timeline.at(-1).balance, 10020);
});

test("timeline deterministically orders entries with the same date and time", () => {
  const timeline = buildBankrollTimeline({ startingBankroll: 10000, tournaments: [
    { id: "second", name: "Second", date: "2026-12-04", time: "12:00", buyIn: 0, payout: 100, createdAt: 2 },
    { id: "first", name: "First", date: "2026-12-04", time: "12:00", buyIn: 0, payout: 200, createdAt: 1 },
  ] });
  assert.deepEqual(timeline.slice(1).map((point) => point.label), ["First", "Second"]);
});

test("play time is optional but must be a valid 24-hour time when supplied", () => {
  for (const time of ["", "00:00", "09:30", "23:59"]) assert.doesNotThrow(() => validatePlayTime(time));
  for (const time of ["24:00", "12:60", "9:30", "abc"]) assert.throws(() => validatePlayTime(time));
});