"use client";

import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { InfoPopover } from "@/components/info-popover";
import { formatBRL } from "@/lib/currency";
import { formatDateBR } from "@/lib/date";
import type { SelectionSummary } from "@/lib/refuel-calculations";

const num = (value: number, digits = 1) =>
  value.toLocaleString("pt-BR", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });

function Item({
  label,
  info,
  children,
}: {
  label: string;
  info?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div>
      <p className="text-xs text-muted-foreground inline-flex items-center gap-1">
        {label}
        {info && <InfoPopover>{info}</InfoPopover>}
      </p>
      <div className="font-medium tabular-nums">{children}</div>
    </div>
  );
}

export function RefuelSelectionSummaryDialog({
  summary,
  open,
  onOpenChange,
}: {
  summary: SelectionSummary;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { consumption, liquid, gas } = summary;
  const period =
    summary.firstDate && summary.lastDate
      ? summary.firstDate === summary.lastDate
        ? formatDateBR(summary.firstDate)
        : `${formatDateBR(summary.firstDate)} a ${formatDateBR(summary.lastDate)}`
      : "";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle className="tabular-nums">
            {summary.count}{" "}
            {summary.count === 1
              ? "abastecimento selecionado"
              : "abastecimentos selecionados"}
          </DialogTitle>
          <DialogDescription className="tabular-nums">{period}</DialogDescription>
        </DialogHeader>

        <div className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
          <Item
            label="Consumo médio"
            info={
              <>
                Soma dos km rodados dividida pelos litros dos registros
                marcados. Os km de cada registro contam desde o abastecimento
                anterior: se o primeiro marcado foi feito antes de sair de
                viagem, ele inclui o trecho de antes. Registros &quot;Base&quot;
                não entram nessa conta.
              </>
            }
          >
            {consumption.perLiter === null &&
            consumption.perCubicMeter === null ? (
              "—"
            ) : (
              <>
                {consumption.perLiter !== null && (
                  <p>{num(consumption.perLiter)} km/L</p>
                )}
                {consumption.perCubicMeter !== null && (
                  <p>{num(consumption.perCubicMeter)} km/m³</p>
                )}
              </>
            )}
          </Item>

          <Item label="Km rodados">
            {summary.kmDriven !== null
              ? `${num(summary.kmDriven, 0)} km`
              : "—"}
          </Item>

          <Item label="Total gasto">{formatBRL(summary.totalCost)}</Item>

          <Item label={gas && !liquid ? "Metros cúbicos" : "Quantidade"}>
            {liquid && <p>{num(liquid.quantity)} L</p>}
            {gas && <p>{num(gas.quantity)} m³</p>}
          </Item>

          <Item label="Preço médio">
            {liquid && <p>{formatBRL(liquid.avgPrice)}/L</p>}
            {gas && <p>{formatBRL(gas.avgPrice)}/m³</p>}
          </Item>

          <Item
            label="Custo por km"
            info={
              <>
                Valor gasto nos registros com km rodados dividido por esses km.
                Registros &quot;Base&quot; não têm km, então o custo deles fica
                fora da conta, mas entra no total gasto.
              </>
            }
          >
            {summary.costPerKm !== null
              ? `${formatBRL(summary.costPerKm)}/km`
              : "—"}
          </Item>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Fechar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
