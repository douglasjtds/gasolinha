import type { User } from "@supabase/supabase-js";

/**
 * Regras e mensagens da troca de senha, usadas em "Minha conta" e em
 * /redefinir-senha. Ficam aqui, fora dos componentes, para serem testáveis.
 */

// Mesmo mínimo do cadastro (minLength no signup-form) e do padrão do Supabase.
export const MIN_PASSWORD_LENGTH = 6;

/**
 * A conta já tem senha? Contas criadas por e-mail têm o provider "email";
 * quem só entrou com Google não, e para essa pessoa a tela oferece "definir
 * senha" sem pedir a atual.
 *
 * Limite conhecido: definir a senha numa conta Google não adiciona "email" em
 * providers. Na troca seguinte essa pessoa também não precisa informar a
 * senha atual — aceitável, porque ela está logada pelo Google de qualquer
 * jeito, e é o comportamento padrão do Supabase.
 */
export function hasPasswordLogin(user: Pick<User, "app_metadata">): boolean {
  const providers = user.app_metadata?.providers;
  if (Array.isArray(providers)) return providers.includes("email");
  return user.app_metadata?.provider === "email";
}

/** Erro em PT-BR para o formulário, ou null se dá para enviar. */
export function validateNewPassword(password: string, confirmation: string): string | null {
  if (password.length < MIN_PASSWORD_LENGTH) {
    return `A senha deve ter no mínimo ${MIN_PASSWORD_LENGTH} caracteres.`;
  }
  if (password !== confirmation) return "As senhas não conferem.";
  return null;
}

/** Erro do auth.updateUser traduzido. Usa `code` quando existe, senão a mensagem. */
export function translatePasswordError(error: { code?: string; message: string }): string {
  const msg = error.message.toLowerCase();
  if (error.code === "same_password" || msg.includes("different from the old")) {
    return "A nova senha precisa ser diferente da atual.";
  }
  if (error.code === "weak_password" || (msg.includes("password") && msg.includes("least"))) {
    return `Senha fraca. Use no mínimo ${MIN_PASSWORD_LENGTH} caracteres.`;
  }
  if (
    error.code === "over_request_rate_limit" ||
    msg.includes("rate limit") ||
    msg.includes("too many requests")
  ) {
    return "Muitas tentativas. Aguarde um momento e tente novamente.";
  }
  if (
    error.code === "session_not_found" ||
    error.code === "reauthentication_needed" ||
    msg.includes("session")
  ) {
    return "Sua sessão expirou. Entre de novo e tente outra vez.";
  }
  return "Não foi possível alterar a senha. Tente novamente.";
}
