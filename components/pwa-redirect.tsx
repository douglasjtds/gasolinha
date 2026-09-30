"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { getIsStandalone } from "@/lib/pwa";

/**
 * Manda o app instalado direto para o dashboard quando já há sessão.
 *
 * O `start_url` do manifest já aponta para /dashboard, mas o iOS congela o
 * manifest no momento da instalação: quem instalou antes continuaria caindo na
 * landing com o botão "Entrar" na cara, parecendo deslogado. Este componente é
 * a ponte para essas instalações antigas — e só age em standalone, então a
 * landing na web fica intacta, inclusive para usuário logado.
 */

function noopSubscribe() {
  return () => {};
}

function getFalse() {
  return false;
}

export function PwaRedirect() {
  // Server-safe snapshot: `getIsStandalone` só existe no browser, e o
  // useSyncExternalStore evita mismatch de hidratação.
  const isStandalone = useSyncExternalStore(
    noopSubscribe,
    getIsStandalone,
    getFalse
  );
  const [settled, setSettled] = useState(false);
  const router = useRouter();

  useEffect(() => {
    if (!isStandalone) return;

    let cancelled = false;

    async function check() {
      const supabase = createClient();
      // getSession lê o cookie local, sem ida ao servidor: aqui só decidimos
      // para onde navegar, e quem valida a sessão de verdade é o middleware.
      const {
        data: { session },
      } = await supabase.auth.getSession();

      if (cancelled) return;

      if (session) {
        // Mantém o overlay no ar até a navegação acontecer.
        router.replace("/dashboard");
        return;
      }

      setSettled(true);
    }

    // Sem sessão legível (ou falha), o certo é mostrar a landing.
    check().catch(() => {
      if (!cancelled) setSettled(true);
    });

    return () => {
      cancelled = true;
    };
  }, [isStandalone, router]);

  if (!isStandalone || settled) return null;

  // Cobre a landing enquanto a checagem roda, para não piscar o conteúdo de
  // marketing antes do redirect.
  return <div aria-hidden className="fixed inset-0 z-[60] bg-background" />;
}
