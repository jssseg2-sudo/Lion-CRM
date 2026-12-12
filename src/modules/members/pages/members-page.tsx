import { Eye, Plus, UserCog } from "lucide-react";
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { EmptyState, ErrorState, Skeleton } from "@/components/feedback/states";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useAuth } from "@/core/auth/auth-provider";
import { useCompany } from "@/core/auth/company-context";
import { cn } from "@/lib/utils";
import { AddMemberDialog } from "../components/add-member-dialog";
import { EditMemberDialog } from "../components/edit-member-dialog";
import { MemberStatusDialog } from "../components/member-status-dialog";
import { MembersSummary } from "../components/members-summary";
import { LAST_ADMIN_MESSAGE, memberDisplayName, roleLabel, summarizeMembers, wouldRemoveLastAdmin } from "../domain/members";
import { useMembers } from "../hooks/use-members";
import type { CompanyMember } from "../types";

/** Ativos primeiro, depois inativos; dentro de cada grupo, em ordem alfabética. */
function sortMembers(list: CompanyMember[]) {
  return [...list].sort((a, b) =>
    Number(b.is_active) - Number(a.is_active) || memberDisplayName(a).localeCompare(memberDisplayName(b), "pt-BR"));
}

export function MembersPage() {
  const { user } = useAuth();
  const { current } = useCompany();
  const isAdmin = current.commercial_role === "admin";
  const members = useMembers();
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<CompanyMember | null>(null);
  const [toggling, setToggling] = useState<CompanyMember | null>(null);

  const list = useMemo(() => sortMembers(members.data ?? []), [members.data]);
  const summary = useMemo(() => summarizeMembers(list), [list]);
  const lastAdminId = useMemo(() => list.find((m) => wouldRemoveLastAdmin(list, m.user_id))?.user_id ?? null, [list]);
  // O diálogo abre com a versão mais recente do membro (a lista atualiza depois de salvar).
  const fresh = (m: CompanyMember | null) => (m ? list.find((x) => x.user_id === m.user_id) ?? m : null);

  const actions = { isAdmin, lastAdminId, onEdit: setEditing, onToggle: setToggling };

  return (
    <div className="flex flex-col gap-6">
      <section className="animate-rise flex flex-col gap-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="font-heading text-xl font-semibold">Equipe comercial</h2>
            <p className="text-sm text-muted-foreground">Quem usa o CRM da {current.company_name} e com qual cargo.</p>
          </div>
          {isAdmin ? <Button variant="accent" onClick={() => setAdding(true)}><Plus /> Incluir membro</Button> : null}
        </div>
        {members.data ? <MembersSummary summary={summary} /> : null}
        {isAdmin ? (
          <p className="text-sm text-muted-foreground">
            Ajustes do funil (dias para “parada” e propostas pendentes) ficam em{" "}
            <Link to="/funil/configuracoes" className="font-medium text-primary underline-offset-4 hover:underline dark:text-accent">Regras do funil</Link>.
          </p>
        ) : (
          <p role="note" className="flex items-start gap-2 rounded-xl border border-border/70 bg-muted/50 px-4 py-2.5 text-sm text-muted-foreground">
            <Eye className="mt-0.5 size-4 shrink-0" aria-hidden />
            Você está vendo a equipe em modo leitura. Só administradores incluem ou alteram membros.
          </p>
        )}
        {summary.noAccess > 0 && isAdmin ? (
          <p role="status" className="rounded-xl border border-warning/40 bg-warning/8 px-4 py-2.5 text-sm text-warning">
            {summary.noAccess} {summary.noAccess === 1 ? "membro ativo está" : "membros ativos estão"} sem vínculo no Lion Systems e não conseguem entrar no CRM. Desative ou peça para regularizar o acesso.
          </p>
        ) : null}
      </section>

      <section className="animate-rise flex flex-col gap-3 [animation-delay:80ms]">
        {members.isPending ? (
          <div className="flex flex-col gap-2" aria-busy="true" aria-label="Carregando membros">
            {Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-16 rounded-xl" />)}
          </div>
        ) : members.error ? (
          <ErrorState title="Não foi possível carregar os membros" description={members.error.message}>
            <Button variant="secondary" onClick={() => members.refetch()}>Tentar de novo</Button>
          </ErrorState>
        ) : list.length === 0 ? (
          <EmptyState icon={UserCog} title="Nenhum membro ainda"
            description={isAdmin ? "Inclua as pessoas que vão usar o CRM. Elas precisam ter acesso à empresa no Lion Systems." : "Peça a um administrador para incluir a equipe."}>
            {isAdmin ? <Button onClick={() => setAdding(true)}><Plus /> Incluir o primeiro</Button> : null}
          </EmptyState>
        ) : (
          <>
            <MembersTable list={list} meId={user?.id} {...actions} />
            <MembersCards list={list} meId={user?.id} {...actions} />
          </>
        )}
      </section>

      <AddMemberDialog open={adding} onOpenChange={setAdding} />
      <EditMemberDialog member={fresh(editing)} lastAdmin={editing?.user_id === lastAdminId} onClose={() => setEditing(null)} />
      <MemberStatusDialog member={fresh(toggling)} onClose={() => setToggling(null)} />
    </div>
  );
}

type RowProps = {
  list: CompanyMember[];
  meId: string | undefined;
  isAdmin: boolean;
  lastAdminId: string | null;
  onEdit: (m: CompanyMember) => void;
  onToggle: (m: CompanyMember) => void;
};

function StatusBadges({ m }: { m: CompanyMember }) {
  return (
    <span className="flex flex-wrap items-center gap-1.5">
      <Badge variant={m.is_active ? "success" : "neutral"}>{m.is_active ? "Ativo" : "Inativo"}</Badge>
      {m.is_active && !m.has_access ? (
        <Badge variant="warning" title="A pessoa perdeu o vínculo com a empresa no Lion Systems e não consegue entrar no CRM.">
          Sem vínculo no Lion Systems
        </Badge>
      ) : null}
    </span>
  );
}

function Identity({ m, isMe, lastAdmin, isAdmin }: { m: CompanyMember; isMe: boolean; lastAdmin: boolean; isAdmin: boolean }) {
  const name = memberDisplayName(m);
  return (
    <span className="flex min-w-0 items-center gap-3">
      <Avatar name={name} className={cn(!m.is_active && "opacity-60")} />
      <span className="flex min-w-0 flex-col">
        <span className="flex items-center gap-2">
          <span className="truncate font-medium">{name}</span>
          {isMe ? <Badge variant="highlight">Você</Badge> : null}
        </span>
        {isAdmin && m.email ? <span className="truncate text-xs text-muted-foreground">{m.email}</span> : null}
        {isAdmin && lastAdmin ? <span className="text-xs text-warning" id={`last-admin-${m.user_id}`}>{LAST_ADMIN_MESSAGE}</span> : null}
      </span>
    </span>
  );
}

function Actions({ m, lastAdmin, onEdit, onToggle, className }: {
  m: CompanyMember; lastAdmin: boolean; onEdit: (m: CompanyMember) => void; onToggle: (m: CompanyMember) => void; className?: string;
}) {
  const name = memberDisplayName(m);
  const blocked = lastAdmin && m.is_active;
  return (
    <span className={cn("flex gap-2", className)}>
      <Button variant="secondary" size="sm" className="max-md:h-10 max-md:flex-1" onClick={() => onEdit(m)} aria-label={`Editar ${name}`}>Editar</Button>
      {m.is_active ? (
        <Button variant="ghost" size="sm" className="text-danger hover:bg-danger/10 max-md:h-10 max-md:flex-1" disabled={blocked}
          aria-describedby={blocked ? `last-admin-${m.user_id}` : undefined}
          title={blocked ? LAST_ADMIN_MESSAGE : undefined}
          onClick={() => onToggle(m)} aria-label={`Desativar ${name}`}>
          Desativar
        </Button>
      ) : (
        <Button variant="secondary" size="sm" className="max-md:h-10 max-md:flex-1" onClick={() => onToggle(m)} aria-label={`Reativar ${name}`}>Reativar</Button>
      )}
    </span>
  );
}

function MembersTable({ list, meId, isAdmin, lastAdminId, onEdit, onToggle }: RowProps) {
  return (
    <div className="hidden md:block">
      <Table aria-label="Membros">
        <TableHeader>
          <TableRow>
            <TableHead>Membro</TableHead>
            <TableHead>Cargo comercial</TableHead>
            <TableHead>Cargo</TableHead>
            <TableHead>Situação</TableHead>
            {isAdmin ? <TableHead className="text-right">Ações</TableHead> : null}
          </TableRow>
        </TableHeader>
        <TableBody>
          {list.map((m) => (
            <TableRow key={m.user_id} className={cn(!m.is_active && "text-muted-foreground")}>
              <TableCell className="max-w-80"><Identity m={m} isMe={m.user_id === meId} lastAdmin={m.user_id === lastAdminId} isAdmin={isAdmin} /></TableCell>
              <TableCell><Badge variant={m.commercial_role === "admin" ? "primary" : "neutral"}>{roleLabel(m.commercial_role)}</Badge></TableCell>
              <TableCell className="text-muted-foreground">{m.job_title || "—"}</TableCell>
              <TableCell><StatusBadges m={m} /></TableCell>
              {isAdmin ? (
                <TableCell className="text-right">
                  <Actions m={m} lastAdmin={m.user_id === lastAdminId} onEdit={onEdit} onToggle={onToggle} className="justify-end" />
                </TableCell>
              ) : null}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

function MembersCards({ list, meId, isAdmin, lastAdminId, onEdit, onToggle }: RowProps) {
  return (
    <ul className="flex flex-col gap-2 md:hidden" aria-label="Membros">
      {list.map((m) => (
        <li key={m.user_id}
          className={cn("flex flex-col gap-3 rounded-xl border border-border/70 bg-surface p-4 shadow-card", !m.is_active && "bg-surface/70")}>
          <Identity m={m} isMe={m.user_id === meId} lastAdmin={m.user_id === lastAdminId} isAdmin={isAdmin} />
          <span className="flex flex-wrap items-center gap-1.5">
            <Badge variant={m.commercial_role === "admin" ? "primary" : "neutral"}>{roleLabel(m.commercial_role)}</Badge>
            <StatusBadges m={m} />
          </span>
          {m.job_title ? <span className="text-sm text-muted-foreground">{m.job_title}</span> : null}
          {isAdmin ? <Actions m={m} lastAdmin={m.user_id === lastAdminId} onEdit={onEdit} onToggle={onToggle} /> : null}
        </li>
      ))}
    </ul>
  );
}
