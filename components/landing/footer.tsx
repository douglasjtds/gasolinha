import Image from "next/image";

const links = {
  Produto: [
    { label: "Features", href: "#features" },
    { label: "Preços", href: "#precos" },
    { label: "FAQ", href: "#faq" },
  ],
  Legal: [
    { label: "Termos de Uso", href: "/termos" },
    { label: "Privacidade", href: "/privacidade" },
  ],
  Contato: [
    { label: "ENTRE EM CONTATO CONOSCO", href: "https://wa.me/5531991848090?text=Ol%C3%A1%2C%20gostaria%20de%20saber%20mais%20sobre%20o%20Gasolinha!%20Podemos%20conversar%3F!" },
  ],
};

export function Footer() {
  return (
    <footer className="border-t border-foreground/10 bg-foreground text-background">
      <div className="mx-auto max-w-7xl px-4 py-10 md:px-8 md:py-12">
        <div className="flex flex-col gap-8 md:flex-row md:justify-between">
          {/* Logo */}
          <div className="flex items-center gap-2 font-bold text-background">
            <Image src="/icons/icon-96x96.png" alt="Gasolinha" width={20} height={20} className="size-5" />
            <span>Gasolinha</span>
          </div>

          {/* Link columns */}
          <div className="grid grid-cols-2 gap-8 sm:grid-cols-3">
            {Object.entries(links).map(([title, items]) => (
              <div key={title}>
                <h4 className="text-sm font-semibold text-background">{title}</h4>
                <ul className="mt-3 flex flex-col gap-2">
                  {items.map((link) => (
                    <li key={link.label}>
                      <a
                        href={link.href}
                        className="text-sm text-background/60 transition-colors hover:text-background"
                      >
                        {link.label}
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>

        <div className="mt-8 border-t border-background/10 pt-6 text-center text-xs text-background/40">
          &copy; {new Date().getFullYear()} Gasolinha. Todos os direitos
          reservados.
        </div>
      </div>
    </footer>
  );
}
