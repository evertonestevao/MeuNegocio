/**
 * Identidade do produto — ÚNICO lugar a editar ao clonar o starter.
 * A cor primária fica nos tokens CSS em src/app/globals.css (--primary).
 */
export const brand = {
  /** Nome exibido na LP, título das páginas e sidebar. */
  name: "NegocioApp",
  /** Descrição curta usada em metadata e na LP (ótima para SEO: tem as palavras que o cliente busca). */
  tagline: "Visitas, orçamentos e caixa da sua empresa de serviços",
  /** Frase curta de impacto exibida na tela de abertura do app (splash). */
  splashTagline: "Seu negócio, sem complicação",
  /** WhatsApp comercial, só dígitos e com DDI: destino de "Quero contratar". */
  salesWhatsapp: "5514997122258",
  /**
   * Endereço público definitivo, com www: o domínio sem www redireciona para ele. É o endereço
   * canônico para buscadores (sitemap, robots, canonical). Links de email usam APP_URL do servidor.
   */
  url: "https://www.negocioapp.com.br",
  /**
   * Dados legais exibidos no rodapé e nas páginas de política (Decreto 7.962/2013).
   * MEI: usamos só a cidade/UF para não expor o endereço residencial. Se um dia
   * houver endereço comercial (escritório virtual), trocar `address` por ele.
   */
  legal: {
    companyName: "70.103.001 Suelen Priscila Camargo Silva",
    cnpj: "70.103.001/0001-47",
    address: "Guaiçara/SP",
    supportEmail: "suporte@negocioapp.com.br",
    /** Encarregado de dados (DPO) — canal para direitos do titular (LGPD, art. 41). */
    dpoEmail: "privacidade@negocioapp.com.br",
  },
} as const;

/** Link do WhatsApp comercial, com a mensagem já escrita. */
export function salesWhatsappHref(message: string): string {
  return `https://wa.me/${brand.salesWhatsapp}?text=${encodeURIComponent(message)}`;
}
