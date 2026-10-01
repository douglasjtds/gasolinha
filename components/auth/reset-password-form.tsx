"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { toast } from "sonner";
import { createClient } from "@/lib/supabase/client";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import {
  MIN_PASSWORD_LENGTH,
  translatePasswordError,
  validateNewPassword,
} from "@/lib/password";

const inputClass =
  "bg-zinc-50/50 border-zinc-200 text-zinc-900 text-sm rounded-xl px-4 py-3 h-auto focus-visible:ring-1 focus-visible:ring-primary focus-visible:border-primary placeholder:text-zinc-300";

/**
 * Destino do link de recuperação. O /auth/callback já trocou o link por uma
 * sessão, então basta o updateUser; sem sessão o middleware nem deixa chegar
 * aqui.
 */
export function ResetPasswordForm() {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");

    const invalid = validateNewPassword(password, confirmation);
    if (invalid) {
      setError(invalid);
      return;
    }

    setLoading(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.auth.updateUser({ password });
      if (error) {
        setError(translatePasswordError(error));
        setLoading(false);
        return;
      }
      toast.success("Senha alterada.");
      router.refresh();
      router.push("/dashboard");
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
            Criar nova senha
          </h2>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <Label
                htmlFor="new-password"
                className="text-xs font-medium text-zinc-700 mb-1.5"
              >
                Nova senha
              </Label>
              <Input
                id="new-password"
                type="password"
                autoComplete="new-password"
                placeholder={`Mínimo ${MIN_PASSWORD_LENGTH} caracteres`}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                className={inputClass}
              />
            </div>

            <div>
              <Label
                htmlFor="confirm-password"
                className="text-xs font-medium text-zinc-700 mb-1.5"
              >
                Confirmar nova senha
              </Label>
              <Input
                id="confirm-password"
                type="password"
                autoComplete="new-password"
                value={confirmation}
                onChange={(e) => setConfirmation(e.target.value)}
                required
                className={inputClass}
              />
            </div>

            {error && <p className="text-sm text-destructive">{error}</p>}

            <Button
              type="submit"
              disabled={loading}
              className="w-full py-3 h-auto rounded-xl text-sm font-medium active:scale-[0.98] transition-all"
            >
              {loading ? "Salvando..." : "Salvar nova senha"}
            </Button>
          </form>
        </div>
      </div>
    </div>
  );
}
