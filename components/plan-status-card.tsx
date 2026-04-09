import Link from "next/link";
import { Crown, ChevronRight } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { PLANS, isUnlimited, type Plan } from "@/lib/plans";

type PlanStatusCardProps = {
  plan: Plan;
  vehicleCount: number;
};

export function PlanStatusCard({ plan, vehicleCount }: PlanStatusCardProps) {
  const config = PLANS[plan];
  const vehicleLimit = config.vehicleLimit;
  const unlimited = isUnlimited(vehicleLimit);

  return (
    <Link
      href="/account"
      className="block rounded-2xl border border-border bg-card p-4 transition-colors hover:bg-muted/50"
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="rounded-lg bg-primary/10 p-2">
            <Crown className="size-5 text-primary" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-sm font-medium text-foreground">
                Plano
              </span>
              <Badge variant="secondary" className="text-[10px] uppercase">
                {config.name}
              </Badge>
            </div>
            <p className="text-xs text-muted-foreground tabular-nums mt-0.5">
              {unlimited
                ? `${vehicleCount} ${vehicleCount === 1 ? "veículo" : "veículos"} cadastrado${vehicleCount === 1 ? "" : "s"}`
                : `${vehicleCount} de ${vehicleLimit} ${vehicleLimit === 1 ? "veículo" : "veículos"}`}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1 text-xs text-muted-foreground">
          <span className="hidden sm:inline">Ver planos</span>
          <ChevronRight className="size-4" />
        </div>
      </div>
    </Link>
  );
}
