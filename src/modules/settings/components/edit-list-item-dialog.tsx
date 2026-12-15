import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "@/components/ui/dialog";
import { FormField, Input, Select } from "@/components/ui/field";
import { LOSS_REASON_CATEGORIES, type LossReasonCategory } from "../types";

const NO_CATEGORY = "";

/**
 * Editar um item de lista: nome e, nos motivos de perda, a categoria.
 * O "Outro" não chega aqui: ele é do sistema e não muda.
 */
export function EditListItemDialog({ title, name, category, withCategory, pending, onClose, onSubmit }: {
  title: string;
  name: string;
  category?: LossReasonCategory | null;
  withCategory?: boolean;
  pending: boolean;
  onClose: () => void;
  onSubmit: (input: { name: string; category?: LossReasonCategory | null }) => void;
}) {
  const [value, setValue] = useState(name);
  const [cat, setCat] = useState<string>(category ?? NO_CATEGORY);
  const clean = value.trim();

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent>
        <form className="flex flex-col gap-4" onSubmit={(e) => {
          e.preventDefault();
          if (clean.length < 2) return;
          onSubmit({ name: clean, ...(withCategory ? { category: (cat || null) as LossReasonCategory | null } : {}) });
        }}>
          <div className="flex flex-col gap-1">
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription>O novo nome também aparece nos negócios antigos, para os Relatórios não se dividirem.</DialogDescription>
          </div>
          <FormField label="Nome" htmlFor="list-name">
            <Input id="list-name" autoFocus className="max-sm:h-11" maxLength={80} value={value}
              onChange={(e) => setValue(e.currentTarget.value)} />
          </FormField>
          {withCategory ? (
            <FormField label="Categoria" htmlFor="list-category" hint="Ajuda a agrupar os motivos nos Relatórios.">
              <Select id="list-category" className="max-sm:h-11" value={cat} onChange={(e) => setCat(e.currentTarget.value)}>
                <option value={NO_CATEGORY}>Sem categoria</option>
                {LOSS_REASON_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
              </Select>
            </FormField>
          ) : null}
          <DialogFooter>
            <Button type="button" variant="secondary" className="max-sm:h-11" onClick={onClose}>Cancelar</Button>
            <Button type="submit" className="max-sm:h-11" disabled={clean.length < 2 || pending}>
              {pending ? "Salvando…" : "Salvar"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
