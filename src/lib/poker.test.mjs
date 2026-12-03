import test from "node:test";
import assert from "node:assert/strict";
import { parseMoney, summarizeSession, formatMoney, addWithdrawal, buildBankrollTimeline, validatePlayTime } from "./poker.mjs";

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