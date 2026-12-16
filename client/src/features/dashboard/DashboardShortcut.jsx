import { Link } from "react-router-dom";
import { Button } from "@/components/ui/primitives";

export function DashboardShortcut({ to, children, count, unit, variant = "outline" }) {
    return (
        <Button asChild variant={variant}>
            <Link to={to}>
                {children}
                {count != null && (
                    <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-semibold text-primary tabular-nums">
                        {count}{unit && ` ${unit}`}
                    </span>
                )}
            </Link>
        </Button>
    );
}
