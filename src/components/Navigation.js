"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Wallet, Zap, Spade } from "lucide-react";
import { cn } from "@/lib/utils";

export default function Navigation() {
  const pathname = usePathname();

  return (
    <nav className="fixed bottom-6 left-1/2 -translate-x-1/2 w-[calc(100%-3rem)] max-w-sm glass border border-border/50 rounded-2xl p-2 shadow-2xl z-50">
      <div className="flex items-center justify-around">
        <Link
          href="/"
          className={cn(
            "flex-1 flex flex-col items-center gap-1.5 py-3 rounded-xl transition-all group",
            pathname === "/" ? "bg-emerald-500/10 text-emerald-600 scale-100 shadow-sm" : "text-secondary hover:bg-muted scale-95"
          )}
        >
          <Wallet className={cn("w-6 h-6 transition-transform group-hover:scale-110", pathname === "/" && "fill-emerald-500/20")} />
          <span className="text-[10px] font-bold uppercase tracking-widest">Finance</span>
        </Link>
        <div className="w-px h-10 bg-border/50 mx-2" />
        <Link
          href="/utilities"
          className={cn(
            "flex-1 flex flex-col items-center gap-1.5 py-3 rounded-xl transition-all group",
            pathname === "/utilities" ? "bg-amber-500/10 text-amber-600 scale-100 shadow-sm" : "text-secondary hover:bg-muted scale-95"
          )}
        >
          <Zap className={cn("w-6 h-6 transition-transform group-hover:scale-110", pathname === "/utilities" && "fill-amber-500/20")} />
          <span className="text-[10px] font-bold uppercase tracking-widest">Utilities</span>
        </Link>
        <div className="w-px h-10 bg-border/50 mx-2" />
        <Link
          href="/poker"
          aria-current={pathname === "/poker" ? "page" : undefined}
          className={cn(
            "flex-1 flex flex-col items-center gap-1.5 py-3 rounded-xl transition-all group",
            pathname === "/poker" ? "bg-rose-500/10 text-rose-600 scale-100 shadow-sm" : "text-secondary hover:bg-muted scale-95"
          )}
        >
          <Spade className={cn("w-6 h-6 transition-transform group-hover:scale-110", pathname === "/poker" && "fill-rose-500/20")} />
          <span className="text-[10px] font-bold uppercase tracking-widest">Poker</span>
        </Link>
      </div>
    </nav>
  );
}
