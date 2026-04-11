import { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export function Button({
    className,
    variant = "primary",
    size = "md",
    icon: Icon,
    children,
    ...props
}) {
    const variants = {
        primary: "bg-primary text-primary-foreground hover:bg-orange-700 shadow-md",
        secondary: "bg-muted text-foreground hover:bg-gray-200",
        outline: "border border-border bg-transparent hover:bg-muted text-foreground",
        ghost: "bg-transparent hover:bg-muted text-foreground",
    };

    const sizes = {
        sm: "px-3 py-1.5 text-sm",
        md: "px-4 py-2",
        lg: "px-6 py-3 text-lg font-medium",
    };

    return (
        <button
            className={cn(
                "inline-flex items-center justify-center gap-2 rounded-xl transition-all active:scale-95 disabled:opacity-50 disabled:pointer-events-none",
                variants[variant],
                sizes[size],
                className
            )}
            {...props}
        >
            {Icon && <Icon className="w-4 h-4" />}
            {children}
        </button>
    );
}

export function Card({ className, children, ...props }) {
    return (
        <div
            className={cn(
                "rounded-2xl border border-border bg-card p-4 shadow-sm transition-shadow hover:shadow-md",
                className
            )}
            {...props}
        >
            {children}
        </div>
    );
}
