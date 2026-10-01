"use client";

import { useState } from "react";
import { toast } from "sonner";
import { KeyRound } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  MIN_PASSWORD_LENGTH,
  translatePasswordError,
  validateNewPassword,
} from "@/lib/password";

const inputClass =
  "bg-zinc-50/50 border-zinc-200 text-sm rounded-xl px-4 py-3 h-auto focus-visible:ring-1 focus-visible:ring-primary focus-visible:border-primary placeholder:text-zinc-300";

/**
 * Trocar a senha (conta de e-mail) ou definir uma (conta só Google).
 *
 * Com senha, pede a atual e a confere com signInWithPassword antes do
 * updateUser: o Supabase troca a senha de qualquer sessão aberta sem
 * perguntar, e um celular esquecido logado não deveria bastar para isso.
 */
export function PasswordSection({
  email,
  hasPassword,
}: {
  email: string;
  hasPassword: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState("");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const close = () => {
    setOpen(false);
    setCurrent("");
    setPassword("");
    setConfirmation("");
    setError("");
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");

    const invalid = validateNewPassword(password, confirmation);
    if (invalid) {
      setError(invalid);
      return;
    }

    setSaving(true);
    try {
      const supabase = createClient();

      if (hasPassword) {
        const check = await supabase.auth.signInWithPassword({
          email,
          password: current,
        });
        if (check.error) {
          setError(
            check.error.message.toLowerCase().includes("invalid login credentials")
              ? "Senha atual incorreta."
              : translatePasswordError(check.error)
          );
          return;
        }
      }

      const { error: updateError } = await supabase.auth.updateUser({ password });
      if (updateError) {
        setError(translatePasswordError(updateError));
        return;
      }

      close();
      toast.success(hasPassword ? "Senha alterada." : "Senha definida.");
    } catch {
      setError("Erro de conexão. Tente novamente.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <h2 className="text-base font-semibold">Segurança</h2>
      <div className="mt-3 rounded-2xl border border-border bg-card p-5">
        <div className="flex items-center gap-3">
          <div className="rounded-full bg-muted p-2.5">
            <KeyRound className="size-4 text-muted-foreground" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium">Senha</p>
            <p className="text-xs text-muted-foreground">
              {hasPassword
                ? "Use sua senha para entrar com e-mail."
                : "Você entra com Google. Se quiser, defina uma senha para entrar também com e-mail."}
            </p>
          </div>
          {!open && (
            <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
              {hasPassword ? "Alterar" : "Definir"}
            </Button>
          )}
        </div>

        {open && (
          <form
            onSubmit={handleSubmit}
            className="mt-4 space-y-3 border-t border-border pt-4"
          >
            {/* Ajuda gerenciadores de senha a saber de qual conta é. */}
            <input
              type="email"
              autoComplete="username"
              value={email}
              readOnly
              hidden
            />

            {hasPassword && (
              <div>
                <Label
                  htmlFor="current-password"
                  className="text-xs font-medium text-muted-foreground mb-1.5"
                >
                  Senha atual
                </Label>
                <Input
                  id="current-password"
                  type="password"
                  autoComplete="current-password"
                  value={current}
                  onChange={(e) => setCurrent(e.target.value)}
                  required
                  className={inputClass}
                />
              </div>
            )}

            <div>
              <Label
                htmlFor="new-password"
                className="text-xs font-medium text-muted-foreground mb-1.5"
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
                className="text-xs font-medium text-muted-foreground mb-1.5"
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

            <div className="flex gap-2">
              <Button
                type="button"
                variant="outline"
                className="flex-1"
                onClick={close}
                disabled={saving}
              >
                Cancelar
              </Button>
              <Button type="submit" className="flex-1" disabled={saving}>
                {saving ? "Salvando..." : "Salvar senha"}
              </Button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
