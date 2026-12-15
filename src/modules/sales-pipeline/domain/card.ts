/**
 * Card único em vários funis: regras de tela (sem banco, sem React).
 * As que valem de verdade estão no banco (migration 021); estas só decidem o que mostrar.
 */
import type { CardRoleType, Opportunity, Pipeline, TimelineItem, TimelineType } from "../types.ts";

/** Quem cuida do card no funil do quadro (no funil de origem é o próprio vendedor). */
export function responsibleOf(o: Pick<Opportunity, "owner_id" | "responsible_id">) {
  return o.responsible_id === undefined ? o.owner_id : o.responsible_id;
}

/** A mesma regra do banco: quem cuida do card neste funil, ou a gestão (vê tudo). Ser dono não basta. */
export function canMoveCard(o: Pick<Opportunity, "owner_id" | "responsible_id">, userId: string | undefined, seesAll: boolean) {
  return seesAll || (Boolean(userId) && responsibleOf(o) === userId);
}

/** Selo discreto do quadro: em que outros funis o card também está. */
export function otherFunnelsLabel(ids: readonly string[] | undefined, pipelines: readonly Pick<Pipeline, "id" | "name">[]) {
  const names = pipelines.filter((p) => ids?.includes(p.id)).map((p) => p.name);
  if (names.length === 0) return null;
  return names.length > 2 ? `Também em ${names.length} funis` : `Também em ${names.join(" e ")}`;
}

/** Quem vai cuidar do card ao chegar num funil: o papel do setor ou, sem papel, o vendedor. */
export function defaultResponsible(
  target: Pick<Pipeline, "sector_role_id">, ownerId: string | null,
  roles: readonly Pick<CardRoleType, "id" | "name" | "is_owner">[], holders: readonly { role_id: string; user_id: string }[],
): { userId: string | null; roleName: string | null } {
  const role = roles.find((r) => r.id === target.sector_role_id);
  if (!role || role.is_owner) return { userId: ownerId, roleName: null };
  return { userId: holders.find((h) => h.role_id === role.id)?.user_id ?? null, roleName: role.name };
}

export function filterTimeline(items: readonly TimelineItem[], type: TimelineType | "", pipelineId: string) {
  return items.filter((i) => (!type || i.type === type) && (!pipelineId || i.pipeline_id === pipelineId));
}
