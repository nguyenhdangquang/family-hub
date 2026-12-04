"use client";

import { useSyncExternalStore } from "react";
import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ChartNoAxesCombined } from "lucide-react";
import { buildBankrollDailyTimeline, buildBankrollTimeline, formatMoney } from "@/lib/poker.mjs";
import { cn } from "@/lib/utils";

function subscribeToMotion(callback) {
  const media = window.matchMedia("(prefers-reduced-motion: reduce)");
  media.addEventListener("change", callback);
  return () => media.removeEventListener("change", callback);
}

function getReducedMotion() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function BankrollProgress({ value, label, className }) {
  return (
    <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={value} aria-valuetext={`${Math.floor(value)}% of target`} className={cn("h-1.5 overflow-hidden rounded-full bg-muted", className)}>
      <div className="poker-progress-fill h-full rounded-full bg-rose-500" style={{ width: `${value}%` }} />
    </div>
  );
}

function shortDate(point) {
  if (!point?.date) return "Start";
  return new Date(`${point.date}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

function TimelineTick({ x, y, payload, points }) {
  const point = points[payload.value];
  return <text x={x} y={y} textAnchor="middle" fill="#6b7280" fontSize={11}><tspan x={x} dy={12}>{shortDate(point)}</tspan>{point?.time && <tspan x={x} dy={14}>{point.time}</tspan>}</text>;
}

function ChartTooltip({ active, payload }) {
  if (!active || !payload?.length) return null;
  const point = payload[0].payload;
  return (
    <div className="max-w-[230px] space-y-1 rounded-lg border border-border bg-white p-3 text-xs shadow-md">
      <p className="break-words font-semibold">{point.kind === "day" ? "Daily bankroll" : point.label}</p>
      {point.date && <p className="text-secondary">{point.date}{point.kind !== "day" && ` ${point.time || "(Time not recorded)"}`}</p>}
      {point.kind === "day" && <p className="text-secondary">{point.tournamentCount} tournaments · {point.withdrawalCount} withdrawals</p>}
      {point.kind !== "start" && <p className={point.change < 0 ? "text-rose-600" : "text-emerald-700"}>{point.change > 0 ? "+" : ""}{formatMoney(point.change)}</p>}
      <p className="font-semibold">Bankroll {formatMoney(point.balance)}</p>
    </div>
  );
}

function EventDot({ cx, cy, payload }) {
  if (!Number.isFinite(cx) || !Number.isFinite(cy)) return null;
  return <circle cx={cx} cy={cy} r={payload.hasWithdrawal ? 5 : 3.5} fill={payload.hasWithdrawal ? "#e11d48" : "#047857"} stroke="#fff" strokeWidth={2}><title>{payload.hasWithdrawal ? "Day includes a withdrawal" : payload.label}</title></circle>;
}

const compactMoney = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", notation: "compact", maximumFractionDigits: 1 });

export default function PokerProgress({ session }) {
  const reducedMotion = useSyncExternalStore(subscribeToMotion, getReducedMotion, () => true);
  const data = buildBankrollDailyTimeline(session);
  const events = buildBankrollTimeline(session);

  return (
    <section aria-label="Bankroll over time" className="min-w-0 border-b border-border pb-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h3 className="flex items-center gap-2 font-semibold"><ChartNoAxesCombined size={17} className="text-emerald-700" />Bankroll over time</h3>
        <ul aria-label="Chart legend" className="flex flex-wrap gap-3 text-xs text-secondary">
          <li className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-emerald-700" />Bankroll</li>
          <li className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-rose-600" />Day includes withdrawal</li>
          <li className="flex items-center gap-1.5"><span className="w-3 border-t-2 border-dashed border-amber-600" />Target {formatMoney(session.targetBankroll)}</li>
        </ul>
      </div>
      {data.length === 1 ? <div className="flex h-64 items-center justify-center text-sm text-secondary">No results to chart yet.</div> : <div className="h-72 w-full min-w-0" aria-label="Bankroll chart">
        <ResponsiveContainer width="100%" height="100%" minWidth={0}>
          <LineChart data={data} margin={{ top: 16, right: 12, bottom: 8, left: 0 }} accessibilityLayer>
            <CartesianGrid stroke="#e5e7eb" strokeDasharray="3 3" vertical={false} />
            <XAxis dataKey="index" type="category" minTickGap={35} height={48} padding={{ left: 6, right: 28 }} tick={<TimelineTick points={data} />} interval="preserveStartEnd" axisLine={false} tickLine={false} tickMargin={6} />
            <YAxis width={62} tickFormatter={(value) => compactMoney.format(value / 100)} domain={["auto", "auto"]} tick={{ fontSize: 11, fill: "#6b7280" }} axisLine={false} tickLine={false} />
            <ReferenceLine y={session.targetBankroll} stroke="#d97706" strokeDasharray="5 5" ifOverflow="extendDomain" />
            <Tooltip content={<ChartTooltip />} cursor={{ stroke: "#9ca3af", strokeDasharray: "3 3" }} allowEscapeViewBox={{ x: false, y: false }} />
            <Line name="Bankroll" type="stepAfter" dataKey="balance" stroke="#047857" strokeWidth={2.5} dot={<EventDot />} activeDot={{ r: 6, fill: "#047857", stroke: "#fff", strokeWidth: 2 }} isAnimationActive={!reducedMotion} animationDuration={900} animationEasing="ease-out" />
          </LineChart>
        </ResponsiveContainer>
      </div>}
      {data.length > 1 && <details className="mt-3 text-xs">
        <summary className="w-fit cursor-pointer font-medium text-secondary">Chart data</summary>
        <div className="mt-2 max-h-60 overflow-auto">
          <table className="w-full text-left tabular-nums"><caption className="sr-only">Chronological bankroll events</caption><thead><tr className="border-b border-border"><th scope="col" className="p-2">Date / time</th><th scope="col" className="p-2">Event</th><th scope="col" className="p-2 text-right">Bankroll</th></tr></thead><tbody>
            {events.map((point) => <tr key={point.index} className="border-b border-border/50"><td className="whitespace-nowrap p-2">{point.date || "Start"}{point.date && <span className="block text-secondary">{point.time || "Time not recorded"}</span>}</td><td className="max-w-40 break-words p-2">{point.kind === "withdrawal" ? "Withdrawal" : point.label}</td><td className="whitespace-nowrap p-2 text-right">{formatMoney(point.balance)}</td></tr>)}
          </tbody></table>
        </div>
      </details>}
    </section>
  );
}