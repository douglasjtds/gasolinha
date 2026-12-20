"use client";

import type * as React from "react";
import { Input } from "@/components/ui/input";
import { maskDecimalInput, toMaskedDecimal } from "@/lib/decimal-mask";
import { sanitizeDecimal } from "@/lib/maintenance";
import { useCoarsePointer } from "@/lib/use-coarse-pointer";

type DecimalInputProps = Omit<
  React.ComponentProps<typeof Input>,
  "value" | "onChange" | "inputMode" | "type"
> & {
  value: string;
  onValueChange: (value: string) => void;
  decimals: number;
  maskedPlaceholder?: string;
};

function moveCaretToEnd(input: HTMLInputElement) {
  requestAnimationFrame(() => {
    const end = input.value.length;
    input.setSelectionRange(end, end);
  });
}

// Campo decimal: em tela de toque usa a máscara com vírgula automática
// (teclado só de dígitos); no desktop mantém a digitação livre.
export function DecimalInput({
  value,
  onValueChange,
  decimals,
  placeholder,
  maskedPlaceholder,
  onFocus,
  ...props
}: DecimalInputProps) {
  const masked = useCoarsePointer();

  if (!masked) {
    return (
      <Input
        {...props}
        type="text"
        inputMode="decimal"
        placeholder={placeholder}
        value={value}
        onFocus={onFocus}
        onChange={(e) => onValueChange(sanitizeDecimal(e.target.value))}
      />
    );
  }

  return (
    <Input
      {...props}
      type="text"
      inputMode="numeric"
      placeholder={maskedPlaceholder ?? placeholder}
      value={toMaskedDecimal(value, decimals)}
      onFocus={(e) => {
        moveCaretToEnd(e.currentTarget);
        onFocus?.(e);
      }}
      onChange={(e) => {
        onValueChange(maskDecimalInput(e.target.value, decimals));
        moveCaretToEnd(e.currentTarget);
      }}
    />
  );
}
