import * as Sentry from "@sentry/nextjs";

Sentry.init({
  dsn: process.env.NEXT_PUBLIC_SENTRY_DSN,

  // Tracing de performance. Conservador em produção pra não estourar o free tier de spans.
  tracesSampleRate: process.env.NODE_ENV === "production" ? 0.2 : 1.0,

  // Não enviar PII por padrão (LGPD). Só mude para true se realmente precisar de IP/headers.
  sendDefaultPii: false,
});

// Rastreia transições de rota do App Router (Next 16).
export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;
