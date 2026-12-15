import type { DirectoryMember, StageType } from "../types.ts";

export { ACTIVITY_TYPE_LABEL, ACTIVITY_TYPES } from "../../../core/shared/activities.ts";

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
