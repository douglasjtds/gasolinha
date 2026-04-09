import { Mail, MessageCircle, Building2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ENTERPRISE_MAILTO, ENTERPRISE_WHATSAPP_URL } from "@/lib/plans";

export function EnterpriseBanner() {
  return (
    <div className="mt-10 rounded-2xl border-2 border-primary/30 bg-linear-to-br from-primary/5 to-secondary/5 p-6 md:p-8">
      <div className="flex flex-col gap-5 md:flex-row md:items-center md:justify-between md:gap-8">
        <div className="flex items-start gap-4">
          <div className="rounded-xl bg-primary/10 p-3 shrink-0">
            <Building2 className="size-6 text-primary" />
          </div>
          <div>
            <h3 className="text-lg font-semibold text-foreground">
              Tem uma frota?
            </h3>
            <p className="mt-1 text-sm text-muted-foreground">
              Plano Enterprise sob medida para empresas com múltiplos veículos.
              Valor a combinar.
            </p>
          </div>
        </div>
        <div className="flex flex-col gap-2 sm:flex-row md:shrink-0">
          <Button
            variant="default"
            className="whitespace-nowrap"
            render={<a href={ENTERPRISE_MAILTO} />}
          >
            <Mail className="size-4 mr-2" />
            Enviar email
          </Button>
          <Button
            variant="outline"
            className="whitespace-nowrap"
            render={
              <a
                href={ENTERPRISE_WHATSAPP_URL}
                target="_blank"
                rel="noopener noreferrer"
              />
            }
          >
            <MessageCircle className="size-4 mr-2" />
            WhatsApp
          </Button>
        </div>
      </div>
    </div>
  );
}
