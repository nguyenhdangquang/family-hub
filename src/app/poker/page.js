"use client";

import { useEffect, useRef, useState } from "react";
import { collection, doc, getDocsFromServer, increment, onSnapshot, runTransaction, writeBatch } from "firebase/firestore";
import { DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors } from "@dnd-kit/core";
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { ArrowDownToLine, ArrowRight, ArrowUpToLine, CalendarDays, Check, ChevronDown, ChevronRight, Flag, GripVertical, Layers, LoaderCircle, Pencil, Plus, Spade, Target, Trash2, Trophy, Ungroup, Wallet, X } from "lucide-react";
import { db } from "@/lib/firebase";
import { cn } from "@/lib/utils";
import { addDashboardWithdrawal, createDashboardWithdrawal, finishTournament, formatMoney, formatPlayDuration, groupTournamentHistory, mergeableTournamentDates, mergeTournamentHistory, parseMoney, reorderTournamentHistory, sortTournamentHistory, startTournament, summarizeDashboardWithdrawals, summarizeSession, totalDeposits, unmergeTournamentHistory, validatePlayTime } from "@/lib/poker.mjs";
import PokerProgress, { BankrollProgress } from "@/components/PokerProgress";

const inputClass = "w-full min-w-0 rounded-lg border border-border bg-white px-3 py-2.5 text-sm outline-none focus:border-rose-500 focus:ring-2 focus:ring-rose-100";
const actionClass = "inline-flex min-h-10 items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition-colors disabled:opacity-50 disabled:pointer-events-none";
const iconClass = "inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-secondary hover:bg-muted hover:text-foreground disabled:opacity-40";
const sessionCollection = "poker_sessions";
const withdrawalLedger = doc(db, "poker_overview", "withdrawals");
const detailCardClass = "min-w-0 rounded-xl border border-sky-100 bg-white p-4 shadow-sm sm:p-5";

function today() {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function Modal({ title, children, onClose, busy, destructive = false, drawer = false }) {
  const dialogRef = useRef(null);
  useEffect(() => {
    const dialog = dialogRef.current;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    dialog.showModal();
    dialog.querySelector("[data-initial-focus], input")?.focus();
    return () => {
      dialog.close();
      document.body.style.overflow = previousOverflow;
    };
  }, []);
  function closeDialog() {
    dialogRef.current.close();
    onClose();
  }
  return (
    <dialog ref={dialogRef} role={destructive ? "alertdialog" : "dialog"} aria-labelledby="poker-dialog-title" aria-describedby={destructive ? "poker-delete-description" : undefined} aria-busy={busy} onCancel={(event) => { event.preventDefault(); if (!busy) closeDialog(); }} className={cn("fixed max-w-md overflow-y-auto border border-border bg-white p-0 text-foreground shadow-2xl backdrop:bg-black/40 backdrop:backdrop-blur-sm", drawer ? "poker-withdrawal-drawer inset-y-0 right-0 left-auto m-0 h-dvh max-h-dvh w-full rounded-l-lg" : "inset-0 m-auto max-h-[85dvh] w-[calc(100%-2rem)] rounded-lg")}>
      <header className={cn("flex items-center justify-between gap-3 border-b border-border bg-muted/50 px-5 py-4 sm:px-6", drawer && "sticky top-0 z-10 bg-white")}>
        <h2 id="poker-dialog-title" className="min-w-0 break-words text-lg font-semibold">{title}</h2>
        <button type="button" title="Close dialog" aria-label="Close dialog" className={cn(iconClass, "border border-border bg-white")} onClick={closeDialog} disabled={busy}><X size={18} /></button>
      </header>
      <div className="p-5 sm:p-6">{children}</div>
    </dialog>
  );
}

function Field({ label, children }) {
  return <label className="block min-w-0 space-y-1.5 text-sm font-medium"><span>{label}</span>{children}</label>;
}

function MoneyInput({ value, onChange, min = "0", max = "1000000000" }) {
  return <input className={inputClass} inputMode="decimal" type="number" min={min} max={max} step="0.01" required value={value} onChange={(event) => onChange(event.target.value)} />;
}

function Net({ amount, className }) {
  return <span className={cn("tabular-nums", amount < 0 ? "text-rose-600" : amount > 0 ? "text-emerald-700" : "text-secondary", className)}>{amount > 0 ? "+" : ""}{formatMoney(amount)}</span>;
}

function SortableTournament({ tournament, disabled, selection, children }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: tournament.id, disabled });
  return <div ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }} className={cn("flex items-center gap-1 bg-white", isDragging && "relative z-10 opacity-70")}>
    <button ref={setActivatorNodeRef} type="button" className={cn(iconClass, "touch-none cursor-grab active:cursor-grabbing")} title={`Reorder ${tournament.name}`} aria-label={`Reorder ${tournament.name}`} {...attributes} {...listeners} disabled={disabled}><GripVertical size={18} /></button>
    {selection}
    <article className="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-4 sm:grid-cols-[minmax(0,1fr)_minmax(180px,1fr)_auto]">{children}</article>
  </div>;
}

export default function PokerPage() {
  const [sessions, setSessions] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [error, setError] = useState("");
  const [selectedId, setSelectedId] = useState(null);
  const [sessionForm, setSessionForm] = useState(null);
  const [tournamentForm, setTournamentForm] = useState(null);
  const [withdrawalAmount, setWithdrawalAmount] = useState(null);
  const [withdrawalHistoryOpen, setWithdrawalHistoryOpen] = useState(false);
  const [globalWithdrawals, setGlobalWithdrawals] = useState(null);
  const [ledgerError, setLedgerError] = useState("");
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");
  const [selection, setSelection] = useState({ sessionId: null, ids: [] });
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));

  useEffect(() => onSnapshot(collection(db, sessionCollection), (snapshot) => {
    setSessions(snapshot.docs.map((record) => ({ ...record.data(), id: record.id })).sort((first, second) => second.createdAt - first.createdAt));
    setLoaded(true);
    setLoadError("");
  }, () => {
    setLoadError("Could not load poker sessions. Check your connection and Firestore permissions.");
    setLoaded(true);
  }), []);

  useEffect(() => onSnapshot(withdrawalLedger, (snapshot) => {
    setGlobalWithdrawals(snapshot.data()?.withdrawals || []);
    setLedgerError("");
  }, () => {
    setGlobalWithdrawals(null);
    setLedgerError("Could not load dashboard withdrawals. Check your connection and Firestore permissions.");
  }), []);

  const summaries = sessions.map((session) => ({ ...session, summary: summarizeSession(session, session.tournaments || []) }));
  const selected = summaries.find((session) => session.id === selectedId) || summaries[0];
  const totals = summaries.reduce((total, session) => ({
    net: total.net + session.summary.net,
    count: total.count + session.summary.count,
    completed: total.completed + Number(session.summary.balance >= session.targetBankroll),
  }), { net: 0, count: 0, completed: 0 });
  const dashboardWithdrawals = globalWithdrawals === null ? null : summarizeDashboardWithdrawals(sessions, globalWithdrawals);
  const tournaments = sortTournamentHistory(selected?.tournaments || []);
  const historyGroups = groupTournamentHistory(tournaments);
  const mergeableDates = mergeableTournamentDates(tournaments);
  const selectedTournaments = selection.sessionId === selected?.id ? tournaments.filter((tournament) => selection.ids.includes(tournament.id) && !tournament.mergeGroupId) : [];
  const mergeDate = selectedTournaments.length > 0 && mergeableDates.some(({ date }) => date === selection.date) ? selection.date : "";

  function openWithdrawalForm(event) {
    event.currentTarget.focus();
    setError("");
    setNotice("");
    setWithdrawalAmount("");
  }

  function openWithdrawalHistory(event) {
    event.currentTarget.focus();
    setWithdrawalHistoryOpen(true);
  }

  function openSession(session) {
    setError("");
    setSessionForm(session ? { id: session.id, name: session.name, start: (session.startingBankroll / 100).toFixed(2), target: (session.targetBankroll / 100).toFixed(2) } : { name: "", start: "100", target: "1000" });
  }

  function openTournament(tournament, completing = false) {
    setError("");
    setTournamentForm({ sessionId: selected.id, id: tournament?.id, completing, running: tournament?.endedAt === null, timed: Number.isFinite(tournament?.startedAt), name: tournament?.name || "", date: tournament?.date || today(), time: tournament?.time || "", buyIn: tournament ? (tournament.buyIn / 100).toFixed(2) : "", payout: tournament ? (tournament.payout / 100).toFixed(2) : "0" });
  }

  async function saveSession(event) {
    event.preventDefault();
    setError("");
    setSaving(true);
    try {
      const name = sessionForm.name.trim();
      if (!name) throw new Error("Enter a session name.");
      const startingBankroll = parseMoney(sessionForm.start);
      const targetBankroll = parseMoney(sessionForm.target);
      if (targetBankroll <= startingBankroll) throw new Error("Target bankroll must be greater than the starting bankroll.");
      const values = { name, startingBankroll, targetBankroll };
      if (sessionForm.id) {
        const reference = doc(db, sessionCollection, sessionForm.id);
        await runTransaction(db, async (transaction) => {
          const current = await transaction.get(reference);
          if (!current.exists()) throw new Error("This session no longer exists.");
          transaction.update(reference, values);
        });
      } else {
        const reference = doc(collection(db, sessionCollection));
        const batch = writeBatch(db);
        batch.set(reference, { ...values, createdAt: Date.now(), tournaments: [], withdrawals: [] });
        batch.set(withdrawalLedger, { sessionRosterVersion: increment(1) }, { merge: true });
        await batch.commit();
        setSelectedId(reference.id);
      }
      setSessionForm(null);
      setNotice("Session saved.");
    } catch (failure) {
      setError(failure.code ? "Session could not be saved. Check your connection and Firestore permissions." : failure.message);
    } finally {
      setSaving(false);
    }
  }

  async function updateTournaments(sessionId, transform) {
    const reference = doc(db, sessionCollection, sessionId);
    await runTransaction(db, async (transaction) => {
      const current = await transaction.get(reference);
      if (!current.exists()) throw new Error("This session no longer exists.");
      transaction.update(reference, { tournaments: transform(current.data().tournaments || []) });
    });
  }

  async function handleTournamentDragEnd({ active, over }) {
    if (!over || active.id === over.id || saving) return;
    setError("");
    setSaving(true);
    try {
      await updateTournaments(selected.id, (records) => reorderTournamentHistory(records, active.id, over.id));
      setNotice("Tournament order saved.");
    } catch (failure) {
      setError(failure.code ? "Tournament order could not be saved. Check your connection and Firestore permissions." : failure.message);
    } finally {
      setSaving(false);
    }
  }

  async function changeTournamentGroup(groupId) {
    if (saving || !selected) return;
    setError("");
    setSaving(true);
    try {
      const newGroupId = groupId ? null : crypto.randomUUID();
      await updateTournaments(selected.id, (records) => groupId
        ? unmergeTournamentHistory(records, groupId)
        : mergeTournamentHistory(records, selectedTournaments.map((tournament) => tournament.id), newGroupId));
      setSelection({ sessionId: selected.id, ids: [] });
        setNotice(groupId ? "Tournaments unmerged." : "Tournaments merged.");
    } catch (failure) {
      setError(failure.code ? "Tournament group could not be saved. Check your connection and Firestore permissions." : failure.message);
    } finally {
      setSaving(false);
    }
  }

  async function saveTournament(event) {
    event.preventDefault();
    setError("");
    setSaving(true);
    try {
      const now = Date.now();
      let record;
      if (!tournamentForm.id) {
        record = startTournament({ ...tournamentForm, id: crypto.randomUUID() }, now);
      } else if (!tournamentForm.completing) {
        const name = tournamentForm.name.trim();
        if (!name) throw new Error("Enter a tournament name.");
        record = { name, buyIn: parseMoney(tournamentForm.buyIn) };
        if (!tournamentForm.running) record.payout = parseMoney(tournamentForm.payout);
        if (!tournamentForm.timed) {
          if (!/^\d{4}-\d{2}-\d{2}$/.test(tournamentForm.date)) throw new Error("Enter a valid tournament date.");
          validatePlayTime(tournamentForm.time);
          record.date = tournamentForm.date;
          record.time = tournamentForm.time;
        }
      }
      await updateTournaments(tournamentForm.sessionId, (records) => {
        if (!tournamentForm.id) return [...records, record];
        if (!records.some((entry) => entry.id === tournamentForm.id)) throw new Error("This tournament no longer exists.");
        const existing = records.find((entry) => entry.id === tournamentForm.id);
        if (existing.mergeGroupId && record?.date && record.date !== existing.date) throw new Error("Unmerge this tournament before changing its date.");
        return records.map((entry) => entry.id !== tournamentForm.id ? entry : tournamentForm.completing ? finishTournament(entry, tournamentForm.payout, now) : { ...entry, ...record });
      });
      setTournamentForm(null);
      setNotice(tournamentForm.completing ? "Tournament marked done." : tournamentForm.id ? "Tournament saved." : "Tournament started.");
    } catch (failure) {
      setError(failure.code ? "Tournament could not be saved. Check your connection and Firestore permissions." : failure.message);
    } finally {
      setSaving(false);
    }
  }

  async function saveWithdrawal(event) {
    event.preventDefault();
    const dialog = event.currentTarget.closest("dialog");
    setError("");
    setSaving(true);
    try {
      const record = createDashboardWithdrawal({ id: crypto.randomUUID(), amount: withdrawalAmount });
      await runTransaction(db, async (transaction) => {
        // Session creation and deletion also update the ledger, so a roster change forces a retry.
        const ledger = await transaction.get(withdrawalLedger);
        const roster = await getDocsFromServer(collection(db, sessionCollection));
        const currentSessions = await Promise.all(roster.docs.map((session) => transaction.get(session.ref)));
        const withdrawals = addDashboardWithdrawal(
          currentSessions.filter((session) => session.exists()).map((session) => session.data()),
          ledger.data()?.withdrawals || [],
          record,
        );
        transaction.set(withdrawalLedger, { withdrawals }, { merge: true });
      });
      dialog?.close();
      setWithdrawalAmount(null);
      setNotice("Withdrawal recorded.");
    } catch (failure) {
      setError(failure.code ? "Withdrawal could not be saved. Check your connection and Firestore permissions." : failure.message);
    } finally {
      setSaving(false);
    }
  }

  function removeEntry(tournament) {
    setError("");
    setDeleteTarget({ sessionId: selected.id, name: tournament ? tournament.name : selected.name, tournament });
  }

  async function confirmDelete() {
    if (!deleteTarget || saving) return;
    setSaving(true);
    setError("");
    try {
      if (deleteTarget.tournament) await updateTournaments(deleteTarget.sessionId, (records) => records.filter((entry) => entry.id !== deleteTarget.tournament.id));
      else {
        const batch = writeBatch(db);
        batch.delete(doc(db, sessionCollection, deleteTarget.sessionId));
        batch.set(withdrawalLedger, { sessionRosterVersion: increment(1) }, { merge: true });
        await batch.commit();
      }
      setNotice(deleteTarget.tournament ? "Tournament deleted." : "Session deleted.");
      setDeleteTarget(null);
    } catch {
      setError("Could not delete the record. Check your connection and Firestore permissions.");
    } finally {
      setSaving(false);
    }
  }

  let previewNet = null;
  if (tournamentForm) {
    try { previewNet = parseMoney(tournamentForm.payout) - parseMoney(tournamentForm.buyIn); } catch { previewNet = null; }
  }

  function renderTournament(tournament) {
    const checked = selectedTournaments.some((entry) => entry.id === tournament.id);
    const differentDate = selectedTournaments.length > 0 && selectedTournaments[0].date !== tournament.date;
    return <SortableTournament key={tournament.id} tournament={tournament} disabled={saving || tournaments.length < 2 || Boolean(tournament.mergeGroupId)} selection={!tournament.mergeGroupId && <input type="checkbox" aria-label={`Select ${tournament.name} on ${tournament.date} for merging`} title={differentDate ? "Select tournaments from the same date" : "Select for merging"} checked={checked} disabled={saving || (!checked && differentDate)} onChange={(event) => setSelection({ sessionId: selected.id, date: mergeDate, ids: event.target.checked ? [...selectedTournaments.map((entry) => entry.id), tournament.id] : selectedTournaments.filter((entry) => entry.id !== tournament.id).map((entry) => entry.id) })} className="h-4 w-4 shrink-0 accent-rose-600" />}>
      <div className="min-w-0">
        <h4 className="break-words text-sm font-semibold">{tournament.name}</h4>
        {Number.isFinite(tournament.startedAt) ? <div className="mt-1 space-y-1 text-xs text-secondary">
          <p className={tournament.endedAt === null ? "font-medium text-amber-700" : "font-medium text-emerald-700"}>{tournament.endedAt === null ? "In progress" : "Done"}</p>
          <p>Started <time dateTime={new Date(tournament.startedAt).toISOString()}>{new Date(tournament.startedAt).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" })}</time></p>
          {Number.isFinite(tournament.endedAt) && <><p>Ended <time dateTime={new Date(tournament.endedAt).toISOString()}>{new Date(tournament.endedAt).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" })}</time></p><p>Playtime {formatPlayDuration(tournament)}</p></>}
        </div> : <time dateTime={tournament.time ? `${tournament.date}T${tournament.time}` : tournament.date} className="text-xs text-secondary">{new Date(`${tournament.date}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}{tournament.time && ` at ${tournament.time}`}</time>}
      </div>
      <dl className="col-span-2 row-start-2 grid grid-cols-3 gap-3 text-xs sm:col-span-1 sm:col-start-2 sm:row-start-1"><div><dt className="text-secondary">Buy-in</dt><dd className="mt-1 break-words tabular-nums">{formatMoney(tournament.buyIn)}</dd></div><div><dt className="text-secondary">Payout</dt><dd className="mt-1 break-words tabular-nums">{tournament.endedAt === null ? "Pending" : formatMoney(tournament.payout)}</dd></div><div><dt className="text-secondary">Net</dt><dd className="mt-1 break-words font-semibold"><Net amount={tournament.payout - tournament.buyIn} /></dd></div></dl>
      <div className="col-start-2 row-start-1 flex flex-wrap justify-end sm:col-start-3">{tournament.endedAt === null && <button type="button" className={cn(actionClass, "px-2 text-emerald-700 hover:bg-emerald-50")} aria-label={`Mark ${tournament.name} done`} onClick={() => openTournament(tournament, true)} disabled={saving}><Check size={16} />Done</button>}<button type="button" className={iconClass} title={`Edit ${tournament.name}`} aria-label={`Edit ${tournament.name}`} onClick={() => openTournament(tournament)} disabled={saving}><Pencil size={15} /></button><button type="button" className={cn(iconClass, "hover:text-rose-600")} title={`Delete ${tournament.name}`} aria-label={`Delete ${tournament.name}`} disabled={saving} onClick={() => removeEntry(tournament)}><Trash2 size={15} /></button></div>
    </SortableTournament>;
  }

  return (
    <main className="min-h-screen pb-12">
      <header className="border-b border-border/70 bg-white/70 px-4 py-5 sm:px-6">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-rose-100 text-rose-700"><Spade size={25} /></div>
            <div><h1 className="text-xl font-bold">Poker Bankroll</h1><p className="text-sm text-secondary">Sessions & tournament results</p></div>
          </div>
          <div className="flex min-w-0 flex-wrap items-center gap-4">
            <dl aria-live="polite" className="min-w-0">
              <dt className="text-xs font-medium text-secondary">All-Time Profit</dt>
              <dd className="break-words text-xl font-semibold">{loaded && !loadError ? <Net amount={totals.net} /> : <span className="text-secondary">--</span>}</dd>
            </dl>
            <button type="button" onClick={() => openSession()} disabled={!loaded || !!loadError || saving} className={cn(actionClass, "bg-rose-600 text-white hover:bg-rose-700")}><Plus size={17} />New session</button>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-7xl space-y-7 px-4 py-7 sm:px-6">
        <div role="status" aria-live="polite" className="text-sm text-emerald-700">{notice}</div>
        {loadError && <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">{loadError}<button type="button" onClick={() => window.location.reload()} className="ml-3 underline">Retry</button></div>}
        {ledgerError && <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">{ledgerError}<button type="button" onClick={() => window.location.reload()} className="ml-3 underline">Retry</button></div>}
        {error && !sessionForm && !tournamentForm && withdrawalAmount === null && !deleteTarget && <p role="alert" className="text-sm text-rose-700">{error}</p>}

        {!loaded ? <div role="status" className="flex items-center justify-center gap-3 py-24 text-secondary"><LoaderCircle className="animate-spin" size={20} />Loading sessions...</div> : !loadError && <>
          <section aria-label="Bankroll overview" className="space-y-4">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
              {[
                { label: "Total bankroll", value: dashboardWithdrawals ? formatMoney(dashboardWithdrawals.balance) : "--", icon: Wallet },
                { label: "Total deposits", value: formatMoney(totalDeposits(sessions)), icon: ArrowUpToLine },
                { label: "Net profit", value: <Net amount={totals.net} />, icon: Trophy },
                { label: "Total withdrawn", value: dashboardWithdrawals ? formatMoney(dashboardWithdrawals.withdrawn) : "--", icon: ArrowDownToLine, actions: <>
                  <button type="button" aria-haspopup="dialog" onClick={openWithdrawalForm} className={cn(actionClass, "min-h-8 border border-sky-100 px-2 py-1 text-xs text-sky-800 hover:bg-sky-50")}>Withdraw</button>
                  <button type="button" aria-haspopup="dialog" onClick={openWithdrawalHistory} className={cn(actionClass, "min-h-8 px-2 py-1 text-xs text-sky-800 hover:bg-sky-50")}>History</button>
                </> },
                { label: "Tournaments", value: totals.count, icon: Spade },
                { label: "Targets reached", value: `${totals.completed} / ${sessions.length}`, icon: Flag },
              ].map(({ label, value, icon: Icon, actions }) => (
                <div key={label} className={cn(detailCardClass, "p-3 sm:p-3")}>
                  <span className="mb-2 flex items-center gap-2 text-xs font-medium text-secondary"><Icon size={15} aria-hidden="true" />{label}</span>
                  <span className="block break-words text-xl font-semibold tabular-nums sm:text-2xl">{value}</span>
                  {actions && <div className="mt-2 flex flex-wrap gap-1">{actions}</div>}
                </div>
              ))}
            </div>
            <PokerProgress sessions={sessions} />
          </section>

          {sessions.length === 0 ? <section className="flex flex-col items-center gap-4 py-16 text-center"><Target size={38} className="text-rose-500" /><h2 className="text-xl font-semibold">No bankroll sessions yet</h2><button type="button" onClick={() => openSession()} className={cn(actionClass, "bg-rose-600 text-white hover:bg-rose-700")}><Plus size={17} />Create session</button></section> : <div className="grid items-start gap-8 lg:grid-cols-[280px_minmax(0,1fr)]">
            <aside aria-label="Bankroll sessions" className="min-w-0">
              <div className="mb-3 flex items-center justify-between"><h2 className="font-semibold">Sessions</h2><span className="text-xs text-secondary">{sessions.length} total</span></div>
              <div className="space-y-3">
                {summaries.map((session) => <button key={session.id} type="button" onClick={() => { setSelectedId(session.id); setError(""); }} aria-pressed={selected.id === session.id} className={cn("w-full rounded-lg border bg-white p-4 text-left transition-colors", selected.id === session.id ? "border-rose-400 ring-1 ring-rose-100" : "border-border hover:border-gray-400")}>
                  <div className="mb-2 flex items-start justify-between gap-2"><span className="min-w-0 break-words text-sm font-semibold">{session.name}</span><ChevronRight size={17} className="shrink-0 text-secondary" /></div>
                  <div className="mb-3 flex flex-wrap items-center gap-1.5 text-xs text-secondary"><span>{formatMoney(session.startingBankroll)}</span><ArrowRight size={12} /><span>{formatMoney(session.targetBankroll)}</span></div>
                  <BankrollProgress value={session.summary.progress} label={`${session.name} target progress`} className="mb-2" />
                  <div className="flex flex-wrap justify-between gap-1 text-xs"><span className="font-semibold tabular-nums">{formatMoney(session.summary.balance)}</span><Net amount={session.summary.net} /></div>
                </button>)}
              </div>
            </aside>

            <section aria-label="Selected session" className="min-w-0 space-y-4 rounded-2xl border border-sky-200 bg-linear-to-br from-white to-[#D7EFFF] p-3 sm:p-5">
              <div className={detailCardClass}>
                <div className="mb-4 flex items-start justify-between gap-2">
                  <div className="min-w-0"><p className="mb-1 text-xs font-semibold uppercase text-secondary">Bankroll roadmap</p><h2 className="break-words text-xl font-semibold">{selected.name}</h2></div>
                  <div className="flex shrink-0"><button type="button" className={iconClass} aria-label="Edit session" title="Edit session" onClick={() => openSession(selected)} disabled={saving}><Pencil size={17} /></button><button type="button" className={cn(iconClass, "hover:text-rose-600")} aria-label="Delete session" title="Delete session" disabled={saving} onClick={() => removeEntry()}><Trash2 size={17} /></button></div>
                </div>
                <div className="flex flex-wrap items-end justify-between gap-3"><div><p className="text-xs text-secondary">Current bankroll</p><p className="break-words text-3xl font-semibold tabular-nums">{formatMoney(selected.summary.balance)}</p></div><div className="text-right text-sm"><p className="text-secondary">Target</p><p className="font-semibold tabular-nums">{formatMoney(selected.targetBankroll)}</p></div></div>
                <BankrollProgress key={selected.id} label="Progress toward bankroll target" value={selected.summary.progress} className="my-3 h-2.5 w-full" />
                <div className="flex flex-wrap justify-between gap-2 text-xs text-secondary"><span>Started at {formatMoney(selected.startingBankroll)}</span><span className="flex items-center gap-1">{selected.summary.remaining === 0 ? <><Check size={14} />Target reached</> : `${formatMoney(selected.summary.remaining)} to target`} ({Math.floor(selected.summary.progress)}%)</span></div>
                <dl className="mt-5 grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
                  <div className="rounded-lg border border-sky-100 bg-sky-50/50 p-3"><dt className="text-xs text-secondary">Total buy-ins</dt><dd className="mt-1 break-words font-medium tabular-nums">{formatMoney(selected.summary.buyIns)}</dd></div>
                  <div className="rounded-lg border border-sky-100 bg-sky-50/50 p-3"><dt className="text-xs text-secondary">Total payouts</dt><dd className="mt-1 break-words font-medium tabular-nums">{formatMoney(selected.summary.payouts)}</dd></div>
                  <div className="rounded-lg border border-sky-100 bg-sky-50/50 p-3"><dt className="text-xs text-secondary">Net profit</dt><dd className="mt-1 break-words font-medium"><Net amount={selected.summary.net} /></dd></div>
                </dl>
              </div>

              <div className={detailCardClass}>
                <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                  <h3 className="font-semibold">Tournament history <span className="ml-1 text-sm font-normal text-secondary">({tournaments.length})</span></h3>
                  <div className="flex max-w-full flex-wrap gap-2">
                    <div className="relative max-w-full">
                      <CalendarDays size={16} aria-hidden="true" className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-secondary" />
                      <select aria-label="Select all tournaments by date" value={mergeDate} disabled={saving || mergeableDates.length === 0} onChange={(event) => {
                        const date = mergeableDates.find((entry) => entry.date === event.target.value);
                        setSelection({ sessionId: selected.id, date: date?.date, ids: date?.ids || [] });
                      }} className={cn(actionClass, "max-w-full appearance-none border border-border bg-white pl-10 pr-10 text-left hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-500")}>
                        <option value="">{mergeDate ? "Clear date selection" : "Select all by date"}</option>
                        {mergeableDates.map(({ date, ids }) => <option key={date} value={date}>{new Date(`${date}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })} ({ids.length})</option>)}
                      </select>
                      <ChevronDown size={16} aria-hidden="true" className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-secondary" />
                    </div>
                    <button type="button" onClick={() => changeTournamentGroup()} disabled={saving || selectedTournaments.length < 2} className={cn(actionClass, "border border-border bg-white hover:bg-muted")}><Layers size={16} />Merge{selectedTournaments.length > 0 && ` (${selectedTournaments.length})`}</button>
                    <button type="button" onClick={() => openTournament()} disabled={saving} className={cn(actionClass, "border border-border bg-white hover:bg-muted")}><Plus size={16} />Quick add</button>
                  </div>
                </div>
                {tournaments.length === 0 ? <div className="border-y border-dashed border-border py-12 text-center text-sm text-secondary">No tournament results yet.</div> : <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleTournamentDragEnd}><SortableContext items={tournaments.map((tournament) => tournament.id)} strategy={verticalListSortingStrategy}><div className="divide-y divide-border border-y border-border">
                  {historyGroups.map((group) => group.id ? <div key={`group-${group.id}`} className="bg-muted/30 px-3 py-4 sm:px-4">
                    <div className="flex items-start justify-between gap-2"><div className="min-w-0"><h4 className="text-sm font-semibold">{new Date(`${group.date}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}</h4><p className="mt-1 text-xs text-secondary">{group.records.length} {group.records.length === 1 ? "tournament" : "tournaments"}{group.records.some((record) => record.endedAt === null) && " · Payouts pending"}</p></div><button type="button" className={iconClass} title="Unmerge tournaments" aria-label={`Unmerge tournaments on ${group.date}`} disabled={saving} onClick={() => changeTournamentGroup(group.id)}><Ungroup size={17} /></button></div>
                    <dl className="mt-3 grid grid-cols-3 gap-3 text-xs"><div><dt className="text-secondary">Buy-ins</dt><dd className="mt-1 break-words tabular-nums">{formatMoney(group.buyIn)}</dd></div><div><dt className="text-secondary">Payouts</dt><dd className="mt-1 break-words tabular-nums">{formatMoney(group.payout)}</dd></div><div><dt className="text-secondary">Net</dt><dd className="mt-1 break-words font-semibold"><Net amount={group.payout - group.buyIn} /></dd></div></dl>
                    <details className="mt-3"><summary className="cursor-pointer text-sm font-medium text-secondary">Tournament details</summary><div className="mt-2 divide-y divide-border border-t border-border">{group.records.map(renderTournament)}</div></details>
                  </div> : renderTournament(group.records[0]))}
                </div></SortableContext></DndContext>}
              </div>
            </section>
          </div>}
        </>}
      </div>

      {withdrawalAmount !== null && <Modal title="Withdraw" busy={saving} onClose={() => { setWithdrawalAmount(null); setError(""); }}>
        <form onSubmit={saveWithdrawal} className="space-y-4">
          <Field label="Withdrawal amount ($)"><MoneyInput min="0.01" max={(Math.max(0, dashboardWithdrawals?.balance ?? 0) / 100).toFixed(2)} value={withdrawalAmount} onChange={setWithdrawalAmount} /></Field>
          {error && <p role="alert" className="text-sm text-rose-700">{error}</p>}
          {ledgerError && <p role="alert" className="text-sm text-rose-700">{ledgerError}</p>}
          {!dashboardWithdrawals && !ledgerError && <p role="status" className="text-sm text-secondary">Loading available bankroll...</p>}
          {dashboardWithdrawals && dashboardWithdrawals.balance <= 0 && <p className="text-sm text-secondary">There is no available bankroll to withdraw.</p>}
          <div className="flex justify-end"><button disabled={saving || !dashboardWithdrawals || dashboardWithdrawals.balance <= 0} className={cn(actionClass, "bg-rose-600 text-white hover:bg-rose-700")}>{saving ? <LoaderCircle size={16} className="animate-spin" /> : <ArrowDownToLine size={16} />}Record withdrawal</button></div>
        </form>
      </Modal>}

      {withdrawalHistoryOpen && <Modal title="Withdrawal history" drawer onClose={() => setWithdrawalHistoryOpen(false)}>
        {ledgerError ? <p role="alert" className="text-sm text-rose-700">{ledgerError}</p> : !dashboardWithdrawals ? <p role="status" className="text-sm text-secondary">Loading withdrawals...</p> : dashboardWithdrawals.history.length === 0 ? <p className="text-sm text-secondary">No withdrawals yet.</p> : (
          <ol className="divide-y divide-border">
            {dashboardWithdrawals.history.map((withdrawal) => <li key={`${withdrawal.sessionId || "overview"}-${withdrawal.id}`} className="flex items-start justify-between gap-4 py-4">
              <time dateTime={withdrawal.time ? `${withdrawal.date}T${withdrawal.time}` : withdrawal.date} className="text-sm font-medium">{new Date(`${withdrawal.date}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}{withdrawal.time && ` at ${withdrawal.time}`}</time>
              <span className="min-w-0 break-words text-right text-sm font-semibold tabular-nums">{formatMoney(-withdrawal.amount)}</span>
            </li>)}
          </ol>
        )}
      </Modal>}

      {deleteTarget && <Modal title={deleteTarget.tournament ? "Delete tournament?" : "Delete session?"} destructive busy={saving} onClose={() => setDeleteTarget(null)}>
        <div className="space-y-5">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-rose-50 text-rose-600"><Trash2 size={20} /></div>
            <div className="min-w-0 space-y-2">
              <p className="break-words text-sm font-semibold">{deleteTarget.name}</p>
              <p id="poker-delete-description" className="text-sm leading-6 text-secondary">{deleteTarget.tournament ? "This tournament and its result will be permanently removed from your bankroll history." : "This session and all its tournament and withdrawal history will be permanently removed."} This cannot be undone.</p>
            </div>
          </div>
          {error && <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
          <div className="flex flex-wrap justify-end gap-2 border-t border-border pt-4">
            <button type="button" data-initial-focus disabled={saving} onClick={() => setDeleteTarget(null)} className={cn(actionClass, "border border-border bg-white hover:bg-muted")}>Cancel</button>
            <button type="button" disabled={saving} onClick={confirmDelete} className={cn(actionClass, "bg-rose-600 text-white hover:bg-rose-700")}>{saving ? <LoaderCircle size={16} className="animate-spin" /> : <Trash2 size={16} />}{saving ? "Deleting..." : deleteTarget.tournament ? "Delete tournament" : "Delete session"}</button>
          </div>
        </div>
      </Modal>}

      {sessionForm && <Modal title={sessionForm.id ? "Edit session" : "New bankroll session"} busy={saving} onClose={() => setSessionForm(null)}>
        <form onSubmit={saveSession} className="space-y-4">
          <Field label="Session name"><input className={inputClass} required maxLength={100} value={sessionForm.name} onChange={(event) => setSessionForm({ ...sessionForm, name: event.target.value })} placeholder="$100 to $1,000 challenge" /></Field>
          <div className="grid grid-cols-2 gap-3"><Field label="Starting bankroll ($)"><MoneyInput value={sessionForm.start} onChange={(start) => setSessionForm({ ...sessionForm, start })} /></Field><Field label="Target bankroll ($)"><MoneyInput value={sessionForm.target} onChange={(target) => setSessionForm({ ...sessionForm, target })} /></Field></div>
          {error && <p role="alert" className="text-sm text-rose-700">{error}</p>}
          <div className="flex justify-end gap-2 pt-2"><button type="button" disabled={saving} onClick={() => setSessionForm(null)} className={cn(actionClass, "hover:bg-muted")}>Cancel</button><button disabled={saving} className={cn(actionClass, "bg-rose-600 text-white hover:bg-rose-700")}>{saving ? <LoaderCircle size={16} className="animate-spin" /> : <Check size={16} />}Save session</button></div>
        </form>
      </Modal>}

      {tournamentForm && <Modal title={tournamentForm.completing ? "Finish tournament" : tournamentForm.id ? "Edit tournament" : "Quick add tournament"} busy={saving} onClose={() => setTournamentForm(null)}>
        <form onSubmit={saveTournament} className="space-y-4">
          {!tournamentForm.completing && <>
            <Field label="Buy-in ($)"><MoneyInput value={tournamentForm.buyIn} onChange={(buyIn) => setTournamentForm({ ...tournamentForm, buyIn })} /></Field>
            <Field label={tournamentForm.id ? "Tournament name" : "Tournament name (optional)"}><input className={inputClass} required={Boolean(tournamentForm.id)} maxLength={100} value={tournamentForm.name} onChange={(event) => setTournamentForm({ ...tournamentForm, name: event.target.value })} /></Field>
            {tournamentForm.id && !tournamentForm.timed && <>
              <Field label="Date"><input type="date" className={inputClass} required value={tournamentForm.date} onChange={(event) => setTournamentForm({ ...tournamentForm, date: event.target.value })} /></Field>
              <Field label="Play time (optional)"><input type="time" className={inputClass} value={tournamentForm.time} onChange={(event) => setTournamentForm({ ...tournamentForm, time: event.target.value })} /></Field>
            </>}
          </>}
          {(tournamentForm.completing || (tournamentForm.id && !tournamentForm.running)) && <Field label="Total payout ($)"><MoneyInput value={tournamentForm.payout} onChange={(payout) => setTournamentForm({ ...tournamentForm, payout })} /></Field>}
          <div className="flex justify-between border-y border-border py-3 text-sm font-semibold"><span>Net profit</span><output aria-live="polite">{previewNet === null ? "--" : <Net amount={previewNet} />}</output></div>
          {error && <p role="alert" className="text-sm text-rose-700">{error}</p>}
          <div className="flex flex-wrap justify-end gap-2 pt-2"><button type="button" disabled={saving} onClick={() => setTournamentForm(null)} className={cn(actionClass, "hover:bg-muted")}>Cancel</button><button disabled={saving} className={cn(actionClass, "bg-rose-600 text-white hover:bg-rose-700")}>{saving ? <LoaderCircle size={16} className="animate-spin" /> : <Check size={16} />}{tournamentForm.completing ? "Mark done" : tournamentForm.id ? "Save changes" : "Save tournament"}</button></div>
        </form>
      </Modal>}
    </main>
  );
}