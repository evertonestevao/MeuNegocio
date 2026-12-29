import type { RoleCode } from "./database";

/** Artigo da Central de Ajuda: uma tarefa, em passos curtos. */
export interface HelpArticle {
  slug: string;
  title: string;
  category: HelpCategory;
  /** Uma frase: o que a pessoa consegue fazer depois de ler. */
  summary: string;
  steps: string[];
  tips?: string[];
  /** Palavras que a pessoa pode digitar na busca, além do título. */
  keywords: string[];
  /** Telas em que o artigo é a ajuda daquela tela (prefixo da rota). */
  screens: string[];
  /** Quem vê o artigo; sem isso, todos. */
  roles?: RoleCode[];
  /** Mostra o vídeo do passo a passo (src/features/walkthrough) acima dos passos. */
  video?: "walkthrough";
}

export type HelpCategory = "comece" | "orcamentos" | "agenda" | "clientes" | "dinheiro" | "equipe" | "conta";
