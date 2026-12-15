/**
 * Regras de tela dos vários funis (sem banco, sem React): testáveis com `node --test`.
 * As regras que valem de verdade estão no banco (migration 019).
 */
import type { Pipeline } from "../types.ts";

/** Funil a mostrar: o pedido agora (mesmo desativado), o último escolhido (se ativo) ou "Vendas". */
export function pickPipeline(pipelines: Pipeline[], forcedId: string | null, rememberedId: string | null | undefined) {
  return pipelines.find((p) => p.id === forcedId)
    ?? pipelines.find((p) => p.id === rememberedId && p.is_active)
    ?? pipelines.find((p) => p.is_sales)
    ?? pipelines.find((p) => p.is_active);
}

/** Troca o item de lugar (setas e arrastar). Fora dos limites, devolve a lista como está. */
export function moveItem<T>(list: T[], from: number, to: number): T[] {
  if (from === to || from < 0 || to < 0 || from >= list.length || to >= list.length) return list;
  const next = [...list];
  next.splice(to, 0, ...next.splice(from, 1));
  return next;
}

/** Limite do banco para as colunas marcadas como "proposta pendente". */
export const MAX_PROPOSAL_KEYS = 20;

/**
 * Lista a gravar em "propostas pendentes": o que está marcado na tela mais as chaves já
 * salvas que a tela não mostra (colunas ou funis desativados), para não apagá-las.
 */
export function mergeProposalKeys(checked: readonly string[], saved: readonly string[], shown: readonly string[]) {
  return [...checked, ...saved.filter((k) => !shown.includes(k) && !checked.includes(k))];
}

/** Cores oferecidas para as colunas (todas visíveis no tema claro e no escuro). */
export const STAGE_COLORS = [
  { value: "#2563EB", label: "Azul" },
  { value: "#0D9488", label: "Turquesa" },
  { value: "#16A34A", label: "Verde" },
  { value: "#F2B01E", label: "Dourado" },
  { value: "#EA580C", label: "Laranja" },
  { value: "#DC2626", label: "Vermelho" },
  { value: "#7C3AED", label: "Roxo" },
  { value: "#64748B", label: "Cinza" },
] as const;

export type FunnelSubject = "funnel" | "column" | "role" | "rule";

/** Frase para cada recusa conhecida do banco (PipelineError.hint). Sem hint conhecido, a própria mensagem. */
export function funnelErrorMessage(error: unknown, subject: FunnelSubject = "column"): string {
  const { hint, message = "" } = (error ?? {}) as { hint?: string; message?: string };
  switch (hint) {
    case "has_cards":
      return subject === "column"
        ? "Esta coluna tem cards. Mova os cards para outra coluna e depois desative a coluna."
        : "Este funil tem cards, então não pode ser apagado. Desative o funil: os cards ficam guardados.";
    case "sales_pipeline":
      return "O funil Vendas é fixo: não pode ser apagado nem desativado, porque os Relatórios dependem dele.";
    case "pipeline_columns":
      return "Cada funil precisa de pelo menos uma coluna aberta, uma de ganho e uma de perdido. Crie ou reative outra antes.";
    case "cross_pipeline":
      return "O card só anda entre as colunas do mesmo funil. Para outro funil, use “Enviar para outro funil”.";
    case "pipeline_inactive":
      return "Este funil está desativado. Escolha outro funil ou peça ao administrador para reativá-lo.";
    case "duplicate_name":
      if (subject === "role") return "Já existe um papel com esse nome. Use outro nome.";
      if (subject === "rule") return "Essa regra já existe.";
      return subject === "column"
        ? "Já existe uma coluna com esse nome neste funil. Use outro nome."
        : "Já existe um funil com esse nome. Use outro nome.";
    case "transfer_not_allowed":
      return "Só supervisor, gerente ou administrador podem trocar o responsável.";
    case "not_responsible":
      return "Só quem é responsável pelo card neste funil (ou a gestão) pode fazer isso.";
    case "stage_conflict":
      return "Outra pessoa moveu este card antes. O quadro foi atualizado: confira e tente de novo.";
    case "not_in_pipeline":
      return "Este card não está mais nesse funil. Atualize a tela.";
    case "sequence_loop":
      return "Essa regra fecharia um círculo entre os funis (um abriria o outro sem fim). Escolha outro destino.";
    case "home_passage":
      return "O funil de origem não pode ser retirado. Para tirar o card de lá, arquive o card.";
    case "merged_card":
      return "Esta cópia antiga já foi unida ao card principal. Abra o card principal.";
    case "role_inactive":
      return "Este papel está desativado. Peça ao administrador para reativar.";
    case "role_in_use":
      return "Este papel é o papel do setor de um funil. Troque o papel do setor desse funil antes de desativar.";
    case "owner_role":
      return "O papel do vendedor é fixo: não dá para mudar.";
    default:
      return message;
  }
}
