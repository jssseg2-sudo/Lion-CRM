/** Tipos de atividade (coluna crm.activities.activity_type), usados pelo Funil e pelo Calendário. */
export type ActivityType =
  | "call" | "whatsapp" | "meeting" | "technical_visit" | "proposal_delivery" | "negotiation" | "follow_up" | "other";

export const ACTIVITY_TYPE_LABEL: Record<ActivityType, string> = {
  call: "Ligação",
  whatsapp: "WhatsApp",
  meeting: "Reunião",
  technical_visit: "Visita técnica",
  proposal_delivery: "Entrega de proposta",
  negotiation: "Negociação",
  follow_up: "Retorno",
  other: "Outro",
};

export const ACTIVITY_TYPES = Object.keys(ACTIVITY_TYPE_LABEL) as ActivityType[];
