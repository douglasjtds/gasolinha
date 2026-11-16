import {
  Accordion,
  AccordionItem,
  AccordionTrigger,
  AccordionContent,
} from "@/components/ui/accordion";

const faqs = [
  {
    question: "O app é realmente gratuito?",
    answer:
      "Sim! O plano grátis inclui 1 veículo e 5 registros de abastecimento, sem precisar de cartão de crédito. Você só paga se quiser mais recursos.",
  },
  {
    question: "Funciona com qualquer veículo?",
    answer:
      "Sim. Carro, moto, caminhonete — qualquer veículo movido a combustível. Você define o tipo de combustível ao cadastrar.",
  },
  {
    question: "O que eu consigo registrar além de abastecimentos?",
    answer:
      "Você também registra manutenções: troca de óleo, troca de pneus e revisão geral. Para cada uma, informa data, km, custo e onde foi feita — e ainda pode anotar a próxima troca para o Gasolinha te lembrar. Registro de manutenções está disponível nos planos Básico e Pro.",
  },
  {
    question: "Se eu vender meu carro, o histórico se perde?",
    answer:
      "Não. Se o comprador também usa o Gasolinha, você transfere o veículo com o histórico — e escolhe o que vai junto: valores, observações e notas fiscais são opcionais. Você continua com a sua cópia, marcada como vendido.",
  },
  {
    question: "Preciso baixar na App Store ou Google Play?",
    answer:
      "Não. O Gasolinha é um PWA (Progressive Web App) — funciona direto do navegador. Mas você pode instalar no celular como se fosse um app nativo, sem ocupar espaço.",
  },
  {
    question: "Funciona sem internet?",
    answer:
      "Para registrar abastecimentos, sim. Se você já abriu o Gasolinha com a sua conta naquele celular, pode registrar o abastecimento sem sinal: ele fica salvo no aparelho, aparece como Pendente no histórico e é enviado sozinho quando a internet voltar. Manutenções e as demais telas precisam de conexão.",
  },
  {
    question: "Meus dados ficam salvos se eu trocar de celular?",
    answer:
      "Sim. Seus dados ficam na nuvem, vinculados à sua conta. É só fazer login no novo aparelho e tudo estará lá.",
  },
  {
    question: "Como funciona o cálculo de km/L?",
    answer:
      "A partir do segundo abastecimento, o app calcula automaticamente dividindo a distância percorrida pelos litros abastecidos. Quanto mais registros, mais preciso fica.",
  },
  {
    question: "Posso usar para mais de um veículo?",
    answer:
      "No plano grátis você pode cadastrar 1 veículo. Nos planos pagos, é possível ter até 4 veículos, cada um com seu histórico separado.",
  },
  {
    question: "O que acontece quando atinjo o limite do plano grátis?",
    answer:
      "Você pode continuar consultando seus dados, mas não consegue adicionar novos registros até fazer upgrade. Sem perder nada.",
  },
  {
    question: "Meus dados estão seguros?",
    answer:
      "Sim. Usamos Supabase com Row Level Security — seus dados são isolados e só você tem acesso. A conexão é criptografada.",
  },
];

export function FAQ() {
  return (
    <section id="faq" className="py-12 md:py-20">
      <div className="mx-auto max-w-3xl px-4 md:px-8">
        <p className="text-center text-sm font-medium uppercase tracking-wider text-primary">FAQ</p>
        <h2 className="mt-2 text-center text-2xl font-semibold tracking-tight md:text-3xl">
          Perguntas frequentes
        </h2>
        <p className="mx-auto mt-3 max-w-xl text-center text-muted-foreground">
          Tem outra dúvida?{" "}
          <a
            href="https://wa.me/5531991848090?text=Ol%C3%A1%2C%20gostaria%20de%20saber%20mais%20sobre%20o%20Gasolinha!%20Podemos%20conversar%3F!"
            className="font-medium text-foreground underline underline-offset-4"
          >
            Entre em contato
          </a>
        </p>

        <Accordion className="mt-10">
          {faqs.map((faq, i) => (
            <AccordionItem key={i} value={`faq-${i}`}>
              <AccordionTrigger className="group-aria-expanded/accordion-trigger:text-primary">
                {faq.question}
              </AccordionTrigger>
              <AccordionContent>
                <p className="text-muted-foreground">{faq.answer}</p>
              </AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      </div>
    </section>
  );
}
