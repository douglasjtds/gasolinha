# Templates de email transacional

Emails de autenticação do Supabase, em HTML standalone. Cada arquivo é colado
inteiro no painel do Supabase — não há build step.

## Mapeamento para o Supabase

Dashboard › **Authentication › Emails**:

| Arquivo | Template no painel | Variáveis |
|---|---|---|
| `confirm-signup.html` | Confirm signup | `{{ .ConfirmationURL }}` |
| `invite-user.html` | Invite user | `{{ .ConfirmationURL }}` |
| `magic-link.html` | Magic Link | `{{ .ConfirmationURL }}` |
| `change-email.html` | Change Email Address | `{{ .ConfirmationURL }}` |
| `reset-password.html` | Reset Password | `{{ .RedirectTo }}`, `{{ .TokenHash }}` (ver abaixo) |
| `reauthentication.html` | Reauthentication | `{{ .Token }}` |

> Os **assuntos** dos emails são configurados no painel, não nestes arquivos.

### Por que o Reset Password não usa `{{ .ConfirmationURL }}`

O `ConfirmationURL` segue o fluxo PKCE: o link volta com um `code` que só pode
ser trocado por sessão no **mesmo navegador** em que a redefinição foi pedida,
porque é lá que fica guardado o code verifier. Quem pede no computador e abre o
e-mail no celular cairia no login com "link expirou".

Por isso o template monta o link à mão, com o `token_hash`:

```
{{ .RedirectTo }}&amp;token_hash={{ .TokenHash }}&amp;type=recovery
```

O `/auth/callback` (`app/auth/callback/route.ts`) valida o token com
`verifyOtp`, que não depende do navegador, e redireciona para
`/redefinir-senha`. O `&amp;` é o `&` escapado dentro do HTML.

`{{ .RedirectTo }}` e não `{{ .SiteURL }}`: o projeto de dev atende tanto o
localhost quanto o dev publicado, e o Site URL é um só. O `RedirectTo` é o
endereço que o app passa no `resetPasswordForEmail`
(`components/auth/forgot-password-form.tsx`), ou seja,
`{origem}/auth/callback?next=/redefinir-senha`. O link volta para onde a
pessoa pediu, e por isso o restante da URL começa com `&`, não com `?`.

⚠️ Cada origem precisa estar em **Authentication › URL Configuration ›
Redirect URLs** (ex.: `http://localhost:3000/**` e o domínio publicado
`/**`). Fora da lista (um preview da Vercel, por exemplo), o Supabase troca o
`RedirectTo` pelo Site URL puro. Para o link não sair quebrado nesse caso, o
template compara os dois e, quando são iguais, monta o caminho do callback a
partir do `{{ .SiteURL }}`:

```
{{ if eq .RedirectTo .SiteURL }}{{ .SiteURL }}/auth/callback?next=/redefinir-senha{{ else }}{{ .RedirectTo }}{{ end }}&amp;token_hash=...
```

A pessoa cai no Site URL, não na origem em que pediu, mas consegue redefinir.

Os templates precisam ser colados nos **dois projetos** Supabase: o de dev
(`srhxjndjehppknaxhdsm`) e o `gasolinha-prod`.

## Logo

O header usa a logo oficial hospedada no domínio de produção:

```
https://www.gasolinha.com.br/emails/logo-gasolinha.png
```

O arquivo vive em `public/emails/logo-gasolinha.png` (520×149, ~21 KB), gerado a
partir de `public/icons/longIcon-trimmed.png`:

```bash
node -e "require('sharp')('public/icons/longIcon-trimmed.png')
  .resize({width:520}).flatten({background:'#FFFFFF'})
  .png({palette:true,quality:90,effort:10})
  .toFile('public/emails/logo-gasolinha.png')"
```

⚠️ **Faça o deploy do site antes de atualizar os templates no Supabase.** A URL
só existe depois que `public/emails/` vai para produção; sem isso os emails saem
apenas com o texto alternativo.

A imagem é achatada sobre branco e fica sobre uma "placa" branca no header —
assim a tagline escura continua legível mesmo quando o cliente renderiza o email
em dark mode, sem precisar de um asset invertido.

## Estrutura compartilhada

Os 6 arquivos usam o mesmo esqueleto; só muda o miolo (`<h1>`, parágrafo de
introdução, ação e nota do rodapé). Ao mexer no layout, **replique a mudança nos
6**.

- Tabelas + estilos inline (compatibilidade com Outlook/Gmail)
- Acentuação sempre em entidades HTML (`&ccedil;`, `&atilde;`, …)
- Preheader oculto no topo do `<body>` controla o texto de preview da caixa de entrada
- Barra de marca de 4px (`#DD1D21` / `#FBBC05`) no topo do card
- Botão CTA com fallback VML para o Outlook desktop
- Dark mode via `@media (prefers-color-scheme: dark)` sobre as classes `gs-*`
  (Gmail ignora e mantém o visual claro, que segue legível)
- Cores e tipografia seguem `instructions/DESIGN-GUIDELINES.md`

## Pré-visualizar

Abrir o `.html` direto no navegador já mostra o layout — a logo só carrega se o
domínio de produção estiver no ar. Para testar de verdade, cole o template no
projeto de **dev** e dispare a ação correspondente (um cadastro real, por
exemplo), conferindo o resultado no Gmail e no Apple Mail.
