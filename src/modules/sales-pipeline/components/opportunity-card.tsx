import { useDraggable } from "@dnd-kit/core";
import { AlertTriangle, CalendarClock, Hourglass, Layers, MapPin, MoreHorizontal, Phone, ArrowRightLeft } from "lucide-react";
import type { KeyboardEvent } from "react";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Menu, MenuContent, MenuItem, MenuLabel, MenuTrigger } from "@/components/ui/menu";
import { INVALID_DATE, formatDateTime, toDate } from "@/lib/datetime";
import { cn } from "@/lib/utils";
import { daysSince, formatBRL, formatPhone, isOverdue, isStalled, telHref, type PipelineRules } from "../domain/pipeline";
import { otherFunnelsLabel, responsibleOf } from "../domain/card";
import { memberName } from "../domain/labels";
import type { DirectoryMember, LeadSource, Opportunity, Pipeline, PipelineStage } from "../types";

export type CardContext = {
  stagesById: Map<string, PipelineStage>;
  stages: PipelineStage[];
  membersById: Map<string, DirectoryMember>;
  sourcesById: Map<string, LeadSource>;
  pipelines: Pipeline[];
  now: Date;
  rules: PipelineRules;
  onOpen: (o: Opportunity) => void;
  onMoveRequest: (o: Opportunity, toStageId: string) => void;
  /** Sem permissão não há "Mover para" nem arraste (o banco recusaria). */
  canMove: (o: Opportunity) => boolean;
};

const shortDate = (iso: string) => formatDateTime(iso, { dateStyle: "short", timeStyle: undefined });

function relativeDays(iso: string, now: Date) {
  if (!toDate(iso)) return INVALID_DATE;
  const d = daysSince(iso, now);
  if (d <= 0) return "hoje";
  if (d === 1) return "há 1 dia";
  return `há ${d} dias`;
}

export function OpportunityCardView({ opp, ctx, dragging = false, overlay = false }: {
  opp: Opportunity; ctx: CardContext; dragging?: boolean; overlay?: boolean;
}) {
  const stage = ctx.stagesById.get(opp.stage_id);
  // Quem cuida do card neste funil (no de origem, o vendedor).
  const responsible = ctx.membersById.get(responsibleOf(opp) ?? "");
  const also = otherFunnelsLabel(opp.other_pipeline_ids, ctx.pipelines);
  const source = opp.lead_source_id ? ctx.sourcesById.get(opp.lead_source_id) : undefined;
  const overdue = isOverdue(opp, ctx.stagesById, ctx.now);
  const stalled = isStalled(opp, ctx.stagesById, ctx.now, ctx.rules);
  const phone = opp.client.whatsapp || opp.client.phone;
  const place = [opp.client.city, opp.client.state].filter(Boolean).join(" / ");

  return (
    <article
      aria-label={`Oportunidade ${opp.title}, cliente ${opp.client.name}`}
      className={cn(
        "group/card relative flex flex-col gap-2.5 rounded-xl border border-border/70 bg-surface p-3.5 text-left shadow-card transition-[box-shadow,border-color,transform,opacity]",
        "hover:border-primary/30 hover:shadow-elevated dark:hover:border-accent/30",
        overdue && "border-l-4 border-l-danger",
        !overdue && stalled && "border-l-4 border-l-warning",
        dragging && "opacity-40",
        overlay && "rotate-[1.5deg] shadow-elevated ring-2 ring-primary/30 dark:ring-accent/40",
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate font-heading text-[15px] leading-snug font-semibold">{opp.client.name}</p>
          <p className="truncate text-xs text-muted-foreground">{opp.project_type || opp.title}</p>
        </div>
        {!overlay ? <CardMenu opp={opp} ctx={ctx} /> : null}
      </div>

      <div className="flex flex-col gap-1 text-xs text-muted-foreground">
        {phone ? (
          <a href={telHref(phone)} onPointerDown={(e) => e.stopPropagation()} onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}
            className="inline-flex w-fit items-center gap-1.5 hover:text-foreground hover:underline">
            <Phone className="size-3.5" aria-hidden /> {formatPhone(phone)}
          </a>
        ) : null}
        {place ? <span className="inline-flex items-center gap-1.5"><MapPin className="size-3.5" aria-hidden /> {place}</span> : null}
      </div>

      <div className="flex items-center justify-between gap-2">
        <span className="font-heading text-base font-semibold tabular-nums">
          {opp.estimated_value !== null ? formatBRL(opp.estimated_value) : <span className="text-sm font-normal text-muted-foreground">Sem valor</span>}
        </span>
        {source ? <Badge>{source.name}</Badge> : null}
      </div>

      {stage?.stage_type === "lost" && opp.lost_reason ? (
        <p className="rounded-lg bg-danger/8 px-2.5 py-1.5 text-xs text-danger">Motivo: {opp.lost_reason}</p>
      ) : null}

      <div className="flex flex-wrap gap-1.5">
        {also ? <Badge className="max-w-full"><Layers className="size-3 shrink-0" aria-hidden /> <span className="truncate">{also}</span></Badge> : null}
        {overdue ? <Badge variant="danger"><AlertTriangle className="size-3" aria-hidden /> Atividade atrasada</Badge> : null}
        {stalled ? <Badge variant="warning"><Hourglass className="size-3" aria-hidden /> Parada {relativeDays(opp.last_movement_at, ctx.now).replace("há ", "")}</Badge> : null}
      </div>

      <div className="flex items-center justify-between gap-2 border-t border-border/70 pt-2.5 text-[11px] text-muted-foreground">
        <span className="flex min-w-0 items-center gap-1.5">
          <Avatar name={memberName(responsible)} src={responsible?.avatar_url} className="size-6 text-[10px]" />
          <span className="truncate">{memberName(responsible)}</span>
        </span>
        <span className="shrink-0" title={`Entrada em ${shortDate(opp.created_at)}`}>Mov. {relativeDays(opp.last_movement_at, ctx.now)}</span>
      </div>

      <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
        <span>Entrada {shortDate(opp.created_at)}</span>
        <span className={cn("inline-flex items-center gap-1", overdue && "font-medium text-danger")}>
          <CalendarClock className="size-3.5" aria-hidden />
          {opp.next_activity_at ? formatDateTime(opp.next_activity_at, { dateStyle: "short", timeStyle: "short" }) : "Sem próxima atividade"}
        </span>
      </div>
    </article>
  );
}

/** Alternativa acessível ao arrastar (teclado e celular): mover pelo menu. */
function CardMenu({ opp, ctx }: { opp: Opportunity; ctx: CardContext }) {
  return (
    <Menu>
      <MenuTrigger
        aria-label={`Ações de ${opp.client.name}`}
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => e.stopPropagation()}
        className="-mt-1 -mr-1 rounded-md p-1 text-muted-foreground outline-none transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
      >
        <MoreHorizontal className="size-4" />
      </MenuTrigger>
      {/* Eventos do menu (em portal) não podem subir até o card e abrir os detalhes. */}
      <MenuContent onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()}>
        <MenuItem onClick={() => ctx.onOpen(opp)}>Abrir detalhes</MenuItem>
        {ctx.canMove(opp) ? (
          <>
            <MenuLabel className="flex items-center gap-1.5"><ArrowRightLeft className="size-3.5" aria-hidden /> Mover para</MenuLabel>
            {ctx.stages.filter((s) => s.id !== opp.stage_id).map((s) => (
              <MenuItem key={s.id} onClick={() => ctx.onMoveRequest(opp, s.id)}>{s.name}</MenuItem>
            ))}
          </>
        ) : null}
      </MenuContent>
    </Menu>
  );
}

export function DraggableOpportunityCard({ opp, ctx }: { opp: Opportunity; ctx: CardContext }) {
  const movable = ctx.canMove(opp);
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: opp.id, data: { stageId: opp.stage_id }, disabled: !movable });
  const openOnEnter = (e: KeyboardEvent) => {
    if (e.key === "Enter") ctx.onOpen(opp);
  };
  return (
    <li
      ref={setNodeRef}
      {...attributes}
      {...listeners}
      onKeyDown={(e) => { listeners?.onKeyDown?.(e); openOnEnter(e); }}
      onClick={() => ctx.onOpen(opp)}
      // Card travado continua abrindo: não é anunciado como desativado nem como arrastável.
      aria-disabled={undefined}
      aria-roledescription={movable ? "card arrastável" : undefined}
      aria-describedby={movable ? "kanban-instrucoes" : undefined}
      data-testid="opportunity-card"
      data-opportunity-id={opp.id}
      className={cn("touch-manipulation rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-ring",
        movable ? "cursor-grab active:cursor-grabbing" : "cursor-pointer")}
    >
      <OpportunityCardView opp={opp} ctx={ctx} dragging={isDragging} />
    </li>
  );
}
