/** Nova atividade: ligada a uma oportunidade OU só a um cliente. */
import { Search } from "lucide-react";
import { useState } from "react";
import { Spinner } from "@/components/feedback/states";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "@/components/ui/dialog";
import { FormField, Input, Select, Textarea } from "@/components/ui/field";
import { useAuth } from "@/core/auth/auth-provider";
import { ACTIVITY_TYPES, ACTIVITY_TYPE_LABEL, type ActivityType } from "@/core/shared/activities";
import { DATE_TIME_MAX, DATE_TIME_MIN, dateFieldError, fromFortalezaInput } from "@/lib/datetime";
import { cn } from "@/lib/utils";
import { useClientOptions, useCreateCalendarActivity, useOpportunityOptions, useTeam } from "../hooks/use-calendar";
import { errorText } from "./error-text";

type Kind = "opportunity" | "client";
type Choice = { kind: Kind; id: string; label: string; detail: string; ownerId?: string | null };

const RESULT_LIMIT = 8;
const NO_OWNER = "none";

export function ActivityForm({ due: initialDue, seesTeam, onClose }: {
  /** Valor inicial do campo de data e hora (Fortaleza). */
  due: string; seesTeam: boolean; onClose: () => void;
}) {
  const { user } = useAuth();
  const create = useCreateCalendarActivity();
  const team = useTeam(seesTeam);

  const [kind, setKind] = useState<Kind>("opportunity");
  const [query, setQuery] = useState("");
  const [target, setTarget] = useState<Choice | null>(null);
  const [type, setType] = useState<ActivityType>("call");
  const [title, setTitle] = useState("");
  const [due, setDue] = useState(initialDue);
  const [description, setDescription] = useState("");
  /** "" = automático (dono da oportunidade, ou quem está criando). */
  const [ownerId, setOwnerId] = useState("");
  const [error, setError] = useState<{ target?: string; title?: string; due?: string }>({});

  const members = (team.data ?? []).filter((m) => m.is_active);
  const memberName = (m: { full_name: string | null; email: string | null }) => m.full_name?.trim() || m.email || "Sem nome";
  const isActive = (id: string | null | undefined) => members.some((m) => m.user_id === id);
  const automaticOwner = target?.ownerId && isActive(target.ownerId) ? target.ownerId : user?.id ?? "";

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const finalTitle = title.trim() || ACTIVITY_TYPE_LABEL[type];
    const errors: typeof error = {};
    if (!target) errors.target = kind === "opportunity" ? "Escolha a oportunidade." : "Escolha o cliente.";
    if (finalTitle.length < 2) errors.title = "Mínimo 2 caracteres.";
    const invalidDue = due ? dateFieldError(due) : "Informe a data e a hora.";
    if (invalidDue) errors.due = invalidDue;
    setError(errors);
    if (!target || Object.keys(errors).length) return;
    const owner = ownerId || automaticOwner;
    create.mutate(
      {
        opportunityId: target.kind === "opportunity" ? target.id : null,
        clientId: target.kind === "client" ? target.id : null,
        type,
        title: finalTitle,
        description: description.trim() || null,
        dueAt: fromFortalezaInput(due),
        // Vendedor: sem responsável informado, o banco deixa a atividade com ele.
        ownerId: seesTeam && owner !== NO_OWNER ? owner || null : null,
      },
      { onSuccess: onClose },
    );
  };

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent>
        <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
          <div className="flex flex-col gap-1">
            <DialogTitle>Nova atividade</DialogTitle>
            <DialogDescription>Horário de Fortaleza.</DialogDescription>
          </div>

          <div className="flex flex-col gap-2">
            <div role="radiogroup" aria-label="Ligar a" className="flex gap-1 rounded-xl bg-muted p-1">
              {([["opportunity", "Oportunidade"], ["client", "Só o cliente"]] as const).map(([value, label]) => (
                <button key={value} type="button" role="radio" aria-checked={kind === value}
                  onClick={() => { setKind(value); setTarget(null); setQuery(""); setError({}); }}
                  className={cn("flex-1 rounded-lg px-2 py-2 text-sm font-medium text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    kind === value && "bg-surface text-foreground shadow-card")}>
                  {label}
                </button>
              ))}
            </div>
            {target ? (
              <div className="flex items-center justify-between gap-3 rounded-xl border border-border/70 bg-muted/40 p-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold">{target.label}</p>
                  <p className="truncate text-xs text-muted-foreground">{target.detail}</p>
                </div>
                <Button type="button" variant="secondary" size="sm" className="max-sm:h-11" onClick={() => setTarget(null)}>Trocar</Button>
              </div>
            ) : (
              <TargetSearch kind={kind} query={query} onQuery={setQuery} onPick={(c) => { setTarget(c); setError({}); }} error={error.target} />
            )}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <FormField label="Tipo" htmlFor="cal-type">
              <Select id="cal-type" value={type} onChange={(e) => setType(e.currentTarget.value as ActivityType)}>
                {ACTIVITY_TYPES.map((t) => <option key={t} value={t}>{ACTIVITY_TYPE_LABEL[t]}</option>)}
              </Select>
            </FormField>
            <FormField label="Data e hora" htmlFor="cal-due" error={error.due}>
              <Input id="cal-due" type="datetime-local" min={DATE_TIME_MIN} max={DATE_TIME_MAX} value={due} onChange={(e) => setDue(e.currentTarget.value)} />
            </FormField>
          </div>
          <FormField label="Título" htmlFor="cal-title" error={error.title} hint={`Em branco vira "${ACTIVITY_TYPE_LABEL[type]}".`}>
            <Input id="cal-title" value={title} maxLength={200} placeholder={ACTIVITY_TYPE_LABEL[type]} onChange={(e) => setTitle(e.currentTarget.value)} />
          </FormField>
          <FormField label="Descrição (opcional)" htmlFor="cal-description">
            <Textarea id="cal-description" value={description} maxLength={10000} className="min-h-20" onChange={(e) => setDescription(e.currentTarget.value)} />
          </FormField>
          {seesTeam ? (
            <FormField label="Responsável" htmlFor="cal-owner">
              <Select id="cal-owner" value={ownerId || automaticOwner} onChange={(e) => setOwnerId(e.currentTarget.value)}>
                <option value={NO_OWNER}>Sem responsável</option>
                {members.map((m) => <option key={m.user_id} value={m.user_id}>{memberName(m)}{m.user_id === user?.id ? " (você)" : ""}</option>)}
              </Select>
            </FormField>
          ) : null}

          <DialogFooter>
            <Button type="button" variant="secondary" className="max-sm:h-11" onClick={onClose}>Cancelar</Button>
            <Button type="submit" className="max-sm:h-11" disabled={create.isPending}>{create.isPending ? "Criando…" : "Criar atividade"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function TargetSearch({ kind, query, onQuery, onPick, error }: {
  kind: Kind; query: string; onQuery: (value: string) => void; onPick: (choice: Choice) => void; error?: string;
}) {
  const opportunities = useOpportunityOptions(kind === "opportunity");
  const clients = useClientOptions(kind === "client" ? query : "");
  const text = query.trim().toLocaleLowerCase("pt-BR");

  const choices: Choice[] = kind === "opportunity"
    ? (opportunities.data ?? [])
      .filter((o) => !text || `${o.title} ${o.client.name}`.toLocaleLowerCase("pt-BR").includes(text))
      .slice(0, RESULT_LIMIT)
      .map((o) => ({ kind, id: o.id, label: o.title, detail: [o.client.name, o.pipeline_name ? `Funil ${o.pipeline_name}` : null].filter(Boolean).join(" · "), ownerId: o.owner_id }))
    : text.length >= 2
      ? (clients.data ?? []).map((c) => ({ kind, id: c.id, label: c.name, detail: [c.city, c.phone].filter(Boolean).join(" · ") || "Sem telefone" }))
      : [];

  const source = kind === "opportunity" ? opportunities : clients;
  const loading = source.isFetching && !source.data;
  const hint = kind === "client" && text.length < 2
    ? "Digite pelo menos 2 letras do nome ou o telefone."
    : loading ? null : source.error ? null : choices.length === 0 ? "Nada encontrado." : null;

  return (
    <div className="flex flex-col gap-2">
      <FormField label={kind === "opportunity" ? "Buscar oportunidade" : "Buscar cliente"} htmlFor="cal-target" error={error}>
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input id="cal-target" className="pl-9" autoComplete="off" value={query} onChange={(e) => onQuery(e.currentTarget.value)}
            placeholder={kind === "opportunity" ? "Título ou cliente" : "Nome ou telefone"} />
        </div>
      </FormField>
      {loading ? <Spinner label="Buscando" /> : null}
      {source.error ? <p role="alert" className="text-xs text-danger">{errorText(source.error)}</p> : null}
      {hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
      {choices.length > 0 ? (
        <ul aria-label="Resultados" className="flex max-h-44 flex-col overflow-y-auto rounded-xl border border-border/70">
          {choices.map((c) => (
            <li key={c.id} className="border-b border-border/70 last:border-b-0">
              <button type="button" onClick={() => onPick(c)} className="flex min-h-11 w-full flex-col justify-center px-3 py-1.5 text-left outline-none hover:bg-muted focus-visible:bg-muted">
                <span className="truncate text-sm font-medium">{c.label}</span>
                <span className="truncate text-xs text-muted-foreground">{c.detail}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
