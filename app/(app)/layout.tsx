"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { OfflineIndicator } from "@/components/offline-indicator";
import { OutboxSync } from "@/components/outbox-sync";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { clearCache, readCache, writeCache } from "@/lib/offline-cache";
import { clearOfflinePages } from "@/lib/offline-routes";
import { PLANS, getEffectivePlan, type Plan } from "@/lib/plans";
import { LAST_USER_KEY, dataOrThrow, getCurrentUser } from "@/lib/supabase-result";
import { listPending } from "@/lib/refuel-outbox";
import { logoutUnsentMessage } from "@/lib/refuel-messages";
import { planCacheKey } from "@/lib/offline-snapshot";
import { User, LogOut, ChevronDown, PlayCircle } from "lucide-react";
import { OnboardingTutorial } from "@/components/onboarding-tutorial";
import { getVisibleClips } from "@/lib/tutorial";
import { UserAvatar } from "@/components/user-avatar";
import { PROFILE_UPDATED_EVENT, getAvatarUrl } from "@/lib/avatar";

export default function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const [plan, setPlan] = useState<Plan | null>(null);
  const [avatar, setAvatar] = useState<{ src: string | null; name: string } | null>(
    null
  );
  const [menuOpen, setMenuOpen] = useState(false);
  // Quantos abastecimentos da fila ainda não subiram; > 0 abre a confirmação.
  const [unsentOnLogout, setUnsentOnLogout] = useState(0);
  const [loggingOut, setLoggingOut] = useState(false);
  const [tutorialOpen, setTutorialOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    async function fetchProfile() {
      // O badge e a foto são secundários: em qualquer falha ficam ocultos (o
      // menu volta ao ícone). O que não pode é mostrar "Grátis" para um
      // assinante porque o perfil não carregou.
      try {
        const supabase = createClient();
        const user = await getCurrentUser(supabase);
        if (!user) return;
        const res = await supabase
          .from("profiles")
          .select("name, avatar_path, plan, plan_expires_at")
          .eq("id", user.id)
          .single();
        const data = dataOrThrow(res);
        // Valores crus: o vencimento é reavaliado offline.
        writeCache(planCacheKey(user.id), {
          plan: data.plan,
          plan_expires_at: data.plan_expires_at,
        });
        setPlan(getEffectivePlan(data.plan, data.plan_expires_at));
        setAvatar({
          src: getAvatarUrl(supabase, data.avatar_path, user),
          name: data.name || user.email || "",
        });
      } catch {
        // Badge oculto, ícone no lugar da foto.
      }
    }
    fetchProfile();
    // "Minha conta" avisa quando nome ou foto mudam (lib/avatar.ts).
    window.addEventListener(PROFILE_UPDATED_EVENT, fetchProfile);
    return () => window.removeEventListener(PROFILE_UPDATED_EVENT, fetchProfile);
  }, []);

  // Close menu on outside click
  useEffect(() => {
    if (!menuOpen) return;
    function handleClick(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, [menuOpen]);

  // Sai para a landing, não para /login: com o app instalado abrindo direto no
  // dashboard, o logout virou o único caminho natural de volta para a página
  // de marketing (preços, FAQ). Quem quer só reentrar tem o "Entrar" lá.
  //
  // Navegação dura, não router.push: a landing monta o PwaRedirect, que lê a
  // sessão para decidir se manda o app instalado para o dashboard. Numa
  // navegação client-side ele corria com o signOut e às vezes ainda lia a
  // sessão antiga — o usuário pedia para sair e era rebatido para /dashboard,
  // de onde o middleware o jogava em /login. Recarregar a página reconstrói o
  // cliente Supabase a partir dos cookies já limpos, e de quebra descarta todo
  // o estado da sessão anterior.
  const handleLogout = async () => {
    setLoggingOut(true);
    const supabase = createClient();
    clearCache("gasolinha:cache:");
    // O HTML das páginas guardado pelo SW foi renderizado com esta sessão.
    clearOfflinePages();
    // A fila de abastecimentos NÃO é limpa: apagá-la perderia, em silêncio, o que
    // o usuário digitou offline. Fica no aparelho, isolada por user_id, e é
    // enviada quando a mesma conta entrar de novo.
    await supabase.auth.signOut();
    window.location.assign("/");
  };

  // Sair com itens na fila (pendentes ou não sincronizados) pede confirmação:
  // eles não se perdem, mas só sobem quando esta conta entrar de novo neste
  // aparelho — e o usuário precisa saber disso antes de sair.
  const requestLogout = async () => {
    const userId = readCache<string>(LAST_USER_KEY)?.data;
    // Falha ao ler a fila não pode impedir o logout.
    const unsent = userId ? await listPending(userId).catch(() => []) : [];
    if (unsent.length > 0) {
      setUnsentOnLogout(unsent.length);
      return;
    }
    handleLogout();
  };

  return (
    <div className="min-h-screen bg-background">
      <header className="sticky top-0 z-10 bg-background/95 backdrop-blur-md border-b border-border">
        <div className="max-w-5xl mx-auto px-4 md:px-8 flex items-center justify-between h-14">
          <Link
            href="/dashboard"
            className="flex items-center gap-2 font-medium tracking-tighter text-lg uppercase"
          >
            <Image
              src="/icons/icon-96x96.png"
              alt="Gasolinha"
              width={24}
              height={24}
              className="size-6"
            />
            <span>Gasolinha</span>
          </Link>

          <div className="flex items-center gap-2">
            {plan && (
              <Badge
                variant="secondary"
                className="text-[10px] uppercase hidden sm:inline-flex"
              >
                {PLANS[plan].name}
              </Badge>
            )}

            <div className="relative" ref={menuRef}>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setMenuOpen((v) => !v)}
                className="text-muted-foreground hover:text-foreground gap-1"
                aria-haspopup="menu"
                aria-expanded={menuOpen}
                aria-label="Menu da conta"
              >
                {avatar ? (
                  <UserAvatar
                    src={avatar.src}
                    name={avatar.name}
                    className="size-6 text-[10px]"
                  />
                ) : (
                  <User className="size-4" />
                )}
                <ChevronDown className="size-3" />
              </Button>

              {menuOpen && (
                <div
                  role="menu"
                  className="absolute right-0 top-full mt-1 w-48 rounded-lg border border-border bg-popover shadow-lg overflow-hidden z-20"
                >
                  {plan && (
                    <div className="px-3 py-2 border-b border-border sm:hidden">
                      <p className="text-[10px] uppercase tracking-wider text-muted-foreground">
                        Plano
                      </p>
                      <p className="text-sm font-medium">{PLANS[plan].name}</p>
                    </div>
                  )}
                  <Link
                    href="/account"
                    onClick={() => setMenuOpen(false)}
                    className="flex items-center gap-2 px-3 py-2 text-sm hover:bg-muted transition-colors"
                    role="menuitem"
                  >
                    <User className="size-4 text-muted-foreground" />
                    Minha conta
                  </Link>
                  <button
                    type="button"
                    disabled={!plan}
                    onClick={() => {
                      setMenuOpen(false);
                      setTutorialOpen(true);
                    }}
                    className="w-full flex items-center gap-2 px-3 py-2 text-sm hover:bg-muted transition-colors text-left disabled:opacity-50 disabled:pointer-events-none"
                    role="menuitem"
                  >
                    <PlayCircle className="size-4 text-muted-foreground" />
                    Ver tutorial
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      requestLogout();
                    }}
                    className="w-full flex items-center gap-2 px-3 py-2 text-sm hover:bg-muted transition-colors text-left"
                  role="menuitem"
                  >
                    <LogOut className="size-4 text-muted-foreground" />
                    Sair
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      <OfflineIndicator />
      <OutboxSync />

      <Dialog
        open={unsentOnLogout > 0}
        onOpenChange={(open) => {
          if (!open && !loggingOut) setUnsentOnLogout(0);
        }}
      >
        <DialogContent showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>Sair com abastecimentos não enviados?</DialogTitle>
            <DialogDescription>
              {logoutUnsentMessage(unsentOnLogout)}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="destructive"
              onClick={handleLogout}
              disabled={loggingOut}
              className="active:scale-[0.98] transition-all"
            >
              {loggingOut ? "Saindo..." : "Sair mesmo assim"}
            </Button>
            <Button
              variant="outline"
              onClick={() => setUnsentOnLogout(0)}
              disabled={loggingOut}
            >
              Cancelar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <OnboardingTutorial
        open={tutorialOpen}
        clips={
          plan
            ? getVisibleClips({
                vehicleCount: 0,
                refuelCount: 0,
                maintenanceCount: 0,
                plan,
                mode: "review",
              })
            : []
        }
        isReturningUser={false}
        onClose={() => setTutorialOpen(false)}
      />

      <main className="max-w-5xl mx-auto px-4 md:px-8 py-6">{children}</main>
    </div>
  );
}
