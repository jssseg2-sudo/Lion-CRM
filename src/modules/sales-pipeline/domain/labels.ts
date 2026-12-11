import type { ActivityType, DirectoryMember, StageType } from "../types.ts";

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

/** Tom visual da etapa: usa só papéis semânticos do design system. */
export const STAGE_TONE: Record<StageType, { dot: string; badge: "neutral" | "success" | "danger" }> = {
  open: { dot: "bg-primary dark:bg-accent", badge: "neutral" },
  won: { dot: "bg-success", badge: "success" },
  lost: { dot: "bg-danger", badge: "danger" },
};

export function memberName(m: Pick<DirectoryMember, "full_name" | "email"> | undefined | null) {
  if (!m) return "Sem responsável";
  return m.full_name?.trim() || m.email || "Membro";
}

const FIELD_LABEL: Record<string, string> = {
  title: "título",
  project_type: "tipo de projeto",
  estimated_value: "valor estimado",
  lead_source_id: "origem",
  owner_id: "responsável",
  expected_close_date: "previsão de fechamento",
  lost_reason: "motivo da perda",
  archived_at: "arquivamento",
  completed_at: "conclusão",
  due_at: "data",
  body: "texto",
};

/** Lista legível dos campos alterados num registro do histórico. */
export function changedFieldsLabel(changes: Record<string, unknown>) {
  const names = Object.keys(changes)
    .filter((k) => k in FIELD_LABEL)
    .map((k) => FIELD_LABEL[k]);
  return names.join(", ");
}
