/**
 * API pública do módulo Funil de vendas. Outros módulos (ex.: Clientes) só
 * usam o que está aqui; o resto do módulo é interno.
 */
export { NewOpportunityLauncher } from "./components/new-opportunity-launcher";
export type { ClientMatch as PipelineClientRef } from "./types";
/** Criação de atividade (usada também pelo Calendário). */
export { addActivity, type NewActivityInput } from "./services/pipeline-service";
/** Listas para os formulários de outros módulos (Calendário). */
export { fetchDirectory, fetchOpportunities, searchClients } from "./services/pipeline-service";
/** Etapas e origens para os filtros de outros módulos (Relatórios). */
export { fetchLeadSources, fetchStages } from "./services/pipeline-service";
/** Funis para os seletores de outros módulos. */
export { fetchPipelines } from "./services/pipelines-service";
export type { Pipeline } from "./types";

/** Link para abrir uma oportunidade no funil (o painel abre direto). */
export function opportunityHref(opportunityId: string) {
  return `/funil?oportunidade=${encodeURIComponent(opportunityId)}`;
}
