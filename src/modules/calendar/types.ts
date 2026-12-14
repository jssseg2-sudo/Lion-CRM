/** Tipos do módulo Calendário. */
import type { ActivityType } from "../../core/shared/activities.ts";

/** Uma atividade pronta para a tela: já vem com os nomes, sem consulta extra por item. */
export type CalendarActivity = {
  id: string;
  activity_type: ActivityType;
  title: string;
  description: string | null;
  /** ISO 8601. Para saber o dia na tela, use fortalezaDay(due_at). */
  due_at: string;
  completed_at: string | null;
  owner_id: string | null;
  /** null = sem responsável (ou pessoa sem nome cadastrado). */
  owner_name: string | null;
  opportunity_id: string | null;
  /** Os nomes vêm null quando o banco não deixa esta pessoa ver o cadastro. */
  opportunity_title: string | null;
  /** Funil do card da atividade; null sem card (ou sem acesso a ele). */
  pipeline_name: string | null;
  client_id: string | null;
  client_name: string | null;
};

export type CalendarQuery = {
  companyId: string;
  /** Primeiro e último dia do período ("YYYY-MM-DD", datas de Fortaleza, os dois incluídos). */
  from: string;
  to: string;
  /** Filtro de vendedor (gestor/admin). Vendedor só recebe as próprias, com ou sem filtro. */
  ownerId?: string | null;
};

export type ActivityEdit = {
  title?: string;
  type?: ActivityType;
  /** "" ou null apagam a descrição; sem o campo, ela fica como está. */
  description?: string | null;
};

/** Atrasadas anteriores a um dia: `before` é "YYYY-MM-DD" de Fortaleza, não incluído. */
export type OverdueQuery = { companyId: string; before: string; ownerId?: string | null };

/** Nova atividade: pelo menos um entre `opportunityId` e `clientId`. `dueAt` é ISO com fuso. */
export type NewCalendarActivity = {
  companyId: string;
  opportunityId?: string | null;
  clientId?: string | null;
  type: ActivityType;
  title: string;
  description?: string | null;
  dueAt: string;
  ownerId?: string | null;
};
