import {
  DndContext, DragOverlay, KeyboardSensor, PointerSensor, TouchSensor, closestCorners, pointerWithin, useDroppable, useSensor, useSensors,
  type CollisionDetection, type DragEndEvent, type DragStartEvent, type KeyboardCoordinateGetter,
} from "@dnd-kit/core";
import { useState } from "react";
import { cn } from "@/lib/utils";
import { formatBRLCompact } from "../domain/pipeline";
import { STAGE_TONE } from "../domain/labels";
import type { Opportunity, PipelineStage } from "../types";
import { DraggableOpportunityCard, OpportunityCardView, type CardContext } from "./opportunity-card";

/**
 * Teclado: Espaço pega o card, setas ←/→ trocam de coluna, Espaço solta,
 * Esc cancela. (Enter fica livre para abrir os detalhes.)
 */
const columnKeyboardCoordinates: KeyboardCoordinateGetter = (event, { currentCoordinates }) => {
  const step = 300;
  switch (event.code) {
    case "ArrowRight": return { ...currentCoordinates, x: currentCoordinates.x + step };
    case "ArrowLeft": return { ...currentCoordinates, x: currentCoordinates.x - step };
    case "ArrowDown": return { ...currentCoordinates, y: currentCoordinates.y + 80 };
    case "ArrowUp": return { ...currentCoordinates, y: currentCoordinates.y - 80 };
    default: return undefined;
  }
};

/** Mouse/toque: a coluna sob o ponteiro. Teclado (sem ponteiro): a coluna mais próxima. */
const collision: CollisionDetection = (args) => {
  if (args.pointerCoordinates) return pointerWithin(args);
  return closestCorners(args);
};

export function KanbanBoard({ stages, groups, ctx, onDrop }: {
  stages: PipelineStage[];
  groups: Map<string, Opportunity[]>;
  ctx: CardContext;
  onDrop: (o: Opportunity, toStageId: string) => void;
}) {
  const [activeId, setActiveId] = useState<string | null>(null);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 220, tolerance: 8 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: columnKeyboardCoordinates,
      keyboardCodes: { start: ["Space"], cancel: ["Escape"], end: ["Space"] },
    }),
  );

  const all = [...groups.values()].flat();
  const active = activeId ? all.find((o) => o.id === activeId) ?? null : null;

  const handleStart = (e: DragStartEvent) => setActiveId(String(e.active.id));
  const handleEnd = (e: DragEndEvent) => {
    setActiveId(null);
    const opp = all.find((o) => o.id === e.active.id);
    const toStageId = e.over ? String(e.over.id) : null;
    if (opp && toStageId && toStageId !== opp.stage_id) onDrop(opp, toStageId);
  };

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={collision}
      onDragStart={handleStart}
      onDragEnd={handleEnd}
      onDragCancel={() => setActiveId(null)}
      accessibility={{
        screenReaderInstructions: { draggable: "Pressione Espaço para pegar o card. Use as setas para trocar de etapa e Espaço para soltar. Esc cancela." },
        announcements: {
          onDragStart: ({ active: a }) => `Card ${nameOf(all, a.id)} selecionado.`,
          onDragOver: ({ over }) => (over ? `Sobre a etapa ${stageName(stages, over.id)}.` : "Fora das etapas."),
          onDragEnd: ({ over }) => (over ? `Card solto em ${stageName(stages, over.id)}.` : "Movimento cancelado."),
          onDragCancel: () => "Movimento cancelado.",
        },
      }}
    >
      <p id="kanban-instrucoes" className="sr-only">
        Enter abre os detalhes. Espaço pega o card; setas trocam de etapa; Espaço solta; Esc cancela.
      </p>
      <div
        role="list"
        aria-label="Etapas do funil"
        className="-mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-4 sm:-mx-6 sm:px-6 lg:snap-none"
      >
        {stages.map((stage) => (
          <KanbanColumn key={stage.id} stage={stage} items={groups.get(stage.id) ?? []} ctx={ctx} />
        ))}
      </div>
      <DragOverlay dropAnimation={{ duration: 180, easing: "cubic-bezier(0.2, 0.7, 0.2, 1)" }}>
        {active ? <div className="w-[17.5rem]"><OpportunityCardView opp={active} ctx={ctx} overlay /></div> : null}
      </DragOverlay>
    </DndContext>
  );
}

const nameOf = (list: Opportunity[], id: unknown) => list.find((o) => o.id === id)?.client.name ?? "";
const stageName = (stages: PipelineStage[], id: unknown) => stages.find((s) => s.id === id)?.name ?? "";

function KanbanColumn({ stage, items, ctx }: { stage: PipelineStage; items: Opportunity[]; ctx: CardContext }) {
  const { setNodeRef, isOver } = useDroppable({ id: stage.id });
  const total = items.reduce((sum, o) => sum + (o.estimated_value ?? 0), 0);
  const tone = STAGE_TONE[stage.stage_type];

  return (
    <section
      role="listitem"
      aria-label={`${stage.name}: ${items.length} oportunidades`}
      data-testid="kanban-column"
      data-stage-id={stage.id}
      className={cn(
        "flex w-[85vw] max-w-[19rem] shrink-0 snap-start flex-col rounded-2xl border border-border/70 bg-muted/50 sm:w-[18.5rem]",
        isOver && "border-primary/40 bg-highlight/60 dark:border-accent/40",
      )}
    >
      <header className="flex items-center justify-between gap-2 px-3.5 pt-3.5 pb-2.5">
        <div className="flex min-w-0 items-center gap-2">
          <span aria-hidden className={cn("size-2 shrink-0 rounded-full", tone.dot)} />
          <h3 className="truncate text-sm font-semibold">{stage.name}</h3>
          <span className="rounded-full bg-surface px-2 py-0.5 font-mono text-[11px] text-muted-foreground shadow-card">{items.length}</span>
        </div>
        {total > 0 ? <span className="shrink-0 text-xs font-medium text-muted-foreground tabular-nums">{formatBRLCompact(total)}</span> : null}
      </header>
      <ul ref={setNodeRef} className="flex min-h-32 flex-1 flex-col gap-2.5 overflow-y-auto px-2.5 pb-3 lg:max-h-[calc(100dvh-22rem)]">
        {items.map((o) => <DraggableOpportunityCard key={o.id} opp={o} ctx={ctx} />)}
        {items.length === 0 ? (
          <li className="flex flex-1 items-center justify-center rounded-xl border border-dashed border-border px-3 py-8 text-center text-xs text-muted-foreground">
            Nenhuma oportunidade nesta etapa
          </li>
        ) : null}
      </ul>
    </section>
  );
}
