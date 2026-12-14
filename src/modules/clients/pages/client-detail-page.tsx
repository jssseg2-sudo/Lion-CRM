import {
  Archive, ArchiveRestore, ArrowLeft, Building2, History, KanbanSquare, Mail, MessageCircle, MessageSquarePlus, MoreHorizontal,
  Pencil, Phone, Plus, Trash2, UserRound,
} from "lucide-react";
import { useMemo, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { StaleData, StaleNotice } from "@/components/feedback/stale-data";
import { EmptyState, ErrorState, Skeleton } from "@/components/feedback/states";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "@/components/ui/dialog";
import { Label, Textarea } from "@/components/ui/field";
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from "@/components/ui/menu";
import { Tabs, TabsList, TabsPanel, TabsTab } from "@/components/ui/tabs";
import { formatCep, formatDocument, formatPhone, telHref, whatsappHref } from "@/lib/brazil";
import { formatDateTime } from "@/lib/datetime";
import { cn } from "@/lib/utils";
import { NewOpportunityLauncher, opportunityHref, type PipelineClientRef } from "@/modules/sales-pipeline";
import { ClientFormDialog } from "../components/client-form-dialog";
import { CLIENT_TYPE_LABEL, auditActionLabel, clientChangesLabel, formatAddress } from "../domain/client";
import {
  useAddClientNote, useArchiveClient, useClientDetail, useDeleteClient, useDirectory, useIsCommercialAdmin, useLeadSources, useRefreshClients,
} from "../hooks/use-clients";
import { ClientError } from "../services/clients-service";
import type { Client, ClientAuditEntry, ClientNote, ClientOpportunity } from "../types";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const dt = (iso: string) => formatDateTime(iso);
type Names = Map<string, string>;

export function ClientDetailPage() {
  const { id = "" } = useParams();
  const validId = UUID_RE.test(id);
  const q = useClientDetail(validId ? id : "");
  const directory = useDirectory();
  const names: Names = useMemo(
    () => new Map((directory.data ?? []).map((m) => [m.user_id, m.full_name || m.email || "Membro"])),
    [directory.data],
  );

  if (validId && q.isPending) {
    return (
      <div className="flex flex-col gap-4" aria-busy="true" aria-label="Carregando cliente">
        <Skeleton className="h-24 rounded-2xl" />
        <Skeleton className="h-72 rounded-2xl" />
      </div>
    );
  }
  if (validId && q.error && q.data === undefined) {
    return (
      <ErrorState title="Não foi possível carregar o cliente" description={q.error.message}>
        <Button variant="secondary" onClick={() => q.refetch()}>Tentar de novo</Button>
      </ErrorState>
    );
  }
  if (!validId || !q.data) {
    return (
      <EmptyState icon={UserRound} title="Cliente não encontrado" description="Ele pode ter sido excluído ou pertencer a outra empresa.">
        <Link to="/clientes" className={buttonVariants({ variant: "secondary" })}><ArrowLeft /> Voltar para clientes</Link>
      </EmptyState>
    );
  }

  const { client, opportunities, notes, history } = q.data;
  return (
    <StaleData error={q.error} onRetry={() => q.refetch()}>
      <ClientDetail client={client} opportunities={opportunities} notes={notes} history={history} names={names} />
    </StaleData>
  );
}

function ClientDetail({ client, opportunities, notes, history, names }: {
  client: Client; opportunities: ClientOpportunity[]; notes: ClientNote[]; history: ClientAuditEntry[]; names: Names;
}) {
  const navigate = useNavigate();
  const back = (useLocation().state as { back?: string } | null)?.back ?? "";
  const isAdmin = useIsCommercialAdmin();
  const refresh = useRefreshClients();
  const archive = useArchiveClient(client.id);
  const remove = useDeleteClient(client.id);
  const [editing, setEditing] = useState(false);
  const [creatingOpp, setCreatingOpp] = useState(false);
  const [confirm, setConfirm] = useState<"archive" | "delete" | null>(null);
  const archived = client.archived_at !== null;
  const TypeIcon = client.client_type === "pj" ? Building2 : UserRound;

  const pipelineRef: PipelineClientRef = useMemo(() => ({
    id: client.id, name: client.name, phone: client.phone, whatsapp: client.whatsapp, city: client.city,
    state: client.state, client_type: client.client_type, document: client.document,
  }), [client]);

  const contact = client.whatsapp || client.phone;

  return (
    <div className="flex flex-col gap-6">
      <StaleNotice />
      <Link to={`/clientes${back}`} className="inline-flex items-center gap-1.5 self-start text-sm text-muted-foreground outline-none hover:text-foreground focus-visible:underline">
        <ArrowLeft className="size-4" aria-hidden /> Clientes
      </Link>

      <section className="animate-rise flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 flex-col gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="neutral"><TypeIcon className="size-3.5" aria-hidden /> {CLIENT_TYPE_LABEL[client.client_type]}</Badge>
            {archived ? <Badge variant="warning"><Archive className="size-3.5" aria-hidden /> Arquivado</Badge> : null}
          </div>
          <h2 className="font-heading text-2xl font-semibold break-words">{client.name}</h2>
          <div className="flex flex-wrap gap-2">
            {client.phone ? (
              <a href={telHref(client.phone)} className={buttonVariants({ variant: "secondary", size: "sm" })}>
                <Phone className="size-4" aria-hidden /> Ligar
              </a>
            ) : null}
            {contact ? (
              <a href={whatsappHref(contact)} target="_blank" rel="noreferrer" className={buttonVariants({ variant: "secondary", size: "sm" })}>
                <MessageCircle className="size-4" aria-hidden /> WhatsApp
              </a>
            ) : null}
            {client.email ? (
              <a href={`mailto:${client.email}`} className={buttonVariants({ variant: "secondary", size: "sm" })}>
                <Mail className="size-4" aria-hidden /> E-mail
              </a>
            ) : null}
          </div>
        </div>
        <div className="flex shrink-0 flex-wrap gap-2">
          {!archived ? <Button variant="accent" onClick={() => setCreatingOpp(true)}><Plus /> Nova oportunidade</Button> : null}
          <Button variant="secondary" onClick={() => setEditing(true)}><Pencil /> Editar</Button>
          <Menu>
            <MenuTrigger render={<Button variant="secondary" size="icon" aria-label="Mais ações" />}><MoreHorizontal /></MenuTrigger>
            <MenuContent>
              {archived ? (
                <MenuItem onClick={() => archive.mutate(false)}><ArchiveRestore /> Restaurar cliente</MenuItem>
              ) : (
                <MenuItem onClick={() => setConfirm("archive")}><Archive /> Arquivar cliente</MenuItem>
              )}
              {isAdmin ? (
                <>
                  <MenuSeparator />
                  <MenuItem className="text-danger" onClick={() => setConfirm("delete")}><Trash2 /> Excluir cliente</MenuItem>
                </>
              ) : null}
            </MenuContent>
          </Menu>
        </div>
      </section>

      <Card className="animate-rise [animation-delay:80ms]">
        <CardContent className="pt-5">
          <Tabs defaultValue="data">
            <TabsList>
              <TabsTab value="data">Dados</TabsTab>
              <TabsTab value="opportunities">Oportunidades ({opportunities.length})</TabsTab>
              <TabsTab value="notes">Observações</TabsTab>
              <TabsTab value="history">Histórico</TabsTab>
            </TabsList>
            <TabsPanel value="data"><DataTab client={client} names={names} /></TabsPanel>
            <TabsPanel value="opportunities">
              <OpportunitiesTab items={opportunities} names={names} archived={archived} onCreate={() => setCreatingOpp(true)} />
            </TabsPanel>
            <TabsPanel value="notes"><NotesTab clientId={client.id} items={notes} names={names} /></TabsPanel>
            <TabsPanel value="history"><HistoryTab entries={history} names={names} opportunities={opportunities} /></TabsPanel>
          </Tabs>
        </CardContent>
      </Card>

      <ClientFormDialog open={editing} onOpenChange={setEditing} client={client} />
      {!archived ? (
        <NewOpportunityLauncher open={creatingOpp} onOpenChange={setCreatingOpp} client={pipelineRef} onCreated={() => refresh()} />
      ) : null}

      <Dialog open={confirm === "archive"} onOpenChange={(v) => setConfirm(v ? "archive" : null)}>
        <DialogContent>
          <DialogTitle>Arquivar cliente?</DialogTitle>
          <DialogDescription>
            Ele sai da lista de ativos e da busca de novas oportunidades. Oportunidades, observações e histórico continuam guardados,
            e você pode restaurar quando quiser.
          </DialogDescription>
          <DialogFooter>
            <Button variant="secondary" onClick={() => setConfirm(null)}>Cancelar</Button>
            <Button variant="danger" disabled={archive.isPending}
              onClick={() => archive.mutate(true, { onSuccess: () => setConfirm(null) })}>
              {archive.isPending ? "Arquivando…" : "Arquivar"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={confirm === "delete"} onOpenChange={(v) => setConfirm(v ? "delete" : null)}>
        <DialogContent>
          <DialogTitle>Excluir cliente definitivamente?</DialogTitle>
          {opportunities.length > 0 ? (
            <>
              <DialogDescription>
                Este cliente tem {opportunities.length} {opportunities.length === 1 ? "oportunidade" : "oportunidades"} e não pode ser excluído,
                para não perder informações. Arquive o cliente em vez de excluir.
              </DialogDescription>
              <DialogFooter>
                <Button variant="secondary" onClick={() => setConfirm(null)}>Fechar</Button>
                {!archived ? <Button onClick={() => setConfirm("archive")}><Archive /> Arquivar</Button> : null}
              </DialogFooter>
            </>
          ) : (
            <>
              <DialogDescription>
                O cadastro, as observações e as atividades ligadas só a este cliente serão apagados.
                A exclusão fica registrada no histórico da empresa. Esta ação não pode ser desfeita.
              </DialogDescription>
              <DialogFooter>
                <Button variant="secondary" onClick={() => setConfirm(null)}>Cancelar</Button>
                <Button variant="danger" disabled={remove.isPending}
                  onClick={() => remove.mutate(undefined, {
                    onSuccess: () => { setConfirm(null); navigate("/clientes", { replace: true }); },
                    onError: (e) => { if (e instanceof ClientError && e.hasOpportunities) refresh(); },
                  })}>
                  {remove.isPending ? "Excluindo…" : "Excluir"}
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

// --- Dados ---------------------------------------------------------------------
function DataTab({ client, names }: { client: Client; names: Names }) {
  const sources = useLeadSources();
  const source = sources.data?.find((s) => s.id === client.lead_source_id);
  const rows: [string, React.ReactNode][] = [
    [client.client_type === "pj" ? "CNPJ" : "CPF", client.document ? formatDocument(client.document) : "—"],
    ["Telefone principal", client.phone ? formatPhone(client.phone) : "—"],
    ["WhatsApp", client.whatsapp ? formatPhone(client.whatsapp) : "—"],
    ["E-mail", client.email ?? "—"],
    ["CEP", client.postal_code ? formatCep(client.postal_code) : "—"],
    ["Endereço", formatAddress(client) || "—"],
    ["Origem do lead", source?.name ?? "—"],
    ["Cadastrado em", `${dt(client.created_at)}${client.created_by && names.get(client.created_by) ? ` por ${names.get(client.created_by)}` : ""}`],
    ["Última alteração", dt(client.updated_at)],
  ];
  if (client.archived_at) rows.push(["Arquivado em", dt(client.archived_at)]);
  return (
    <div className="flex flex-col gap-5 pt-4">
      <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
        {rows.map(([k, v]) => (
          <div key={k} className="min-w-0">
            <dt className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">{k}</dt>
            <dd className="text-sm break-words">{v}</dd>
          </div>
        ))}
      </dl>
      {client.notes ? (
        <div>
          <p className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">Observações do cadastro</p>
          <p className="mt-1 text-sm whitespace-pre-wrap">{client.notes}</p>
        </div>
      ) : null}
    </div>
  );
}

// --- Oportunidades -------------------------------------------------------------
function OpportunitiesTab({ items, names, archived, onCreate }: {
  items: ClientOpportunity[]; names: Names; archived: boolean; onCreate: () => void;
}) {
  if (items.length === 0) {
    return (
      <EmptyState icon={KanbanSquare} title="Nenhuma oportunidade" className="py-10"
        description="Quando este cliente tiver um projeto em negociação, ele aparece aqui.">
        {!archived ? <Button onClick={onCreate}><Plus /> Nova oportunidade</Button> : null}
      </EmptyState>
    );
  }
  return (
    <ul className="flex flex-col gap-2 pt-4" aria-label="Oportunidades do cliente">
      {items.map((o) => {
        const tone = o.stage?.stage_type === "won" ? "success" : o.stage?.stage_type === "lost" ? "danger" : "neutral";
        const body = (
          <>
            <span className="flex min-w-0 flex-col">
              <span className="truncate font-medium">{o.title}</span>
              <span className="text-xs text-muted-foreground">
                {o.pipeline ? `Funil ${o.pipeline.name} · ` : ""}Entrada {dt(o.created_at)}{o.owner_id && names.get(o.owner_id) ? ` · ${names.get(o.owner_id)}` : ""}
                {o.lost_reason ? ` · Motivo: ${o.lost_reason}` : ""}
              </span>
            </span>
            <span className="flex shrink-0 flex-col items-end gap-1">
              <Badge variant={tone}>{o.stage?.name ?? "—"}</Badge>
              <span className="text-xs tabular-nums text-muted-foreground">
                {o.estimated_value !== null ? brl.format(o.estimated_value) : ""}{o.archived_at ? " · arquivada" : ""}
              </span>
            </span>
          </>
        );
        const cls = "flex items-center justify-between gap-3 rounded-xl border border-border/70 bg-surface p-3 shadow-card";
        return (
          <li key={o.id}>
            {o.archived_at ? (
              <div className={cn(cls, "opacity-70")}>{body}</div>
            ) : (
              <Link to={opportunityHref(o.id)} className={cn(cls, "outline-none hover:bg-muted/40 focus-visible:ring-2 focus-visible:ring-ring")}
                aria-label={`Abrir ${o.title} no funil`}>{body}</Link>
            )}
          </li>
        );
      })}
    </ul>
  );
}

// --- Observações ---------------------------------------------------------------
function NotesTab({ clientId, items, names }: { clientId: string; items: ClientNote[]; names: Names }) {
  const add = useAddClientNote(clientId);
  const [body, setBody] = useState("");
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!body.trim()) return;
    add.mutate(body, { onSuccess: () => setBody("") });
  };
  return (
    <div className="flex flex-col gap-4 pt-4">
      <form onSubmit={submit} className="flex flex-col gap-2">
        <Label htmlFor="client-note">Nova observação</Label>
        <Textarea id="client-note" maxLength={10000} value={body} onChange={(e) => setBody(e.currentTarget.value)}
          placeholder="Ex.: prefere contato pelo WhatsApp depois das 17h" />
        <Button type="submit" className="self-start" disabled={add.isPending || !body.trim()}>
          <MessageSquarePlus /> {add.isPending ? "Salvando…" : "Adicionar observação"}
        </Button>
      </form>
      {items.length === 0 ? (
        <EmptyState icon={MessageSquarePlus} title="Sem observações" className="py-8"
          description="Observações das oportunidades ficam no painel de cada oportunidade, no funil." />
      ) : (
        <ul className="flex flex-col gap-2">
          {items.map((n) => (
            <li key={n.id} className="rounded-xl border border-border/70 bg-surface p-3 shadow-card">
              <p className="text-sm whitespace-pre-wrap">{n.body}</p>
              <p className="mt-1.5 text-xs text-muted-foreground">{names.get(n.created_by ?? "") ?? "Membro"} · {dt(n.created_at)}</p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// --- Histórico -----------------------------------------------------------------
function HistoryTab({ entries, names, opportunities }: { entries: ClientAuditEntry[]; names: Names; opportunities: ClientOpportunity[] }) {
  const titles = new Map(opportunities.map((o) => [o.id, o.title]));
  if (entries.length === 0) {
    return <EmptyState icon={History} title="Sem histórico" description="Cadastro, alterações e movimentações aparecem aqui." className="py-10" />;
  }
  return (
    <ol className="relative mt-4 flex flex-col gap-4 border-l border-border pl-5" aria-label="Histórico do cliente">
      {entries.map((e) => {
        const detail = e.entity_type === "client"
          ? (e.action === "updated" ? clientChangesLabel(e.changes) : null)
          : e.description ?? null;
        const subject = e.entity_type === "opportunity" ? titles.get(e.entity_id) : null;
        return (
          <li key={e.id} className="relative">
            <span aria-hidden className={cn("absolute top-1.5 -left-[1.6rem] size-2.5 rounded-full ring-4 ring-surface",
              e.entity_type === "client" ? "bg-primary dark:bg-accent" : "bg-muted-foreground/50")} />
            <p className="text-sm">
              {auditActionLabel(e)}{subject ? <> · <span className="font-medium">{subject}</span></> : null}
            </p>
            {detail ? <p className="text-sm text-muted-foreground">{detail}</p> : null}
            <p className="text-xs text-muted-foreground">
              {e.actor_id ? names.get(e.actor_id) ?? "Membro" : "Sistema"} · <time dateTime={e.occurred_at}>{dt(e.occurred_at)}</time>
            </p>
          </li>
        );
      })}
    </ol>
  );
}
