"use client";

import { useState } from "react";
import { User } from "lucide-react";
import { initials } from "@/lib/avatar";
import { cn } from "@/lib/utils";

/**
 * Foto de perfil redonda. Sem foto, ou se ela não carregar (link do Google
 * expirado, offline), mostra as iniciais; sem nome, o ícone. O tamanho das
 * iniciais vem do text-* passado em className, junto com o size-*.
 *
 * <img> e não next/image: a foto vem do Storage ou do googleusercontent, e
 * nenhum dos dois precisa de otimização para 32–64px.
 */
export function UserAvatar({
  src,
  name,
  className,
}: {
  src: string | null;
  name: string;
  className?: string;
}) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const letters = initials(name);
  const showImage = src && failedSrc !== src;

  return (
    <span
      className={cn(
        "relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-muted text-xs text-muted-foreground",
        className
      )}
    >
      {showImage ? (
        // eslint-disable-next-line @next/next/no-img-element -- Storage/Google, fora do next/image
        <img
          src={src}
          alt=""
          referrerPolicy="no-referrer"
          className="size-full object-cover"
          onError={() => setFailedSrc(src)}
        />
      ) : letters ? (
        <span className="font-medium leading-none" aria-hidden>
          {letters}
        </span>
      ) : (
        <User className="size-1/2" aria-hidden />
      )}
    </span>
  );
}
