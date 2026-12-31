"use client";

import { useSyncExternalStore } from "react";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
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

function ChartTooltip({ active, payload }) {
  if (!active || !payload?.length) return null;
  const point = payload[0].payload;
  return (
    <div className="space-y-1 rounded-lg border border-neutral-600 bg-neutral-900 p-3 text-xs text-white shadow-md">
      <p className="font-semibold">{point.index ? `Tournament #${point.index}` : "Start"}</p>
      {point.index > 0 && <p>Net result {formatMoney(point.change)}</p>}
      <p className="font-semibold">Cumulative profit {formatMoney(point.profit)}</p>
    </div>
  );
}

const axisMoney = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 0, maximumFractionDigits: 2 });

export default function PokerProgress({ sessions }) {
  const reducedMotion = useSyncExternalStore(subscribeToMotion, getReducedMotion, () => true);
  const data = buildTournamentProfitTimeline(sessions);

  return (
    <section aria-label="Bankroll over time" className="min-w-0 rounded-xl bg-neutral-900 p-4 text-neutral-100 sm:p-6">
      <div className="mb-4">
        <h3 className="font-semibold">Bankroll over time</h3>
        <p className="mt-1 text-xs text-neutral-300">Cumulative profit after each completed tournament across all sessions.</p>
      </div>
      {data.length === 1 ? <div className="flex h-36 items-center justify-center text-center text-sm text-neutral-300">No completed tournaments to chart yet.</div> : <div className="h-72 w-full min-w-0" aria-label="Tournament profit chart">
        <ResponsiveContainer width="100%" height="100%" minWidth={0}>
          <LineChart data={data} margin={{ top: 16, right: 12, bottom: 8, left: 0 }} accessibilityLayer>
            <CartesianGrid stroke="#525252" vertical={false} />
            <XAxis dataKey="index" type="category" minTickGap={24} interval="preserveStartEnd" padding={{ left: 4, right: 4 }} tick={{ fontSize: 12, fill: "#e5e5e5" }} stroke="#737373" />
            <YAxis orientation="right" width="auto" tickFormatter={(value) => axisMoney.format(value / 100)} domain={["auto", "auto"]} tick={{ fontSize: 12, fill: "#e5e5e5" }} stroke="#737373" />
            <Tooltip content={<ChartTooltip />} cursor={{ stroke: "#9ca3af", strokeDasharray: "3 3" }} allowEscapeViewBox={{ x: false, y: false }} />
            <Line name="Tournament win/loss" type="linear" dataKey="profit" stroke="#34c667" strokeWidth={3} dot={{ r: 2, fill: "#34c667" }} activeDot={{ r: 5 }} isAnimationActive={!reducedMotion} animationDuration={900} animationEasing="ease-out" />
          </LineChart>
        </ResponsiveContainer>
      </div>}
      {data.length > 1 && <p className="text-right text-xs font-medium"><span aria-hidden="true" className="text-green-400">━ </span>Tournament win/loss</p>}
      {data.length > 1 && <details className="mt-3 text-xs">
        <summary className="w-fit cursor-pointer font-medium text-neutral-300">Chart data</summary>
        <div className="mt-2 max-h-60 overflow-auto">
          <table className="w-full text-left tabular-nums"><caption className="sr-only">Completed tournament profit</caption><thead><tr className="border-b border-neutral-600"><th scope="col" className="p-2">Tournament</th><th scope="col" className="p-2 text-right">Net result</th><th scope="col" className="p-2 text-right">Cumulative profit</th></tr></thead><tbody>
            {data.map((point) => <tr key={point.index} className="border-b border-neutral-700"><td className="whitespace-nowrap p-2">{point.index || "Start"}</td><td className="whitespace-nowrap p-2 text-right">{formatMoney(point.change)}</td><td className="whitespace-nowrap p-2 text-right">{formatMoney(point.profit)}</td></tr>)}
          </tbody></table>
        </div>
      </details>}
    </section>
  );
}