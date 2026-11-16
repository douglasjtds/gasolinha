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
  if (msg.includes("already registered") || msg.includes("already been registered"))
    return "Este email já está cadastrado.";
  if (msg.includes("rate limit") || msg.includes("too many requests"))
    return "Muitas tentativas. Aguarde um momento e tente novamente.";
  if (msg.includes("password") && msg.includes("least"))
    return "A senha deve ter no mínimo 6 caracteres.";
  return "Erro ao criar conta. Tente novamente.";
}

export function SignupForm({ next }: { next?: string }) {
  const destination = safeNextPath(next);
  const loginHref = next
    ? `/login?next=${encodeURIComponent(destination)}`
    : "/login";
  const router = useRouter();
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setMessage("");
    setLoading(true);

    try {
      const supabase = createClient();
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          data: { full_name: fullName },
          emailRedirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(destination)}`,
        },
      });

      if (error) {
        setError(translateAuthError(error));
        setLoading(false);
        return;
      }

      if (data.user && !data.session) {
        setMessage("Verifique seu email para confirmar a conta.");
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
          <h2 className="text-base font-medium text-zinc-900 mb-5">
            Criar conta
          </h2>

          {message ? (
            <div className="rounded-xl bg-zinc-50 border border-zinc-200 p-4 text-sm text-zinc-700 text-center">
              {message}
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <Label
                  htmlFor="name"
                  className="text-xs font-medium text-zinc-700 mb-1.5"
                >
                  Nome
                </Label>
                <Input
                  id="name"
                  type="text"
                  placeholder="Seu nome"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  required
                  className="bg-zinc-50/50 border-zinc-200 text-zinc-900 text-sm rounded-xl px-4 py-3 h-auto focus-visible:ring-1 focus-visible:ring-primary focus-visible:border-primary placeholder:text-zinc-300"
                />
              </div>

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
                <Label
                  htmlFor="password"
                  className="text-xs font-medium text-zinc-700 mb-1.5"
                >
                  Senha
                </Label>
                <Input
                  id="password"
                  type="password"
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  minLength={6}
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
                {loading ? "Criando conta..." : "Criar conta"}
              </Button>
            </form>
          )}

          {!message && (
            <>
              <div className="flex items-center gap-3 my-5">
                <Separator className="flex-1" />
                <span className="text-xs text-zinc-400">ou</span>
                <Separator className="flex-1" />
              </div>

              <OAuthButton next={destination} />
            </>
          )}
        </div>

        <p className="text-center text-sm text-zinc-500 mt-5">
          Já tem conta?{" "}
          <Link href={loginHref} className="text-primary font-medium hover:underline">
            Entrar
          </Link>
        </p>
      </div>
    </div>
  );
}
