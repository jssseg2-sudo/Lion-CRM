import { Eye, KeyRound, Plus, UserCog } from "lucide-react";
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { EmptyState, ErrorState, Skeleton } from "@/components/feedback/states";
import { StaleData, StaleNotice } from "@/components/feedback/stale-data";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useAuth } from "@/core/auth/auth-provider";
import { useCompany } from "@/core/auth/company-context";
import { cn } from "@/lib/utils";
import { EditMemberDialog } from "../components/edit-member-dialog";
import { MemberStatusDialog } from "../components/member-status-dialog";
import { MembersSummary } from "../components/members-summary";
import { NewMemberDialog } from "../components/new-member-dialog";
import { ResetPasswordDialog } from "../components/reset-password-dialog";
import {
  LAST_ADMIN_MESSAGE, canConfigureFunnel, canManageMembers, memberDisplayName, roleLabel, summarizeMembers, wouldRemoveLastAdmin,
} from "../domain/members";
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
  const canManage = canManageMembers(current.commercial_role);
  const members = useMembers();
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<CompanyMember | null>(null);
  const [toggling, setToggling] = useState<CompanyMember | null>(null);
  const [resetting, setResetting] = useState<CompanyMember | null>(null);

  const list = useMemo(() => sortMembers(members.data ?? []), [members.data]);
  const summary = useMemo(() => summarizeMembers(list), [list]);
  const lastAdminId = useMemo(() => list.find((m) => wouldRemoveLastAdmin(list, m.user_id))?.user_id ?? null, [list]);
  // O diálogo abre com a versão mais recente do membro (a lista atualiza depois de salvar).
  const fresh = (m: CompanyMember | null) => (m ? list.find((x) => x.user_id === m.user_id) ?? m : null);

  const rows = { list, meId: user?.id, canManage, lastAdminId, onEdit: setEditing, onToggle: setToggling, onReset: setResetting };

  return (
    <StaleData error={members.data ? members.error : null} onRetry={() => members.refetch()}>
    <div className="flex flex-col gap-6">
      <StaleNotice />
      <section className="animate-rise flex flex-col gap-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="font-heading text-xl font-semibold">Equipe comercial</h2>
            <p className="text-sm text-muted-foreground">Quem usa o CRM da {current.company_name} e com qual cargo.</p>
          </div>
          {canManage ? <Button variant="accent" className="max-sm:h-11" onClick={() => setAdding(true)}><Plus /> Novo membro</Button> : null}
        </div>
        {members.data ? <MembersSummary summary={summary} /> : null}
        {!canManage ? (
          <p role="note" className="flex items-start gap-2 rounded-xl border border-border/70 bg-muted/50 px-4 py-2.5 text-sm text-muted-foreground">
            <Eye className="mt-0.5 size-4 shrink-0" aria-hidden />
            Você está vendo a equipe em modo leitura. Só gerentes e administradores incluem ou alteram membros.
          </p>
        ) : null}
        {canConfigureFunnel(current.commercial_role) ? (
          <p className="text-sm text-muted-foreground">
            Ajustes do funil (dias para “parada” e propostas pendentes) ficam em{" "}
            <Link to="/configuracoes/fluxos/regras" className="font-medium text-primary underline-offset-4 hover:underline dark:text-accent">Regras do funil</Link>.
          </p>
        ) : null}
        {summary.noAccess > 0 && canManage ? (
          <p role="status" className="rounded-xl border border-warning/40 bg-warning/8 px-4 py-2.5 text-sm text-warning">
            {summary.noAccess} {summary.noAccess === 1 ? "membro ativo está" : "membros ativos estão"} com a conta bloqueada no cadastro de usuários e sem entrar no CRM.
          </p>
        ) : null}
      </section>

      <section className="animate-rise flex flex-col gap-3 [animation-delay:80ms]">
        {members.isPending ? (
          <div className="flex flex-col gap-2" aria-busy="true" aria-label="Carregando membros">
            {Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-16 rounded-xl" />)}
          </div>
        ) : members.error && !members.data ? (
          <ErrorState title="Não foi possível carregar os membros" description={members.error.message}>
            <Button variant="secondary" onClick={() => members.refetch()}>Tentar de novo</Button>
          </ErrorState>
        ) : list.length === 0 ? (
          <EmptyState icon={UserCog} title="Nenhum membro ainda"
            description={canManage ? "Cadastre as pessoas que vão usar o CRM." : "Peça a um gerente ou administrador para incluir a equipe."}>
            {canManage ? <Button onClick={() => setAdding(true)}><Plus /> Cadastrar o primeiro</Button> : null}
          </EmptyState>
        ) : (
          <>
            <MembersTable {...rows} />
            <MembersCards {...rows} />
          </>
        )}
      </section>

      {adding ? <NewMemberDialog onClose={() => setAdding(false)} /> : null}
      <EditMemberDialog member={fresh(editing)} lastAdmin={editing?.user_id === lastAdminId} onClose={() => setEditing(null)} />
      <MemberStatusDialog member={fresh(toggling)} onClose={() => setToggling(null)} />
      {resetting ? <ResetPasswordDialog member={resetting} onClose={() => setResetting(null)} /> : null}
    </div>
    </StaleData>
  );
}

type Handlers = {
  onEdit: (m: CompanyMember) => void;
  onToggle: (m: CompanyMember) => void;
  onReset: (m: CompanyMember) => void;
};

type RowProps = Handlers & {
  list: CompanyMember[];
  meId: string | undefined;
  canManage: boolean;
  lastAdminId: string | null;
};

function RoleBadge({ m }: { m: CompanyMember }) {
  return <Badge variant={m.commercial_role === "admin" ? "primary" : "neutral"}>{roleLabel(m.commercial_role)}</Badge>;
}

function StatusBadges({ m }: { m: CompanyMember }) {
  return (
    <span className="flex flex-wrap items-center gap-1.5">
      <Badge variant={m.is_active ? "success" : "neutral"}>{m.is_active ? "Ativo" : "Inativo"}</Badge>
      {m.is_active && !m.has_access ? <Badge variant="warning">Conta bloqueada</Badge> : null}
      {m.is_active && m.must_change_password ? <Badge variant="highlight">Aguarda 1º acesso</Badge> : null}
    </span>
  );
}

function Identity({ m, meId, lastAdmin }: { m: CompanyMember; meId: string | undefined; lastAdmin: boolean }) {
  const name = memberDisplayName(m);
  const isMe = m.user_id === meId;
  // Conta que também é do Lion Systems: o CRM não gera senha para ela.
  const lionPassword = m.can_manage && m.is_active && !isMe && !m.can_reset_password;
  return (
    <span className="flex min-w-0 items-center gap-3">
      <Avatar name={name} className={cn(!m.is_active && "opacity-60")} />
      <span className="flex min-w-0 flex-col">
        <span className="flex items-center gap-2">
          <span className="truncate font-medium">{name}</span>
          {isMe ? <Badge variant="highlight">Você</Badge> : null}
        </span>
        {m.email ? <span className="truncate text-xs text-muted-foreground">{m.email}</span> : null}
        {lionPassword ? <span className="text-xs text-muted-foreground">Senha trocada pelo Lion Systems</span> : null}
        {m.can_manage && lastAdmin ? <span className="text-xs text-warning" id={`last-admin-${m.user_id}`}>{LAST_ADMIN_MESSAGE}</span> : null}
      </span>
    </span>
  );
}

function Actions({ m, lastAdmin, onEdit, onToggle, onReset, className }: Handlers & {
  m: CompanyMember; lastAdmin: boolean; className?: string;
}) {
  if (!m.can_manage) return <span className="text-xs text-muted-foreground">Só o administrador altera</span>;
  const name = memberDisplayName(m);
  const blocked = lastAdmin && m.is_active;
  const touch = "max-xl:h-11";
  return (
    <span className={cn("grid grid-cols-2 gap-2 xl:flex", className)}>
      <Button variant="secondary" size="sm" className={touch} onClick={() => onEdit(m)} aria-label={`Editar ${name}`}>Editar</Button>
      {m.is_active ? (
        <Button variant="ghost" size="sm" className={cn(touch, "text-danger hover:bg-danger/10")} disabled={blocked}
          aria-describedby={blocked ? `last-admin-${m.user_id}` : undefined}
          title={blocked ? LAST_ADMIN_MESSAGE : undefined}
          onClick={() => onToggle(m)} aria-label={`Desativar ${name}`}>
          Desativar
        </Button>
      ) : (
        <Button variant="secondary" size="sm" className={touch} onClick={() => onToggle(m)} aria-label={`Reativar ${name}`}>Reativar</Button>
      )}
      {m.can_reset_password ? (
        <Button variant="secondary" size="sm" className={cn(touch, "col-span-2")} onClick={() => onReset(m)}
          aria-label={`Gerar nova senha provisória para ${name}`} title="Gerar nova senha provisória">
          <KeyRound />
          <span className="xl:hidden">Gerar nova senha provisória</span>
          <span className="hidden xl:inline">Nova senha</span>
        </Button>
      ) : null}
    </span>
  );
}

function MembersTable({ list, meId, canManage, lastAdminId, ...handlers }: RowProps) {
  return (
    <div className="hidden xl:block">
      <Table aria-label="Membros">
        <TableHeader>
          <TableRow>
            <TableHead>Membro</TableHead>
            <TableHead>Cargo comercial</TableHead>
            <TableHead>Cargo/função</TableHead>
            <TableHead>Situação</TableHead>
            {canManage ? <TableHead className="text-right">Ações</TableHead> : null}
          </TableRow>
        </TableHeader>
        <TableBody>
          {list.map((m) => (
            <TableRow key={m.user_id} className={cn(!m.is_active && "text-muted-foreground")}>
              <TableCell className="max-w-72"><Identity m={m} meId={meId} lastAdmin={m.user_id === lastAdminId} /></TableCell>
              <TableCell><RoleBadge m={m} /></TableCell>
              <TableCell className="text-muted-foreground">{m.job_title || "—"}</TableCell>
              <TableCell><StatusBadges m={m} /></TableCell>
              {canManage ? (
                <TableCell className="text-right">
                  <Actions m={m} lastAdmin={m.user_id === lastAdminId} {...handlers} className="justify-end" />
                </TableCell>
              ) : null}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

function MembersCards({ list, meId, canManage, lastAdminId, ...handlers }: RowProps) {
  return (
    <ul className="grid gap-2 md:grid-cols-2 xl:hidden" aria-label="Membros">
      {list.map((m) => (
        <li key={m.user_id}
          className={cn("flex min-w-0 flex-col gap-3 rounded-xl border border-border/70 bg-surface p-4 shadow-card", !m.is_active && "bg-surface/70")}>
          <Identity m={m} meId={meId} lastAdmin={m.user_id === lastAdminId} />
          <span className="flex flex-wrap items-center gap-1.5">
            <RoleBadge m={m} />
            <StatusBadges m={m} />
          </span>
          {m.job_title ? <span className="text-sm text-muted-foreground">{m.job_title}</span> : null}
          {canManage ? <Actions m={m} lastAdmin={m.user_id === lastAdminId} {...handlers} className="mt-auto" /> : null}
        </li>
      ))}
    </ul>
  );
}
