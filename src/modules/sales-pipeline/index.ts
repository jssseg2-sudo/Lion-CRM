/**
 * API pública do módulo Funil de vendas. Outros módulos (ex.: Clientes) só
 * usam o que está aqui; o resto do módulo é interno.
 */
export { NewOpportunityLauncher } from "./components/new-opportunity-launcher";
export type { ClientMatch as PipelineClientRef } from "./types";

/** Link para abrir uma oportunidade no funil (o painel abre direto). */
export function opportunityHref(opportunityId: string) {
  return `/funil?oportunidade=${encodeURIComponent(opportunityId)}`;
}
