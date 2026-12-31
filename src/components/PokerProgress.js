"use client";

import { useSyncExternalStore } from "react";
import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ChartNoAxesCombined } from "lucide-react";
import { buildTournamentProfitTimeline, formatMoney } from "@/lib/poker.mjs";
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

function shortDate(date) {
  if (!date) return "Start";
  return new Date(`${date}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

function ChartTooltip({ active, payload }) {
  if (!active || !payload?.length) return null;
  const point = payload[0].payload;
  return (
    <div className="max-w-[230px] space-y-1 rounded-lg border border-border bg-white p-3 text-xs shadow-md">
      <p className="font-semibold">{point.date || "Start"}</p>
      {point.date && <p className="text-secondary">{point.count} completed · Daily net {formatMoney(point.change)}</p>}
      <p className="font-semibold">Cumulative profit {formatMoney(point.profit)}</p>
    </div>
  );
}

const compactMoney = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", notation: "compact", maximumFractionDigits: 1 });

export default function PokerProgress({ sessions }) {
  const reducedMotion = useSyncExternalStore(subscribeToMotion, getReducedMotion, () => true);
  const data = buildTournamentProfitTimeline(sessions);

  return (
    <section aria-label="Bankroll over time" className="min-w-0 rounded-xl border border-border bg-white p-4 shadow-sm sm:p-6">
      <div className="mb-4">
        <h3 className="flex items-center gap-2 font-semibold"><ChartNoAxesCombined size={17} className="text-emerald-700" />Bankroll over time</h3>
        <p className="mt-1 text-xs text-secondary">Cumulative net profit from completed tournaments across all sessions.</p>
      </div>
      {data.length === 1 ? <div className="flex h-36 items-center justify-center text-center text-sm text-secondary">No completed tournaments to chart yet.</div> : <div className="h-72 w-full min-w-0" aria-label="Tournament profit chart">
        <ResponsiveContainer width="100%" height="100%" minWidth={0}>
          <LineChart data={data} margin={{ top: 16, right: 12, bottom: 8, left: 0 }} accessibilityLayer>
            <CartesianGrid stroke="#e5e7eb" strokeDasharray="3 3" vertical={false} />
            <XAxis dataKey="date" type="category" minTickGap={35} padding={{ left: 6, right: 28 }} tickFormatter={shortDate} tick={{ fontSize: 11, fill: "#6b7280" }} interval="preserveStartEnd" axisLine={false} tickLine={false} tickMargin={6} />
            <YAxis width={62} tickFormatter={(value) => compactMoney.format(value / 100)} domain={["auto", "auto"]} tick={{ fontSize: 11, fill: "#6b7280" }} axisLine={false} tickLine={false} />
            <ReferenceLine y={0} stroke="#9ca3af" strokeDasharray="5 5" />
            <Tooltip content={<ChartTooltip />} cursor={{ stroke: "#9ca3af", strokeDasharray: "3 3" }} allowEscapeViewBox={{ x: false, y: false }} />
            <Line name="Cumulative profit" type="stepAfter" dataKey="profit" stroke="#047857" strokeWidth={2.5} dot={{ r: 3.5, fill: "#047857", stroke: "#fff", strokeWidth: 2 }} activeDot={{ r: 6, fill: "#047857", stroke: "#fff", strokeWidth: 2 }} isAnimationActive={!reducedMotion} animationDuration={900} animationEasing="ease-out" />
          </LineChart>
        </ResponsiveContainer>
      </div>}
      {data.length > 1 && <details className="mt-3 text-xs">
        <summary className="w-fit cursor-pointer font-medium text-secondary">Chart data</summary>
        <div className="mt-2 max-h-60 overflow-auto">
          <table className="w-full text-left tabular-nums"><caption className="sr-only">Daily completed tournament profit</caption><thead><tr className="border-b border-border"><th scope="col" className="p-2">Date</th><th scope="col" className="p-2 text-right">Daily net</th><th scope="col" className="p-2 text-right">Cumulative profit</th></tr></thead><tbody>
            {data.map((point) => <tr key={point.date} className="border-b border-border/50"><td className="whitespace-nowrap p-2">{point.date || "Start"}</td><td className="whitespace-nowrap p-2 text-right">{formatMoney(point.change)}</td><td className="whitespace-nowrap p-2 text-right">{formatMoney(point.profit)}</td></tr>)}
          </tbody></table>
        </div>
      </details>}
    </section>
  );
}