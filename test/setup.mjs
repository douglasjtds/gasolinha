/**
 * Resolução de módulos para `node --test`.
 *
 * O Node não lê `paths` do tsconfig, e a resolução do projeto é estilo bundler
 * (specifier sem extensão). Este hook faz as duas coisas que faltam para
 * importar os módulos de `lib/` fora do Next: mapeia `@/` para a raiz do repo e
 * sonda a extensão do arquivo.
 *
 * A outra metade do setup é a flag `--conditions=react-server` no script de
 * teste: sem ela, `server-only` (importado por lib/abacate.ts e lib/billing.ts)
 * resolve para um módulo que só faz `throw`.
 *
 * Fica em .mjs de propósito: usa module.registerHooks, que o @types/node
 * instalado (20.x) ainda não tipa, e o tsconfig typecheca todo arquivo .ts.
 */
import { registerHooks } from "node:module";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

const ROOT = new URL("../", import.meta.url);
const EXTENSIONS = ["", ".ts", ".tsx", "/index.ts"];

registerHooks({
  resolve(specifier, context, next) {
    if (!specifier.startsWith("@/")) return next(specifier, context);

    const base = new URL(specifier.slice(2), ROOT);
    for (const ext of EXTENSIONS) {
      const candidate = new URL(base.href + ext);
      if (existsSync(fileURLToPath(candidate))) {
        return next(candidate.href, context);
      }
    }
    // Deixa o Node falhar com a mensagem dele, que aponta o arquivo real.
    return next(base.href, context);
  },
});
