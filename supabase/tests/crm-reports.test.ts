/**
 * Fase 07a (Relatórios): cada número das funções crm.report_* bate com um SQL
 * de conferência escrito à mão (que não usa as funções), e o vendedor só soma
 * o que é dele.
 *
 * Período fixo: novembro/2026 em Fortaleza = 01/11 03:00 UTC até 01/12 03:00 UTC.
 * As datas de criação, ganho e perda são gravadas com os gatilhos desligados,
 * porque no uso normal quem as preenche é o banco.
 */
import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import type { PGlite } from "@electric-sql/pglite";
import type { Report } from "../../src/modules/reports/types.ts";
import { applyCrmMigrations, asUser, createBaseDb, errorOf } from "./helpers/db.ts";

const A = "aaaaaaaa-0000-4000-8000-000000000001";
const B = "bbbbbbbb-0000-4000-8000-000000000002";
const U = {
  alice: "00000000-0000-4000-8000-00000000a11c", // admin da A
  marta: "00000000-0000-4000-8000-0000000a1700", // gerente da A
  sara: "00000000-0000-4000-8000-00000005a1a0",  // supervisora da A
  bruno: "00000000-0000-4000-8000-0000000b0b00", // vendedor da A
  beto: "00000000-0000-4000-8000-0000000be700",  // vendedor da A
  bia: "00000000-0000-4000-8000-00000000b1a0",   // vendedora da A, sem nada
  carla: "00000000-0000-4000-8000-0000000ca71a", // admin da B
  nina: "00000000-0000-4000-8000-000000000111",  // sem empresa
} as const;
type User = keyof typeof U;

const FROM = "2026-11-01";
const TO = "2026-11-30";
/** O mesmo período escrito à mão, em UTC, só para o SQL de conferência. */
const START = "2026-11-01 03:00:00+00";
const END = "2026-12-01 03:00:00+00";

let db: PGlite;
const as = <T>(user: User, fn: () => Promise<T>) => asUser(db, { sub: U[user] }, fn);
const rows = async <T = Record<string, unknown>>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows;
const one = async <T = Record<string, unknown>>(sql: string, params: unknown[] = []) => (await rows<T>(sql, params))[0];

const stages: Record<string, string> = {};
const sources: Record<string, string> = {};

type Filters = { owner?: string | null; source?: string | null; stage?: string | null; from?: string; to?: string; company?: string };

const overview = (user: User, f: Filters = {}) => as(user, async () => (await one<{ r: Report }>(
  "select crm.report_overview($1, $2, $3, $4, $5, $6) as r",
  [f.company ?? A, f.from ?? FROM, f.to ?? TO, f.owner ?? null, f.source ?? null, f.stage ?? null])).r);

/**
 * SQL de conferência: roda sem RLS (superusuário), com o responsável escrito à
 * mão. owner null = a empresa toda.
 */
async function check(owner: string | null) {
  const o = `from crm.opportunities o join crm.pipeline_stages s on s.id = o.stage_id
             where o.company_id = '${A}' and o.archived_at is null and ($1::uuid is null or o.owner_id = $1)`;
  const a = `from crm.activities a
             where a.company_id = '${A}' and ($1::uuid is null or a.owner_id = $1)
               and not exists (select 1 from crm.opportunities x where x.id = a.opportunity_id and x.archived_at is not null)
               and not exists (select 1 from crm.clients x where x.id = a.client_id and x.archived_at is not null)`;
  const n = async (select: string, from: string, where = "true") =>
    Number((await one<{ v: string }>(`select ${select} as v ${from} and ${where}`, [owner])).v);
  const count = (from: string, where: string) => n("count(*)", from, where);
  const sum = (where: string) => n("coalesce(sum(o.estimated_value), 0)", o, where);
  const inPeriod = (column: string) => `${column} >= '${START}' and ${column} < '${END}'`;

  const won = await count(o, `s.stage_type = 'won' and ${inPeriod("o.won_at")}`);
  const lost = await count(o, `s.stage_type = 'lost' and ${inPeriod("o.lost_at")}`);
  return {
    now: {
      open_count: await count(o, "s.stage_type = 'open'"),
      open_value: await sum("s.stage_type = 'open'"),
      proposal_count: await count(o, "s.stage_key in ('proposal_drafting', 'proposal_sent')"),
      stalled_count: await count(o, "s.stage_type = 'open' and now() - o.last_movement_at >= interval '168 hours'"),
      stalled_days: 7,
      overdue_count: await count(a, "a.completed_at is null and a.due_at < now()"),
    },
    in_period: {
      new_count: await count(o, inPeriod("o.created_at")),
      won_count: won,
      won_value: await sum(`s.stage_type = 'won' and ${inPeriod("o.won_at")}`),
      lost_count: lost,
      conversion_rate: won + lost ? Number((won / (won + lost)).toFixed(4)) : null,
      done_count: await count(a, inPeriod("a.completed_at")),
    },
  };
}

async function deal(owner: string | null, stage: string, value: number | null, extra: {
  company?: string; created?: string; won?: string; lost?: string; reason?: string; idle?: string;
  source?: string; archived?: boolean;
} = {}) {
  const company = extra.company ?? A;
  const client = (await one<{ id: string }>(
    `insert into crm.clients (company_id, name, client_type, created_by) values ($1, 'Cliente', 'pf', $2) returning id`,
    [company, owner])).id;
  const stageId = (await one<{ id: string }>(
    "select id from crm.pipeline_stages where company_id = $1 and stage_key = $2", [company, stage])).id;
  const id = (await one<{ id: string }>(
    `insert into crm.opportunities (company_id, client_id, pipeline_id, stage_id, owner_id, title, estimated_value, lead_source_id,
       created_at, won_at, lost_at, lost_reason, last_movement_at, archived_at)
     values ($1, $2, (select pipeline_id from crm.pipeline_stages where id = $3), $3, $4, 'Obra', $5, $6, $7, $8, $9, $10,
       now() - $11::interval, $12) returning id`,
    [company, client, stageId, owner, value, extra.source ?? null, extra.created ?? "2026-10-05T12:00:00-03:00",
      extra.won ?? null, extra.lost ?? null, extra.reason ?? null, extra.idle ?? "1 hour",
      extra.archived ? "2026-12-01T12:00:00Z" : null])).id;
  return { id, client };
}

async function task(owner: string, target: { id?: string; client: string }, due: string, done: string | null = null) {
  await db.query(
    `insert into crm.activities (company_id, opportunity_id, client_id, activity_type, title, due_at, completed_at, owner_id, created_by,
       pipeline_id)
     values ($1, $2, $3, 'call', 'Tarefa', $4, $5, $6, $6, (select pipeline_id from crm.opportunities where id = $2))`,
    [A, target.id ?? null, target.client, due, done, owner]);
}

const TABLES = ["clients", "opportunities", "activities", "card_passages"];
const triggers = (action: "enable" | "disable") =>
  db.exec(TABLES.map((t) => `alter table crm.${t} ${action} trigger user;`).join("\n"));

before(async () => {
  db = await createBaseDb();
  await applyCrmMigrations(db);
  await db.exec(`insert into public.companies (id, name) values ('${A}', 'Empresa A'), ('${B}', 'Empresa B')`);
  for (const [name, id] of Object.entries(U)) {
    await db.query("insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)",
      [id, `${name}@teste.local`, JSON.stringify({ full_name: name })]);
  }
  for (const [company, user, role] of [
    [A, "alice", "admin"], [A, "marta", "manager"], [A, "sara", "supervisor"],
    [A, "bruno", "seller"], [A, "beto", "seller"], [A, "bia", "seller"], [B, "carla", "admin"],
  ] as const) {
    await db.query("insert into crm.members (company_id, user_id, commercial_role) values ($1, $2, $3)", [company, U[user], role]);
  }
  await db.query("select crm.setup_company_defaults($1)", [A]);
  await db.query("select crm.setup_company_defaults($1)", [B]);
  for (const s of await rows<{ stage_key: string; id: string }>("select stage_key, id from crm.pipeline_stages where company_id = $1", [A])) {
    stages[s.stage_key] = s.id;
  }
  for (const s of await rows<{ name: string; id: string }>("select name, id from crm.lead_sources where company_id = $1", [A])) {
    sources[s.name] = s.id;
  }

  await triggers("disable");
  const { bruno, beto, carla } = U;
  const indicacao = sources["Indicação"];
  // Bruno.
  const parado = await deal(bruno, "first_contact", 1000, { created: "2026-11-10T12:00:00-03:00", idle: "10 days", source: indicacao });
  await deal(bruno, "proposal_sent", 2000.5, { idle: "6 days 23 hours" });
  await deal(bruno, "won", 5000, { created: "2026-11-02T12:00:00-03:00", won: "2026-11-30T23:59:59-03:00", source: indicacao });
  await deal(bruno, "won", 700, { won: "2026-12-01T00:00:00-03:00" });
  await deal(bruno, "lost", 300, { lost: "2026-11-15T12:00:00-03:00", reason: "preco   ALTO" });
  await deal(bruno, "lost", 400, { lost: "2026-11-20T12:00:00-03:00", reason: "Preco alto" });
  const arquivada = await deal(bruno, "won", 99999, { created: "2026-11-05T12:00:00-03:00", won: "2026-11-05T12:00:00-03:00", archived: true });
  // Beto.
  const doBeto = await deal(beto, "proposal_drafting", null, { created: "2026-11-01T00:00:00-03:00", idle: "7 days", source: sources.WhatsApp });
  await deal(beto, "won", 10000, { won: "2026-11-01T00:00:00-03:00" });
  await deal(beto, "lost", 800, { lost: "2026-10-31T23:59:59-03:00", reason: "Concorrente" });
  await deal(beto, "lost", 900, { lost: "2026-11-03T12:00:00-03:00", reason: "Concorrente" });
  // Sem responsável e outra empresa.
  await deal(null, "lead_received", 50, { created: "2026-11-08T12:00:00-03:00" });
  await deal(carla, "won", 123456, { company: B, created: "2026-11-08T12:00:00-03:00", won: "2026-11-09T12:00:00-03:00" });

  await task(bruno, parado, "2026-01-10T09:00:00-03:00");                                  // atrasada
  await task(bruno, { client: parado.client }, "2026-01-11T09:00:00-03:00");               // atrasada, só cliente
  await task(bruno, parado, "2099-01-10T09:00:00-03:00");                                  // futura
  await task(bruno, parado, "2026-11-05T09:00:00-03:00", "2026-11-10T09:00:00-03:00");     // concluída no período
  await task(bruno, parado, "2026-10-05T09:00:00-03:00", "2026-10-31T23:00:00-03:00");     // concluída antes
  await task(bruno, arquivada, "2026-01-12T09:00:00-03:00");                               // negócio arquivado
  const sumido = (await one<{ id: string }>(
    `insert into crm.clients (company_id, name, client_type, created_by, archived_at)
     values ($1, 'Arquivado', 'pf', $2, '2026-11-01T12:00:00Z') returning id`, [A, bruno])).id;
  await task(bruno, { client: sumido }, "2026-01-13T09:00:00-03:00");                      // cliente arquivado
  await task(beto, doBeto, "2026-02-01T09:00:00-03:00");                                   // atrasada
  await task(beto, doBeto, "2026-11-20T09:00:00-03:00", "2026-11-30T23:00:00-03:00");      // concluída no período
  // Sem gatilhos, a passagem de cada card (migration 021) é montada aqui.
  await db.exec(`
    insert into crm.card_passages (company_id, opportunity_id, pipeline_id, stage_id, responsible_id,
      entered_at, last_movement_at, won_at, lost_at, lost_reason)
    select company_id, id, pipeline_id, stage_id, owner_id, created_at, last_movement_at, won_at, lost_at, lost_reason
      from crm.opportunities;`);
  await triggers("enable");
});

describe("cada número bate com o SQL de conferência", () => {
  test("empresa toda (admin, gerente e supervisora)", async () => {
    const expected = await check(null);
    assert.deepEqual(expected.now, {
      open_count: 4, open_value: 3050.5, proposal_count: 2, stalled_count: 2, stalled_days: 7, overdue_count: 3,
    });
    assert.deepEqual(expected.in_period, {
      new_count: 4, won_count: 2, won_value: 15000, lost_count: 3, conversion_rate: 0.4, done_count: 2,
    });
    for (const user of ["alice", "marta", "sara"] as const) {
      const r = await overview(user);
      assert.deepEqual(r.now, expected.now, user);
      assert.deepEqual(r.in_period, expected.in_period, user);
      assert.deepEqual(r.period, { from: FROM, to: TO });
    }
  });

  for (const seller of ["bruno", "beto", "bia"] as const) {
    test(`vendedor ${seller} soma só o que é dele`, async () => {
      const expected = await check(U[seller]);
      const r = await overview(seller);
      assert.deepEqual(r.now, expected.now);
      assert.deepEqual(r.in_period, expected.in_period);
      // Na tabela, só a própria linha.
      assert.deepEqual(r.sellers.map((s) => s.user_id), [U[seller]]);
      assert.equal(r.sellers[0].won_value, expected.in_period.won_value);
      // Filtrar por ele mesmo não muda nada.
      assert.deepEqual(await overview(seller, { owner: U[seller] }), r);
    });
  }

  test("vendedor que pede os números de outro recebe zero", async () => {
    const r = await overview("bruno", { owner: U.beto });
    assert.deepEqual([r.now.open_count, r.now.overdue_count, r.in_period.won_value, r.in_period.lost_count, r.in_period.conversion_rate],
      [0, 0, 0, 0, null]);
    assert.deepEqual([r.sellers, r.loss_reasons], [[], []]);
  });

  test("por vendedor: cada linha bate com a conferência e a soma fecha com o resumo", async () => {
    const r = await overview("alice");
    assert.deepEqual(r.sellers.map((s) => s.full_name), ["beto", "bruno", "bia", null]);
    for (const line of r.sellers.filter((s) => s.user_id)) {
      const expected = await check(line.user_id);
      assert.deepEqual(
        [line.new_count, line.won_count, line.won_value, line.lost_count, line.conversion_rate, line.overdue_count],
        [expected.in_period.new_count, expected.in_period.won_count, expected.in_period.won_value,
          expected.in_period.lost_count, expected.in_period.conversion_rate, expected.now.overdue_count],
        line.full_name ?? "");
    }
    const total = (key: "new_count" | "won_count" | "won_value" | "lost_count" | "overdue_count") =>
      r.sellers.reduce((sum, s) => sum + s[key], 0);
    assert.deepEqual(
      [total("new_count"), total("won_count"), total("won_value"), total("lost_count"), total("overdue_count")],
      [r.in_period.new_count, r.in_period.won_count, r.in_period.won_value, r.in_period.lost_count, r.now.overdue_count]);
    const unassigned = r.sellers.at(-1)!;
    assert.deepEqual([unassigned.user_id, unassigned.new_count, unassigned.conversion_rate], [null, 1, null]);
    const one = await overview("alice", { owner: U.beto });
    assert.deepEqual(one.sellers.map((s) => s.full_name), ["beto"]);
    assert.deepEqual(one.in_period, (await check(U.beto)).in_period);
  });

  test("motivos de perda: juntam maiúsculas e espaços e batem com a conferência", async () => {
    const hand = (owner: string | null) => rows<{ reason: string; lost_count: number; lost_value: number }>(
      `select case lower(regexp_replace(o.lost_reason, '\\s+', ' ', 'g'))
                when 'preco alto' then 'Preco alto' else 'Concorrente' end as reason,
              count(*)::int as lost_count, sum(o.estimated_value)::float8 as lost_value
         from crm.opportunities o
        where o.company_id = '${A}' and o.lost_at >= '${START}' and o.lost_at < '${END}'
          and ($1::uuid is null or o.owner_id = $1)
        group by 1 order by 2 desc, 3 desc`, [owner]);
    assert.deepEqual((await overview("alice")).loss_reasons, await hand(null));
    assert.deepEqual((await overview("alice")).loss_reasons.map((x) => [x.reason, x.lost_count]), [["Preco alto", 2], ["Concorrente", 1]]);
    assert.deepEqual((await overview("bruno")).loss_reasons, await hand(U.bruno));
    assert.deepEqual((await overview("beto")).loss_reasons, await hand(U.beto));
    const top = await as("alice", () => rows("select reason from crm.report_loss_reasons($1, $2, $3, p_limit => 1)", [A, FROM, TO]));
    assert.deepEqual(top, [{ reason: "Preco alto" }]);
  });
});

describe("filtros, período e configuração", () => {
  test("origem e etapa", async () => {
    const source = await overview("alice", { source: sources["Indicação"] });
    assert.deepEqual(
      [source.now.open_count, source.now.overdue_count, source.in_period.new_count, source.in_period.won_value, source.in_period.done_count],
      [1, 1, 2, 5000, 1]); // a atividade só com cliente não tem origem
    const stage = await overview("alice", { stage: stages.proposal_sent });
    assert.deepEqual([stage.now.open_count, stage.now.open_value, stage.now.proposal_count, stage.in_period.won_count],
      [1, 2000.5, 1, 0]);
  });

  test("um dia só, no fuso de Fortaleza, e período vazio", async () => {
    const day = await overview("alice", { from: "2026-11-30", to: "2026-11-30" });
    assert.deepEqual([day.in_period.won_value, day.in_period.done_count], [5000, 1]);
    const next = await overview("alice", { from: "2026-12-01", to: "2026-12-01" });
    assert.deepEqual([next.in_period.won_value, next.in_period.done_count], [700, 0]);
    const empty = await overview("alice", { from: "2019-01-01", to: "2019-01-31" });
    assert.deepEqual(empty.in_period,
      { new_count: 0, won_count: 0, won_value: 0, lost_count: 0, conversion_rate: null, done_count: 0 });
    assert.deepEqual(empty.now, (await check(null)).now, "números de agora não dependem do período");
  });

  test("outra empresa não entra na conta", async () => {
    const r = await overview("carla", { company: B });
    assert.deepEqual([r.in_period.won_value, r.in_period.won_count], [123456, 1]);
    assert.equal((await overview("alice")).in_period.won_value, 15000);
  });

  test("dias de parado e etapas de proposta vêm da configuração da empresa", async () => {
    await db.query("insert into crm.company_settings (company_id, stalled_days, proposal_stage_keys) values ($1, 9, $2)",
      [A, ["negotiation"]]);
    try {
      const { now } = await overview("alice");
      assert.deepEqual([now.stalled_days, now.stalled_count, now.proposal_count], [9, 1, 0]);
    } finally {
      await db.query("delete from crm.company_settings where company_id = $1", [A]);
    }
  });
});

/**
 * R1 do QA (07c): o número de uma pessoa é o mesmo visto por ela e por quem vê
 * tudo, mesmo quando a atividade está num negócio que ela não enxerga (D42).
 */
describe("atividade em negócio ou cliente de um colega", () => {
  const added: string[] = [];
  const archive = (table: "opportunities" | "clients", id: string, on: boolean) =>
    db.query(`update crm.${table} set archived_at = ${on ? "now()" : "null"} where id = $1`, [id]);
  const numbers = async (user: User, f: Filters = {}) => {
    const r = await overview(user, { owner: U.bruno, ...f });
    return [r.now.overdue_count, r.in_period.done_count, r.sellers[0]?.overdue_count ?? 0];
  };
  /** O mesmo pedido pelos três caminhos: o próprio vendedor, a supervisora e o admin. */
  const sameForAll = async (expected: number[], f: Filters = {}) => {
    for (const user of ["bruno", "sara", "alice"] as const) assert.deepEqual(await numbers(user, f), expected, user);
  };

  test("o caso do QA: a atividade no negócio arquivado do colega não conta para ninguém (antes: 3 contra 2)", async () => {
    const colega = await deal(U.beto, "negotiation", 10, { archived: true });
    added.push(colega.id);
    await triggers("disable");
    try {
      await task(U.bruno, colega, "2026-03-03T09:00:00-03:00");
    } finally {
      await triggers("enable");
    }
    await sameForAll([2, 1, 2]);
    await db.query("delete from crm.activities where opportunity_id = $1", [colega.id]);
  });

  test("negócio arquivado, cliente arquivado e filtros: todos veem o mesmo", async () => {
    // Bruno parte de 2 atrasadas e 1 concluída no período.
    await sameForAll([2, 1, 2]);
    const colega = await deal(U.beto, "negotiation", 10, { source: sources.WhatsApp });
    const soCliente = await deal(U.beto, "negotiation", 10);
    await triggers("disable");
    try {
      await task(U.bruno, colega, "2026-03-01T09:00:00-03:00");                                  // atrasada
      await task(U.bruno, colega, "2026-11-12T09:00:00-03:00", "2026-11-12T10:00:00-03:00");     // concluída
      await task(U.bruno, { client: soCliente.client }, "2026-03-02T09:00:00-03:00");            // atrasada, só cliente
    } finally {
      await triggers("enable");
    }
    added.push(colega.id, soCliente.id);

    // Em aberto: contam para o Bruno.
    await sameForAll([4, 2, 4]);

    // Arquivados: era aqui que dava 3 para o vendedor contra 2 para a supervisora.
    await triggers("disable");
    try {
      await archive("opportunities", colega.id, true);
      await sameForAll([3, 1, 3]);
      await archive("clients", soCliente.client, true);
      await sameForAll([2, 1, 2]);
    } finally {
      await triggers("enable");
    }
  });

  /** O que o Calendário e o CSV leem: a mesma função, com o RLS de quem pede. */
  const listed = (user: User, f: Filters = {}) => as(user, async () => (await rows<{ id: string }>(
    "select id from crm.countable_activities($1, $2, $3) where owner_id = $4 order by id",
    [A, f.source ?? null, f.stage ?? null, U.bruno])).map((x) => x.id));

  test("o filtro não revela a origem nem a etapa do negócio de um colega, e continua igual para todos", async () => {
    const before = {
      source: await numbers("alice", { source: sources.WhatsApp }),
      stage: await numbers("alice", { stage: stages.negotiation }),
    };
    const colega = await deal(U.beto, "negotiation", 10, { source: sources.WhatsApp });
    added.push(colega.id);
    await triggers("disable");
    try {
      await task(U.bruno, colega, "2026-03-04T09:00:00-03:00");
      await task(U.bruno, colega, "2026-11-13T09:00:00-03:00", "2026-11-13T10:00:00-03:00");
    } finally {
      await triggers("enable");
    }
    await sameForAll(before.source, { source: sources.WhatsApp });
    await sameForAll(before.stage, { stage: stages.negotiation });
    const ofDeal = (await rows<{ id: string }>("select id from crm.activities where opportunity_id = $1", [colega.id])).map((x) => x.id);
    for (const user of ["bruno", "sara", "alice"] as const) {
      const [all, bySource] = [await listed(user), await listed(user, { source: sources.WhatsApp })];
      assert.ok(ofDeal.every((id) => all.includes(id)), `${user}: sem filtro aparece`);
      assert.ok(ofDeal.every((id) => !bySource.includes(id)), `${user}: com filtro não entra`);
    }

    // O mesmo negócio passa a ser do próprio Bruno: aí o filtro usa a origem e a etapa dele.
    await triggers("disable");
    try {
      await db.query("update crm.opportunities set owner_id = $1 where id = $2", [U.bruno, colega.id]);
    } finally {
      await triggers("enable");
    }
    const [overdue, done, seller] = before.source;
    await sameForAll([overdue + 1, done + 1, seller + 1], { source: sources.WhatsApp });

    // Atividade da supervisora no negócio de um vendedor: ela enxerga, então o filtro usa.
    await triggers("disable");
    try {
      await task(U.sara, colega, "2026-03-05T09:00:00-03:00");
    } finally {
      await triggers("enable");
    }
    const sara = await as("alice", () => rows("select 1 from crm.countable_activities($1, $2) where owner_id = $3 and opportunity_id = $4",
      [A, sources.WhatsApp, U.sara, colega.id]));
    assert.equal(sara.length, 1);
    await db.query("delete from crm.activities where opportunity_id = $1", [colega.id]);
  });

  test("a lista do Calendário e do CSV tem o mesmo número do cartão, com arquivados", async () => {
    const colega = await deal(U.beto, "negotiation", 10, { archived: true });
    added.push(colega.id);
    await triggers("disable");
    try {
      await task(U.bruno, colega, "2026-03-03T09:00:00-03:00");
    } finally {
      await triggers("enable");
    }
    // O caso do pedido: atividade do vendedor A no negócio arquivado do vendedor B.
    const overdue = (user: User) => as(user, async () => (await rows<{ id: string }>(
      "select id from crm.countable_activities($1) where owner_id = $2 and completed_at is null and due_at < now()",
      [A, U.bruno])).length);
    for (const user of ["bruno", "sara", "alice"] as const) {
      assert.equal(await overdue(user), (await numbers(user))[0], user);
      assert.deepEqual(await listed(user), await listed("alice"), user);
    }
    await db.query("delete from crm.activities where opportunity_id = $1", [colega.id]);
  });

  test("a pergunta nova só devolve atividade que a pessoa já enxerga", async () => {
    const ids = (user: User, company = A) => as(user, async () =>
      (await rows<{ id: string }>("select crm.countable_activity_ids($1, null, null) as id", [company])).map((x) => x.id));
    const owners = async (list: string[]) =>
      [...new Set((await rows<{ owner_id: string }>("select owner_id from crm.activities where id = any($1)", [list])).map((x) => x.owner_id))];
    assert.deepEqual(await owners(await ids("bruno")), [U.bruno]);
    assert.ok((await ids("sara")).length > (await ids("bruno")).length);
    for (const user of ["carla", "nina"] as const) assert.deepEqual(await ids(user), [], user);
    for (const user of ["carla", "nina"] as const) assert.deepEqual(await listed(user), [], user);
    for (const fn of ["countable_activity_ids($1, null, null)", "countable_activities($1)"]) {
      const anon = await errorOf(asUser(db, null, () => rows(`select crm.${fn}`, [A]), "anon"));
      assert.match(anon ?? "", /permission denied/, fn);
    }
  });

  after(async () => {
    await triggers("disable");
    for (const id of added) {
      await db.query("delete from crm.activities where opportunity_id = $1 or client_id = (select client_id from crm.opportunities where id = $1)", [id]);
      await db.query("delete from crm.opportunities where id = $1", [id]);
    }
    await triggers("enable");
  });
});

describe("acesso e validação", () => {
  test("quem não é da empresa não consulta", async () => {
    for (const user of ["carla", "nina"] as const) {
      assert.match((await errorOf(overview(user))) ?? "", /não tem acesso/);
      for (const fn of ["report_summary", "report_sellers", "report_loss_reasons"]) {
        const error = await errorOf(as(user, () => rows(`select * from crm.${fn}($1, $2, $3)`, [A, FROM, TO])));
        assert.match(error ?? "", /não tem acesso/, `${user} em ${fn}`);
      }
    }
  });

  test("visitante não executa", async () => {
    const error = await errorOf(asUser(db, null, () => rows("select crm.report_overview($1, $2, $3)", [A, FROM, TO]), "anon"));
    assert.match(error ?? "", /permission denied/);
  });

  test("período invertido, ausente ou fora da faixa", async () => {
    assert.match((await errorOf(overview("alice", { from: TO, to: FROM }))) ?? "", /anterior ao início/);
    for (const range of [{ from: "1999-12-31" }, { to: "2101-01-01" }, { from: "infinity", to: "infinity" }]) {
      assert.match((await errorOf(overview("alice", range))) ?? "", /entre 2000 e 2100/, JSON.stringify(range));
    }
    const missing = await errorOf(as("alice", () => rows("select crm.report_overview($1, null, $2)", [A, TO])));
    assert.match(missing ?? "", /entre 2000 e 2100/);
  });

  test("todas as funções de relatório respeitam o RLS (SECURITY INVOKER)", async () => {
    const fns = await rows<{ proname: string; prosecdef: boolean; anon: boolean }>(
      `select proname, prosecdef, has_function_privilege('anon', oid, 'execute') as anon
         from pg_proc where pronamespace = 'crm'::regnamespace and proname like 'report\\_%' order by 1`);
    assert.deepEqual(fns.map((f) => f.proname),
      ["report_bounds", "report_deals", "report_loss_reasons", "report_overview", "report_sellers", "report_summary", "report_tasks"]);
    assert.ok(fns.every((f) => !f.prosecdef && !f.anon));
  });
});
