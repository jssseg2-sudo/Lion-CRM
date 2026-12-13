import { Building2, ChevronLeft, ChevronRight, Phone, Plus, Search, UserRound, Users, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { StaleData, StaleNotice } from "@/components/feedback/stale-data";
import { EmptyState, ErrorState, Skeleton } from "@/components/feedback/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/field";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDocument, formatPhone } from "@/lib/brazil";
import { cn } from "@/lib/utils";
import { ClientFormDialog } from "../components/client-form-dialog";
import { CLIENT_TYPE_LABEL } from "../domain/client";
import { useClients, useDebounced, useLeadSources } from "../hooks/use-clients";
import { CLIENTS_PAGE_SIZE, EMPTY_CLIENT_FILTERS, type ClientListFilters } from "../services/clients-service";
import type { ClientListItem } from "../types";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Filtros guardados na URL: voltar da ficha mantém a pesquisa. */
function useUrlFilters(): [ClientListFilters, (patch: Partial<ClientListFilters>) => void] {
  const [params, setParams] = useSearchParams();
  // Valores da URL validados: parâmetro inválido vira o padrão (sem erro do banco).
  const tipo = params.get("tipo");
  const origem = params.get("origem") ?? "";
  const pagina = Number.parseInt(params.get("pagina") ?? "1", 10);
  const filters: ClientListFilters = {
    search: params.get("q") ?? "",
    type: tipo === "pf" || tipo === "pj" ? tipo : "all",
    sourceId: UUID_RE.test(origem) ? origem : "all",
    status: params.get("status") === "arquivados" ? "archived" : "active",
    page: Number.isFinite(pagina) && pagina > 1 ? pagina - 1 : 0,
  };
  const update = (patch: Partial<ClientListFilters>) => {
    const next = { ...filters, page: 0, ...patch };
    const p = new URLSearchParams();
    if (next.search) p.set("q", next.search);
    if (next.type !== "all") p.set("tipo", next.type);
    if (next.sourceId !== "all") p.set("origem", next.sourceId);
    if (next.status === "archived") p.set("status", "arquivados");
    if (next.page > 0) p.set("pagina", String(next.page + 1));
    setParams(p, { replace: true });
  };
  return [filters, update];
}

export function ClientsPage() {
  const navigate = useNavigate();
  const [filters, update] = useUrlFilters();
  const [searchText, setSearchText] = useState(filters.search);
  const debounced = useDebounced(searchText, 300);
  const [creating, setCreating] = useState(false);
  const sources = useLeadSources();
  const sourcesById = useMemo(() => new Map((sources.data ?? []).map((s) => [s.id, s.name])), [sources.data]);

  useEffect(() => {
    if (debounced !== filters.search) update({ search: debounced });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debounced]);

  // URL mudou por fora (link da barra lateral, voltar do navegador): o campo acompanha.
  useEffect(() => {
    setSearchText((current) => (current === filters.search || debounced !== current ? current : filters.search));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filters.search]);

  const list = useClients(filters);
  const rows = list.data?.rows ?? [];
  const total = list.data?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / CLIENTS_PAGE_SIZE));

  // Página além do fim (ex.: cliente arquivado na última página): volta para a última.
  useEffect(() => {
    if (list.data && total > 0 && filters.page >= pages) update({ page: pages - 1 });
    else if (list.error && !list.data && filters.page > 0) update({ page: 0 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [list.data, list.error, total, pages, filters.page]);
  const hasFilters = filters.search !== "" || filters.type !== "all" || filters.sourceId !== "all" || filters.status !== "active";

  return (
    <StaleData error={list.data ? list.error : null} onRetry={() => list.refetch()}>
    <div className="flex flex-col gap-6">
      <StaleNotice />
      <section className="animate-rise flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="font-heading text-xl font-semibold">Cadastro de clientes</h2>
          <p className="text-sm text-muted-foreground">Um cadastro por cliente, ligado a todas as oportunidades dele.</p>
        </div>
        <Button variant="accent" onClick={() => setCreating(true)}><Plus /> Novo cliente</Button>
      </section>

      <section className="animate-rise flex flex-col gap-4 [animation-delay:80ms]">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <Input type="search" aria-label="Pesquisar clientes" className="pl-9"
              placeholder="Pesquisar nome, CPF/CNPJ, telefone, e-mail ou cidade"
              value={searchText} onChange={(e) => setSearchText(e.currentTarget.value)} />
          </div>
          <div className="grid grid-cols-2 gap-3 sm:flex">
            <Select aria-label="Tipo de cliente" value={filters.type} className="sm:w-44"
              onChange={(e) => update({ type: e.currentTarget.value as ClientListFilters["type"] })}>
              <option value="all">Todos os tipos</option>
              <option value="pf">Pessoa física</option>
              <option value="pj">Pessoa jurídica</option>
            </Select>
            <Select aria-label="Origem do lead" value={filters.sourceId} className="sm:w-48"
              onChange={(e) => update({ sourceId: e.currentTarget.value })}>
              <option value="all">Todas as origens</option>
              {(sources.data ?? []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </Select>
          </div>
          <div role="radiogroup" aria-label="Situação" className="flex gap-1 self-start rounded-xl bg-muted p-1 lg:self-auto">
            {([["active", "Ativos"], ["archived", "Arquivados"]] as const).map(([value, label]) => (
              <button key={value} type="button" role="radio" aria-checked={filters.status === value}
                onClick={() => update({ status: value })}
                className={cn(
                  "rounded-lg px-3 py-1.5 text-sm font-medium whitespace-nowrap text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring",
                  filters.status === value && "bg-surface text-foreground shadow-card",
                )}>
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center justify-between gap-3 text-sm text-muted-foreground" aria-live="polite">
          <span>{list.isPending ? "Carregando…" : `${total} ${total === 1 ? "cliente" : "clientes"}`}</span>
          {hasFilters ? (
            <Button variant="ghost" size="sm" onClick={() => { setSearchText(""); update({ ...EMPTY_CLIENT_FILTERS }); }}>
              <X /> Limpar filtros
            </Button>
          ) : null}
        </div>

        {list.isPending ? (
          <div className="flex flex-col gap-2" aria-busy="true" aria-label="Carregando clientes">
            {Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-14 rounded-xl" />)}
          </div>
        ) : list.error && !list.data ? (
          <ErrorState title="Não foi possível carregar os clientes" description={list.error.message}>
            <Button variant="secondary" onClick={() => list.refetch()}>Tentar de novo</Button>
          </ErrorState>
        ) : rows.length === 0 ? (
          hasFilters ? (
            <EmptyState icon={Search} title="Nenhum cliente encontrado" description="Revise a pesquisa ou limpe os filtros." />
          ) : (
            <EmptyState icon={Users} title="Nenhum cliente cadastrado"
              description="Cadastre o primeiro cliente. Clientes criados pelo funil também aparecem aqui.">
              <Button onClick={() => setCreating(true)}><Plus /> Cadastrar o primeiro</Button>
            </EmptyState>
          )
        ) : (
          <>
            <ClientsTable rows={rows} sourcesById={sourcesById} />
            <ClientCards rows={rows} />
            {pages > 1 ? (
              <nav aria-label="Paginação" className="flex items-center justify-end gap-2">
                <span className="mr-2 text-sm text-muted-foreground">Página {filters.page + 1} de {pages}</span>
                <Button variant="secondary" size="sm" disabled={filters.page === 0} onClick={() => update({ page: filters.page - 1 })}>
                  <ChevronLeft /> Anterior
                </Button>
                <Button variant="secondary" size="sm" disabled={filters.page + 1 >= pages} onClick={() => update({ page: filters.page + 1 })}>
                  Próxima <ChevronRight />
                </Button>
              </nav>
            ) : null}
          </>
        )}
      </section>

      <ClientFormDialog open={creating} onOpenChange={setCreating} onSaved={(c) => navigate(`/clientes/${c.id}`)} />
    </div>
    </StaleData>
  );
}

function TypeIcon({ type }: { type: ClientListItem["client_type"] }) {
  const Icon = type === "pj" ? Building2 : UserRound;
  return <Icon role="img" className="size-4 shrink-0 text-muted-foreground" aria-label={CLIENT_TYPE_LABEL[type]} />;
}

function ClientsTable({ rows, sourcesById }: { rows: ClientListItem[]; sourcesById: Map<string, string> }) {
  const back = useLocation().search;
  return (
    <div className="hidden md:block">
      <Table aria-label="Clientes">
        <TableHeader>
          <TableRow>
            <TableHead>Cliente</TableHead>
            <TableHead>CPF/CNPJ</TableHead>
            <TableHead>Contato</TableHead>
            <TableHead>Cidade</TableHead>
            <TableHead>Origem</TableHead>
            <TableHead className="text-right">Oportunidades</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((c) => (
            <TableRow key={c.id} className="relative">
              <TableCell>
                <Link to={`/clientes/${c.id}`} state={{ back }}
                  className="flex items-center gap-2 font-medium outline-none after:absolute after:inset-0 focus-visible:underline">
                  <TypeIcon type={c.client_type} />
                  <span className="truncate">{c.name}</span>
                </Link>
              </TableCell>
              <TableCell className="tabular-nums text-muted-foreground">{c.document ? formatDocument(c.document) : "—"}</TableCell>
              <TableCell className="text-muted-foreground">
                <div className="flex flex-col">
                  <span className="tabular-nums">{c.phone || c.whatsapp ? formatPhone(c.phone || c.whatsapp) : "—"}</span>
                  {c.email ? <span className="truncate text-xs">{c.email}</span> : null}
                </div>
              </TableCell>
              <TableCell className="text-muted-foreground">{[c.city, c.state].filter(Boolean).join("/") || "—"}</TableCell>
              <TableCell className="text-muted-foreground">{c.lead_source_id ? sourcesById.get(c.lead_source_id) ?? "—" : "—"}</TableCell>
              <TableCell className="text-right">
                <Badge variant={c.opportunity_count > 0 ? "highlight" : "neutral"}>{c.opportunity_count}</Badge>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

function ClientCards({ rows }: { rows: ClientListItem[] }) {
  const back = useLocation().search;
  return (
    <ul className="flex flex-col gap-2 md:hidden" aria-label="Clientes">
      {rows.map((c) => (
        <li key={c.id}>
          <Link to={`/clientes/${c.id}`} state={{ back }}
            className="flex flex-col gap-1 rounded-xl border border-border/70 bg-surface p-4 shadow-card outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <span className="flex items-center justify-between gap-2">
              <span className="flex min-w-0 items-center gap-2 font-medium"><TypeIcon type={c.client_type} /><span className="truncate">{c.name}</span></span>
              <Badge variant={c.opportunity_count > 0 ? "highlight" : "neutral"}>{c.opportunity_count} oport.</Badge>
            </span>
            <span className="flex flex-wrap gap-x-3 text-sm text-muted-foreground">
              {c.phone || c.whatsapp ? <span className="inline-flex items-center gap-1"><Phone className="size-3.5" aria-hidden />{formatPhone(c.phone || c.whatsapp)}</span> : null}
              {c.city ? <span>{[c.city, c.state].filter(Boolean).join("/")}</span> : null}
              {c.document ? <span className="tabular-nums">{formatDocument(c.document)}</span> : null}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
