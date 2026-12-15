import { useState } from "react";
import { Lock, Pencil, Plus } from "lucide-react";
import { notify } from "@/components/feedback/toaster";
import { EmptyState, ErrorState, Skeleton } from "@/components/feedback/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { FormField, Input, Select } from "@/components/ui/field";
import { Tabs, TabsList, TabsPanel, TabsTab } from "@/components/ui/tabs";
import { useCompany } from "@/core/auth/company-context";
import { cn } from "@/lib/utils";
import { EditListItemDialog } from "../components/edit-list-item-dialog";
import { useCreateListItem, useListItems, useUpdateListItem } from "../hooks/use-settings";
import { LOSS_REASON_CATEGORIES, type ListItem, type ListKind, type LossReasonCategory } from "../types";

type Copy = { title: string; description: string; placeholder: string; withCategory?: boolean; empty: string };

const COPIES: Record<ListKind, Copy> = {
  lead_sources: {
    title: "Origens do lead",
    description: "De onde vêm os clientes: indicação, Instagram, site, feira. Aparecem no cadastro do negócio e nos Relatórios.",
    placeholder: "Ex.: Indicação, Instagram, Site",
    empty: "Nenhuma origem cadastrada. A empresa nova começa com as origens padrão.",
  },
  loss_reasons: {
    title: "Motivos de perda",
    description: "Por que o negócio foi perdido. A categoria ajuda a agrupar nos Relatórios.",
    placeholder: "Ex.: Preço acima do orçamento",
    withCategory: true,
    empty: "Nenhum motivo cadastrado.",
  },
  project_types: {
    title: "Tipos de projeto",
    description: "O que o cliente contratou: usina solar, subestação, projeto elétrico.",
    placeholder: "Ex.: Usina solar residencial",
    empty: "Nenhum tipo cadastrado.",
  },
};

/** Listas do funil (gerente e administrador): origens, motivos de perda e tipos de projeto. */
export function ListsPage() {
  const { current } = useCompany();
  const role = current.commercial_role;
  if (role !== "admin" && role !== "manager") {
    return (
      <EmptyState icon={Lock} title="Só gerentes e administradores mexem nas listas"
        description="Peça a um gerente ou administrador para incluir ou desativar um item." />
    );
  }
  return (
    <div className="flex max-w-3xl flex-col gap-4">
      <div>
        <h3 className="font-heading text-lg font-semibold">Listas do funil</h3>
        <p className="text-sm text-muted-foreground">Nada é apagado: desativar tira o item dos cadastros novos e mantém os negócios antigos e os Relatórios.</p>
      </div>
      <Tabs defaultValue="lead_sources">
        <TabsList>
          <TabsTab value="lead_sources">Origens</TabsTab>
          <TabsTab value="loss_reasons">Motivos de perda</TabsTab>
          <TabsTab value="project_types">Tipos de projeto</TabsTab>
        </TabsList>
        {(["lead_sources", "loss_reasons", "project_types"] as const).map((kind) => (
          <TabsPanel key={kind} value={kind}><ListPanel kind={kind} copy={COPIES[kind]} /></TabsPanel>
        ))}
      </Tabs>
    </div>
  );
}

function ListPanel({ kind, copy }: { kind: ListKind; copy: Copy }) {
  const items = useListItems(kind);
  const create = useCreateListItem(kind);
  const update = useUpdateListItem(kind);
  const [name, setName] = useState("");
  const [category, setCategory] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<ListItem | null>(null);

  const list = (items.data ?? []).slice().sort((a, b) => {
    if (Boolean(a.is_other) !== Boolean(b.is_other)) return a.is_other ? 1 : -1;
    if (a.is_active !== b.is_active) return a.is_active ? -1 : 1;
    return a.name.localeCompare(b.name, "pt-BR");
  });

  const add = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = name.trim();
    if (clean.length < 2) return setError("O nome precisa ter pelo menos 2 caracteres.");
    setError(null);
    create.mutate({ name: clean, ...(copy.withCategory ? { category: (category || null) as LossReasonCategory | null } : {}) }, {
      onSuccess: () => { setName(""); setCategory(""); notify.success("Item incluído"); },
      onError: (err) => setError(err.message),
    });
  };

  const toggle = (item: ListItem) => update.mutate({ id: item.id, is_active: !item.is_active }, {
    onSuccess: () => notify.success(item.is_active ? "Item desativado" : "Item reativado"),
    onError: (err) => setError(err.message),
  });

  if (items.isPending) return <Skeleton className="h-64 rounded-xl" />;
  if (!items.data) {
    return (
      <ErrorState title="Não foi possível carregar a lista" description={items.error?.message}>
        <Button variant="secondary" onClick={() => items.refetch()}>Tentar de novo</Button>
      </ErrorState>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <Card className="p-4 sm:p-5">
        <p className="text-sm text-muted-foreground">{copy.description}</p>
        <form onSubmit={add} noValidate className="mt-3 flex flex-col gap-3">
          <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
            <FormField label="Novo item" htmlFor={`new-${kind}`}>
              <Input id={`new-${kind}`} className="max-sm:h-11" maxLength={80} placeholder={copy.placeholder}
                value={name} onChange={(e) => { setName(e.currentTarget.value); setError(null); }} />
            </FormField>
            <Button type="submit" variant="accent" className="max-sm:h-11" disabled={create.isPending}>
              <Plus /> {create.isPending ? "Incluindo…" : "Incluir"}
            </Button>
          </div>
          {copy.withCategory ? (
            <FormField label="Categoria" htmlFor={`new-cat-${kind}`} hint="Opcional; ajuda nos Relatórios.">
              <Select id={`new-cat-${kind}`} className="max-sm:h-11 sm:max-w-64" value={category}
                onChange={(e) => setCategory(e.currentTarget.value)}>
                <option value="">Sem categoria</option>
                {LOSS_REASON_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
              </Select>
            </FormField>
          ) : null}
          {error ? <p role="alert" className="rounded-lg border border-danger/30 bg-danger/5 px-3 py-2 text-sm text-danger">{error}</p> : null}
        </form>
      </Card>

      {list.length === 0 ? (
        <p role="status" className="rounded-xl border border-dashed border-border bg-muted/50 px-4 py-6 text-center text-sm text-muted-foreground">
          {copy.empty}
        </p>
      ) : (
        <ul className="flex flex-col gap-2" aria-label={copy.title}>
          {list.map((item) => (
            <li key={item.id}
              className={cn("flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-border/70 bg-surface px-4 py-3",
                !item.is_active && "bg-muted/40")}>
              <span className={cn("min-w-0 flex-1 truncate text-sm font-medium", !item.is_active && "text-muted-foreground")}>
                {item.name}
              </span>
              {item.category ? <Badge>{item.category}</Badge> : null}
              {item.is_other ? <Badge variant="primary">Do sistema</Badge> : null}
              {!item.is_active ? <Badge variant="warning">Desativado</Badge> : null}
              {item.is_other ? (
                <span className="text-xs text-muted-foreground">Aceita texto livre; não muda nem desativa.</span>
              ) : (
                <span className="flex shrink-0 gap-1">
                  <Button variant="ghost" size="sm" className="max-sm:h-11" aria-label={`Editar ${item.name}`}
                    onClick={() => setEditing(item)}><Pencil /> Editar</Button>
                  <Button variant="ghost" size="sm" className="max-sm:h-11"
                    aria-label={`${item.is_active ? "Desativar" : "Reativar"} ${item.name}`} disabled={update.isPending}
                    onClick={() => toggle(item)}>{item.is_active ? "Desativar" : "Reativar"}</Button>
                </span>
              )}
            </li>
          ))}
        </ul>
      )}

      {editing ? (
        <EditListItemDialog title="Editar item" name={editing.name} category={editing.category} withCategory={copy.withCategory}
          pending={update.isPending} onClose={() => setEditing(null)}
          onSubmit={(input) => update.mutate({ id: editing.id, ...input }, {
            onSuccess: () => { setEditing(null); notify.success("Item atualizado"); },
            onError: (err) => setError(err.message),
          })} />
      ) : null}
    </div>
  );
}
