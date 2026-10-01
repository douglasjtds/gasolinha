"use client";

import { useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { createClient } from "@/lib/supabase/client";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";

export function ForgotPasswordForm() {
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      const supabase = createClient();
      const { error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: `${window.location.origin}/auth/callback?next=/redefinir-senha`,
      });

      // Só limite de envio vira erro. Qualquer outra resposta mostra a mesma
      // mensagem, exista a conta ou não — a tela não pode servir para
      // descobrir quais e-mails estão cadastrados.
      const msg = error?.message.toLowerCase() ?? "";
      if (msg.includes("rate limit") || msg.includes("too many requests")) {
        setError("Muitas tentativas. Aguarde um momento e tente novamente.");
        return;
      }
      setSent(true);
    } catch {
      setError("Erro de conexão. Tente novamente.");
    } finally {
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
          <h2 className="text-base font-medium text-zinc-900 mb-1.5">
            Esqueci minha senha
          </h2>

          {sent ? (
            <p className="text-sm text-zinc-600" role="status">
              Se houver uma conta com <strong className="font-medium">{email}</strong>,
              enviamos um link para criar uma nova senha. Confira sua caixa de
              entrada e o spam.
            </p>
          ) : (
            <>
              <p className="text-sm text-zinc-500 mb-5">
                Informe o e-mail da sua conta e enviaremos um link para criar uma
                nova senha.
              </p>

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
                    autoComplete="email"
                    placeholder="seu@email.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                    className="bg-zinc-50/50 border-zinc-200 text-zinc-900 text-sm rounded-xl px-4 py-3 h-auto focus-visible:ring-1 focus-visible:ring-primary focus-visible:border-primary placeholder:text-zinc-300"
                  />
                </div>

                {error && <p className="text-sm text-destructive">{error}</p>}

                <Button
                  type="submit"
                  disabled={loading}
                  className="w-full py-3 h-auto rounded-xl text-sm font-medium active:scale-[0.98] transition-all"
                >
                  {loading ? "Enviando..." : "Enviar link"}
                </Button>
              </form>
            </>
          )}
        </div>

        <p className="text-center text-sm text-zinc-500 mt-5">
          Lembrou?{" "}
          <Link href="/login" className="text-primary font-medium hover:underline">
            Voltar para o login
          </Link>
        </p>
      </div>
    </div>
  );
}
