"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import { createClient } from "@/lib/supabase/client";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { Button } from "@/components/ui/button";
import { OAuthButton } from "@/components/auth/oauth-button";
import { safeNextPath } from "@/lib/auth-redirect";

function translateAuthError(error: { message: string }): string {
  const msg = error.message.toLowerCase();
  if (msg.includes("invalid login credentials"))
    return "Email ou senha incorretos.";
  if (msg.includes("email not confirmed"))
    return "Email ainda não confirmado. Verifique sua caixa de entrada.";
  if (msg.includes("rate limit") || msg.includes("too many requests"))
    return "Muitas tentativas. Aguarde um momento e tente novamente.";
  return "Erro ao entrar. Tente novamente.";
}

function translateUrlError(code: string): string {
  if (code === "oauth_failed")
    return "Falha ao entrar com Google. Tente novamente.";
  if (code === "otp_failed")
    return "O link expirou ou já foi usado. Tente novamente.";
  if (code === "recovery_failed")
    return "O link de redefinição expirou ou já foi usado. Peça um novo em \"Esqueci minha senha\".";
  if (code === "missing_params")
    return "Sessão inválida. Tente entrar novamente.";
  return "";
}

export function LoginForm({
  initialError,
  next,
}: {
  initialError?: string;
  next?: string;
}) {
  const destination = safeNextPath(next);
  const signupHref = next
    ? `/signup?next=${encodeURIComponent(destination)}`
    : "/signup";
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState(
    initialError ? translateUrlError(initialError) : ""
  );
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      const supabase = createClient();
      const { error } = await supabase.auth.signInWithPassword({
        email,
        password,
      });

      if (error) {
        setError(translateAuthError(error));
        setLoading(false);
        return;
      }

      router.refresh();
      router.push(destination);
    } catch {
      setError("Erro de conexão. Tente novamente.");
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-zinc-50 flex items-center justify-center px-4">
      <div className="w-full max-w-sm">
        <div className="flex justify-center mb-8">
          <Image
            src="/icons/longIcon-trimmed.png"
            alt="Gasolinha"
            width={200}
            height={57}
            className="h-10 w-auto"
          />
        </div>

        <div className="bg-white rounded-3xl border border-zinc-200 p-5 shadow-sm">
          <h2 className="text-base font-medium text-zinc-900 mb-5">Entrar</h2>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <Label
                htmlFor="email"
                className="text-xs font-medium text-zinc-700 mb-1.5"
              >
                Email
              </Label>
              <Input
                id="email"
                type="email"
                placeholder="seu@email.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                className="bg-zinc-50/50 border-zinc-200 text-zinc-900 text-sm rounded-xl px-4 py-3 h-auto focus-visible:ring-1 focus-visible:ring-primary focus-visible:border-primary placeholder:text-zinc-300"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <Label
                  htmlFor="password"
                  className="text-xs font-medium text-zinc-700"
                >
                  Senha
                </Label>
                <Link
                  href="/esqueci-senha"
                  className="text-xs text-primary font-medium hover:underline"
                >
                  Esqueci minha senha
                </Link>
              </div>
              <Input
                id="password"
                type="password"
                placeholder="••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                className="bg-zinc-50/50 border-zinc-200 text-zinc-900 text-sm rounded-xl px-4 py-3 h-auto focus-visible:ring-1 focus-visible:ring-primary focus-visible:border-primary placeholder:text-zinc-300"
              />
            </div>

            {error && (
              <p className="text-sm text-destructive">{error}</p>
            )}

            <Button
              type="submit"
              disabled={loading}
              className="w-full py-3 h-auto rounded-xl text-sm font-medium active:scale-[0.98] transition-all"
            >
              {loading ? "Entrando..." : "Entrar"}
            </Button>
          </form>

          <div className="flex items-center gap-3 my-5">
            <Separator className="flex-1" />
            <span className="text-xs text-zinc-400">ou</span>
            <Separator className="flex-1" />
          </div>

          <OAuthButton next={destination} />
        </div>

        <p className="text-center text-sm text-zinc-500 mt-5">
          Não tem conta?{" "}
          <Link href={signupHref} className="text-primary font-medium hover:underline">
            Criar conta
          </Link>
        </p>
      </div>
    </div>
  );
}
