import { DndContext, PointerSensor, useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { ArrowDown, ArrowUp, Eye, EyeOff, GripVertical, MoreHorizontal, Palette, Pencil, Plus, Trash2 } from "lucide-react";
import { Fragment, useState } from "react";
import { ErrorState, Skeleton } from "@/components/feedback/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@/components/ui/menu";
import { cn } from "@/lib/utils";
import { moveItem } from "../domain/funnels";
import { useArchivedStageIds, useFunnelMutation, useStagesAdmin } from "../hooks/use-funnels";
import { useOpportunities } from "../hooks/use-pipeline";
import { createStage, deleteStage, renameStage, reorderStages, setStageActive, setStageColor } from "../services/pipelines-service";
import type { Pipeline, PipelineStage, StageType } from "../types";
import { ColorDialog, ConfirmDialog, NameDialog, NewColumnDialog, STAGE_TYPE_LABEL } from "./funnel-dialogs";
import { StageDot } from "./stage-dot";

type Open =
  | { kind: "new" }
  | { kind: "rename" | "color" | "delete" | "blocked"; stage: PipelineStage }
  | null;

const cardsLabel = (n: number) => (n === 0 ? "sem cards" : n === 1 ? "1 card" : `${n} cards`);

/** Colunas do funil (só o administrador): criar, renomear, cor, ordem, desativar e apagar. */
export function FunnelColumns({ funnel }: { funnel: Pipeline }) {
  const stages = useStagesAdmin(funnel.id);
  const cards = useOpportunities(funnel.is_sales ? undefined : funnel.id);
  const archived = useArchivedStageIds(funnel.id);
  const [open, setOpen] = useState<Open>(null);
  const close = () => setOpen(null);

  const create = useFunnelMutation(
    (i: { name: string; type: StageType; color: string | null }) => createStage(funnel.id, i.name, i.type, i.color), "Coluna criada");
  const rename = useFunnelMutation((i: { id: string; name: string }) => renameStage(i.id, i.name), "Coluna renomeada");
  const recolor = useFunnelMutation((i: { id: string; color: string | null }) => setStageColor(i.id, i.color), "Cor salva");
  const reorder = useFunnelMutation((ids: string[]) => reorderStages(funnel.id, ids), "Ordem salva");
  const activate = useFunnelMutation((i: { id: string; active: boolean }) => setStageActive(i.id, i.active),
    (i) => (i.active ? "Coluna reativada" : "Coluna desativada"));
  const remove = useFunnelMutation((id: string) => deleteStage(id), "Coluna apagada");

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));

  // Enquanto a nova ordem é gravada, a lista já aparece nela.
  const stored = stages.data ?? [];
  const list = reorder.isPending && reorder.variables
    ? reorder.variables.flatMap((id) => stored.filter((s) => s.id === id))
    : stored;
  const count = (stageId: string) => (cards.data ?? []).filter((o) => o.stage_id === stageId).length;

  const move = (from: number, to: number) => {
    const next = moveItem(list, from, to);
    if (next !== list && !reorder.isPending) reorder.mutate(next.map((s) => s.id));
  };
  const dragEnd = (e: DragEndEvent) => {
    if (e.over) move(list.findIndex((s) => s.id === e.active.id), list.findIndex((s) => s.id === e.over!.id));
  };
  // Só card arquivado: desativar pode, apagar o banco recusa.
  const hasArchived = (stageId: string) => Boolean(archived.data?.includes(stageId));
  // Com cards, apagar e desativar só explicam o que fazer antes.
  const askDelete = (stage: PipelineStage) => setOpen({ kind: count(stage.id) > 0 ? "blocked" : "delete", stage });
  const toggle = (stage: PipelineStage) => {
    if (stage.is_active && count(stage.id) > 0) return setOpen({ kind: "blocked", stage });
    activate.mutate({ id: stage.id, active: !stage.is_active });
  };

  return (
    <Card className="flex flex-col gap-3 p-3 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-heading font-semibold">Colunas</h3>
          <p className="text-sm text-muted-foreground">
            Mude a ordem pelas setas<span className="max-sm:hidden"> ou arrastando</span>.
          </p>
        </div>
        <Button className="max-sm:h-11" onClick={() => setOpen({ kind: "new" })}><Plus /> Nova coluna</Button>
      </div>

      {stages.isPending ? (
        <div className="flex flex-col gap-2" aria-busy="true" aria-label="Carregando as colunas">
          {Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-14 rounded-xl" />)}
        </div>
      ) : stages.error && !stages.data ? (
        <ErrorState title="Não foi possível carregar as colunas" description={stages.error.message}>
          <Button variant="secondary" onClick={() => stages.refetch()}>Tentar de novo</Button>
        </ErrorState>
      ) : (
        <DndContext sensors={sensors} onDragEnd={dragEnd}>
          <ul className="flex flex-col gap-2" aria-label={`Colunas do funil ${funnel.name}`}>
            {list.map((stage, i) => (
              <ColumnRow key={stage.id} stage={stage} cards={cards.data ? count(stage.id) : null}>
                <Button variant="ghost" size="icon" className="max-sm:size-11" aria-label={`Subir ${stage.name}`}
                  disabled={i === 0 || reorder.isPending} onClick={() => move(i, i - 1)}><ArrowUp /></Button>
                <Button variant="ghost" size="icon" className="max-sm:size-11" aria-label={`Descer ${stage.name}`}
                  disabled={i === list.length - 1 || reorder.isPending} onClick={() => move(i, i + 1)}><ArrowDown /></Button>
                <Menu>
                  <MenuTrigger aria-label={`Opções de ${stage.name}`}
                    className="flex size-11 shrink-0 items-center justify-center rounded-lg outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring sm:size-10">
                    <MoreHorizontal className="size-4" />
                  </MenuTrigger>
                  <MenuContent>
                    <MenuItem onClick={() => setOpen({ kind: "rename", stage })}><Pencil /> Renomear</MenuItem>
                    <MenuItem onClick={() => setOpen({ kind: "color", stage })}><Palette /> Mudar cor</MenuItem>
                    <MenuItem onClick={() => toggle(stage)}>
                      {stage.is_active ? <><EyeOff /> Desativar</> : <><Eye /> Reativar</>}
                    </MenuItem>
                    <MenuItem onClick={() => askDelete(stage)}><Trash2 /> Apagar</MenuItem>
                  </MenuContent>
                </Menu>
              </ColumnRow>
            ))}
          </ul>
        </DndContext>
      )}

      {open?.kind === "new" ? (
        <NewColumnDialog funnelName={funnel.name} pending={create.isPending} onClose={close}
          onSubmit={(input) => create.mutate(input, { onSuccess: close })} />
      ) : null}
      {open?.kind === "rename" ? (
        <NameDialog title="Renomear coluna" label="Nome da coluna" initial={open.stage.name} submitLabel="Salvar nome"
          pending={rename.isPending} onClose={close} onSubmit={(name) => rename.mutate({ id: open.stage.id, name }, { onSuccess: close })} />
      ) : null}
      {open?.kind === "color" ? (
        <ColorDialog name={open.stage.name} value={open.stage.color} onClose={close}
          onPick={(color) => { recolor.mutate({ id: open.stage.id, color }); close(); }} />
      ) : null}
      {open?.kind === "delete" && hasArchived(open.stage.id) ? (
        <ConfirmDialog title={`A coluna “${open.stage.name}” tem card arquivado`} onClose={close}
          confirmLabel="Desativar" pending={activate.isPending} pendingLabel="Desativando…" danger={false}
          onConfirm={open.stage.is_active ? () => activate.mutate({ id: open.stage.id, active: false }, { onSettled: close }) : undefined}>
          O card arquivado continua guardado nela, por isso não dá para apagar. {open.stage.is_active
            ? "Desative a coluna: ela sai do quadro e o card fica guardado."
            : "Ela já está desativada e pode ficar assim."}
        </ConfirmDialog>
      ) : null}
      {open?.kind === "delete" && !hasArchived(open.stage.id) ? (
        <ConfirmDialog title={`Apagar a coluna “${open.stage.name}”?`} confirmLabel="Apagar coluna"
          pending={remove.isPending || archived.isLoading} pendingLabel={archived.isLoading ? "Conferindo…" : undefined}
          onClose={close} onConfirm={() => remove.mutate(open.stage.id, { onSettled: close })}>
          Não dá para desfazer. Se só quiser escondê-la, use “Desativar”.
        </ConfirmDialog>
      ) : null}
      {open?.kind === "blocked" ? (
        <ConfirmDialog title={`A coluna “${open.stage.name}” tem ${cardsLabel(count(open.stage.id))}`} onClose={close}>
          Mova os cards para outra coluna no funil e depois desative esta.
        </ConfirmDialog>
      ) : null}
    </Card>
  );
}

function ColumnRow({ stage, cards, children }: { stage: PipelineStage; cards: number | null; children: React.ReactNode }) {
  const { setNodeRef: dropRef, isOver } = useDroppable({ id: stage.id });
  const { setNodeRef: dragRef, listeners, attributes, transform, isDragging } = useDraggable({ id: stage.id });
  return (
    <li
      ref={(el) => { dropRef(el); dragRef(el); }}
      style={transform ? { transform: `translate3d(0, ${transform.y}px, 0)` } : undefined}
      data-testid="funnel-column-row"
      className={cn(
        "flex min-h-14 items-center gap-1 rounded-xl border border-border/70 bg-surface py-1 pr-1 pl-3",
        isOver && !isDragging && "border-primary/50 bg-highlight/60 dark:border-accent/50",
        isDragging && "relative z-10 shadow-elevated",
      )}
    >
      {/* Arrastar é o atalho do computador; as setas servem para celular e teclado. */}
      <span {...listeners} {...attributes} tabIndex={-1} aria-hidden
        className="-ml-2 hidden shrink-0 cursor-grab touch-none p-1 text-muted-foreground active:cursor-grabbing sm:block">
        <GripVertical className="size-4" />
      </span>
      <StageDot stage={stage} className="size-3" />
      <div className={cn("min-w-0 flex-1 pl-2", !stage.is_active && "opacity-60")}>
        <p className="text-sm font-medium break-words">
          {/* Quebra depois da barra ("Perdido/Cancelado"), não no meio da palavra. */}
          {stage.name.split("/").map((part, i) => <Fragment key={i}>{i ? <>/<wbr /></> : null}{part}</Fragment>)}
        </p>
        <p className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
          <span>{STAGE_TYPE_LABEL[stage.stage_type]}</span>
          {cards !== null ? <span>{cardsLabel(cards)}</span> : null}
          {!stage.is_active ? <Badge variant="warning">Desativada</Badge> : null}
        </p>
      </div>
      {children}
    </li>
  );
}
