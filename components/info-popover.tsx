"use client";

import { Info } from "lucide-react";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";

export function InfoPopover({ children }: { children: React.ReactNode }) {
  return (
    <Popover>
      <PopoverTrigger
        type="button"
        aria-label="Mais informações"
        className="inline-flex items-center justify-center text-muted-foreground/70 hover:text-foreground"
      >
        <Info className="size-3" />
      </PopoverTrigger>
      <PopoverContent className="w-64 text-xs leading-relaxed" sideOffset={6}>
        {children}
      </PopoverContent>
    </Popover>
  );
}
