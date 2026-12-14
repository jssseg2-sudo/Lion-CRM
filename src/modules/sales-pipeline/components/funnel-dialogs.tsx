import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "@/components/ui/dialog";
import { FormField, Input, Select } from "@/components/ui/field";
import { cn } from "@/lib/utils";
import { STAGE_COLORS } from "../domain/funnels";
import type { StageType } from "../types";

export const STAGE_TYPE_LABEL: Record<StageType, string> = { open: "Aberta", won: "Ganho", lost: "Perdido" };

/** Pede um nome (novo funil ou renomear). */
export function NameDialog({ title, description, label, initial = "", submitLabel, pending, onSubmit, onClose }: {
  title: string; description?: string; label: string; initial?: string; submitLabel: string;
  pending: boolean; onSubmit: (name: string) => void; onClose: () => void;
}) {
  const [name, setName] = useState(initial);
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (name.trim()) onSubmit(name.trim());
  };
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent>
        <form onSubmit={submit} className="flex flex-col gap-4">
          <div className="flex flex-col gap-1">
            <DialogTitle>{title}</DialogTitle>
            {description ? <DialogDescription>{description}</DialogDescription> : null}
          </div>
          <FormField label={label} htmlFor="funnel-name">
            <Input id="funnel-name" className="max-sm:h-11" autoFocus maxLength={60} value={name} onChange={(e) => setName(e.currentTarget.value)} />
          </FormField>
          <DialogFooter>
            <Button type="button" variant="secondary" className="max-sm:h-11" onClick={onClose}>Cancelar</Button>
            <Button type="submit" className="max-sm:h-11" disabled={!name.trim() || pending}>{pending ? "Salvando…" : submitLabel}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Confirmação antes de apagar. Sem `onConfirm`, só explica por que não dá. */
export function ConfirmDialog({ title, children, confirmLabel, pending = false, pendingLabel = "Apagando…", danger = true, onConfirm, onClose }: {
  title: string; children: React.ReactNode; confirmLabel?: string; pending?: boolean; pendingLabel?: string; danger?: boolean;
  onConfirm?: () => void; onClose: () => void;
}) {
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>{children}</DialogDescription>
        <DialogFooter>
          {onConfirm ? (
            <>
              <Button variant="secondary" className="max-sm:h-11" onClick={onClose}>Cancelar</Button>
              <Button variant={danger ? "danger" : "primary"} className="max-sm:h-11" disabled={pending} onClick={onConfirm}>{pending ? pendingLabel : confirmLabel}</Button>
            </>
          ) : (
            <Button className="max-sm:h-11" onClick={onClose}>Entendi</Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Swatches({ value, onChange }: { value: string | null; onChange: (color: string | null) => void }) {
  const options = [{ value: null, label: "Sem cor" }, ...STAGE_COLORS];
  return (
    <div role="radiogroup" aria-label="Cor da coluna" className="flex flex-wrap gap-2">
      {options.map((c) => {
        const checked = (value?.toUpperCase() ?? null) === c.value;
        return (
          <button key={c.label} type="button" role="radio" aria-checked={checked} aria-label={c.label} title={c.label}
            onClick={() => onChange(c.value)}
            className={cn("flex size-11 items-center justify-center rounded-full border border-border outline-none focus-visible:ring-2 focus-visible:ring-ring",
              checked && "ring-2 ring-primary ring-offset-2 ring-offset-surface dark:ring-accent")}>
            {c.value
              ? <span className="size-7 rounded-full" style={{ backgroundColor: c.value }} aria-hidden />
              : <span className="text-xs text-muted-foreground" aria-hidden>—</span>}
          </button>
        );
      })}
    </div>
  );
}

export function ColorDialog({ name, value, onPick, onClose }: {
  name: string; value: string | null; onPick: (color: string | null) => void; onClose: () => void;
}) {
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent>
        <DialogTitle>Cor da coluna “{name}”</DialogTitle>
        <Swatches value={value} onChange={onPick} />
      </DialogContent>
    </Dialog>
  );
}

export function NewColumnDialog({ funnelName, pending, onSubmit, onClose }: {
  funnelName: string; pending: boolean;
  onSubmit: (input: { name: string; type: StageType; color: string | null }) => void; onClose: () => void;
}) {
  const [name, setName] = useState("");
  const [type, setType] = useState<StageType>("open");
  const [color, setColor] = useState<string | null>(null);
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (name.trim()) onSubmit({ name: name.trim(), type, color });
  };
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent>
        <form onSubmit={submit} className="flex flex-col gap-4">
          <div className="flex flex-col gap-1">
            <DialogTitle>Nova coluna</DialogTitle>
            <DialogDescription>No funil {funnelName}. O tipo não muda depois de criada.</DialogDescription>
          </div>
          <FormField label="Nome da coluna" htmlFor="column-name">
            <Input id="column-name" className="max-sm:h-11" autoFocus maxLength={60} value={name} onChange={(e) => setName(e.currentTarget.value)} />
          </FormField>
          <FormField label="Tipo" htmlFor="column-type">
            <Select id="column-type" className="max-sm:h-11" value={type} onChange={(e) => setType(e.currentTarget.value as StageType)}>
              <option value="open">Aberta (em andamento)</option>
              <option value="won">Ganho (concluído)</option>
              <option value="lost">Perdido (cancelado)</option>
            </Select>
          </FormField>
          <Swatches value={color} onChange={setColor} />
          <DialogFooter>
            <Button type="button" variant="secondary" className="max-sm:h-11" onClick={onClose}>Cancelar</Button>
            <Button type="submit" className="max-sm:h-11" disabled={!name.trim() || pending}>{pending ? "Criando…" : "Criar coluna"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
