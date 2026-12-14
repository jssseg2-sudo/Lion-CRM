/** Formatos devolvidos por crm.report_overview (migrations 017 e 019). */

export type ReportQuery = {
  companyId: string;
  /** Período em dias de Fortaleza ("YYYY-MM-DD"), início e fim inclusive. */
  from: string;
  to: string;
  /** Filtros: vazio ou ausente = todos. Etapa é a etapa atual do negócio. */
  ownerId?: string | null;
  sourceId?: string | null;
  stageId?: string | null;
  /** Funil dos números e dos CSV de negócios e atividades. Vazio ou ausente = "Vendas". */
  pipelineId?: string | null;
};

export type ReportSeller = {
  /** null = negócios e atividades sem responsável. */
  user_id: string | null;
  full_name: string | null;
  new_count: number;
  won_count: number;
  won_value: number;
  lost_count: number;
  /** ganhos ÷ (ganhos + perdidos), de 0 a 1; null sem nenhum dos dois. */
  conversion_rate: number | null;
  overdue_count: number;
};

export type ReportLossReason = { reason: string; lost_count: number; lost_value: number };

export type Report = {
  period: { from: string; to: string };
  /** Números de agora: não dependem do período. */
  now: {
    open_count: number;
    open_value: number;
    proposal_count: number;
    stalled_count: number;
    stalled_days: number;
    overdue_count: number;
  };
  in_period: {
    new_count: number;
    won_count: number;
    won_value: number;
    lost_count: number;
    conversion_rate: number | null;
    done_count: number;
  };
  /** Vendedor recebe só a própria linha. */
  sellers: ReportSeller[];
  loss_reasons: ReportLossReason[];
};
