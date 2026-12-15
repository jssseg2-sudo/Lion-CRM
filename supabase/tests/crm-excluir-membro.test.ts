/**
 * Excluir membro de vez (migration 022): só o administrador exclui, o que
 * estava com a pessoa passa para outro membro ativo, o histórico fica como
 * "Membro excluído" e só o login criado pelo CRM é apagado.
 */
import { before, describe, test } from "node:test";
import assert from "node:assert/strict";
import type { PGlite } from "@electric-sql/pglite";
import { applyCrmMigrations, asUser, createBaseDb } from "./helpers/db.ts";

const A = "aaaaaaaa-0000-4000-8000-000000000001";
const B = "bbbbbbbb-0000-4000-8000-000000000002";

const U = {
  alice: "00000000-0000-4000-8000-00000000a11c", // admin da A
  marta: "00000000-0000-4000-8000-0000000a1700", // gerente da A
  sara: "00000000-0000-4000-8000-00000005a1a0",  // supervisora da A
  bruno: "00000000-0000-4000-8000-0000000b0b00", // vendedor da A, conta criada pelo CRM
  beto: "00000000-0000-4000-8000-0000000be700",  // vendedor da A, também usa o Lion Systems
  bia: "00000000-0000-4000-8000-0000000b1a00",   // vendedora da A, conta presa a um registro do Lion Systems
  rui: "00000000-0000-4000-8000-000000000e01",   // quem recebe
  ines: "00000000-0000-4000-8000-00000000013e",  // inativa da A
  carla: "00000000-0000-4000-8000-0000000ca71a", // admin da B
  ada: "00000000-0000-4000-8000-000000000ada",   // segunda admin da A
} as const;
type User = keyof typeof U;

let db: PGlite;
const rows = async <T = Record<string, unknown>>(sql: string, params: unknown[] = []) =>
  (await db.query<T>(sql, params)).rows;
const one = async <T = Record<string, unknown>>(sql: string, params: unknown[] = []) => (await rows<T>(sql, params))[0];
const count = async (sql: string, params: unknown[] = []) =>
  Number((await one<{ n: number }>(`select count(*)::int as n from (${sql}) x`, params)).n);
const run = <T = Record<string, unknown>>(user: User, sql: string, params: unknown[] = []) =>
  asUser(db, { sub: U[user] }, () => one<T>(sql, params));
/** Hint (ou código) do erro; "" quando passou. */
async function failure(user: User, sql: string, params: unknown[] = []) {
  try {
    await run(user, sql, params);
    return "";
  } catch (error) {
    const e = error as { code?: string; hint?: string };
    return e.hint || e.code || "erro";
  }
}

const memberId = async (user: User, company = A) =>
  (await one<{ id: string }>("select id from crm.members where company_id = $1 and user_id = $2", [company, U[user]])).id;
type Result = { deals: number; passages: number; card_roles: number; activities: number; login: string };
const remove = async (actor: User, target: User, receiver: User) =>
  (await run<{ r: Result }>(actor, "select crm.delete_member($1, $2) as r", [await memberId(target), U[receiver]])).r;
const removeFails = async (actor: User, target: User, receiver: User) =>
  failure(actor, "select crm.delete_member($1, $2)", [await memberId(target), U[receiver]]);
const hasLogin = async (user: User) => (await count("select 1 from auth.users where id = $1", [U[user]])) === 1;

const funnel = async (name: string) =>
  (await one<{ id: string }>("select id from crm.pipelines where company_id = $1 and name = $2", [A, name])).id;
const role = async (name: string) =>
  (await one<{ id: string }>("select id from crm.card_role_types where company_id = $1 and name = $2", [A, name])).id;

type Deal = { id: string; client_id: string; stage_id: string; pipeline_id: string; owner_id: string };
let n = 0;
const newDeal = (user: User) =>
  run<Deal>(user, "select * from crm.create_opportunity($1, null, $2, $3)",
    [A, JSON.stringify({ name: `Cliente ${++n}`, client_type: "pf" }), JSON.stringify({ title: `Obra ${n}` })]);
const deal = (id: string) => one<Deal>("select * from crm.opportunities where id = $1", [id]);
const close = async (dealId: string, type: "won" | "lost") => {
  const d = await deal(dealId);
  const to = await one<{ id: string }>(
    "select id from crm.pipeline_stages where pipeline_id = $1 and stage_type = $2", [d.pipeline_id, type]);
  await run("alice", "select crm.move_opportunity($1, $2, $3, $4)",
    [dealId, to.id, d.stage_id, type === "lost" ? "Preço" : null]);
};
const activity = async (user: User, d: Deal, title: string, pipelineId: string | null = null) =>
  (await run<{ id: string }>(user,
    `insert into crm.activities (company_id, opportunity_id, client_id, pipeline_id, activity_type, title, due_at, owner_id)
     values ($1, $2, $3, $4, 'call', $5, now(), $6) returning id`, [A, d.id, d.client_id, pipelineId, title, U[user]])).id;
const complete = (user: User, id: string) =>
  run(user, "update crm.activities set completed_at = now() where id = $1 returning id", [id]);
const activityOwner = async (id: string) =>
  (await one<{ owner_id: string }>("select owner_id from crm.activities where id = $1", [id])).owner_id;

/** Banco novo com a equipe montada. */
async function setup() {
  db = await createBaseDb();
  await applyCrmMigrations(db);
  await db.exec(`insert into public.companies (id, name) values ('${A}', 'Empresa A'), ('${B}', 'Empresa B')`);
  for (const [name, id] of Object.entries(U)) {
    await db.query("insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)",
      [id, `${name}@teste.local`, JSON.stringify({ full_name: name })]);
  }
  for (const [company, user, userRole] of [
    [A, "alice", "admin"], [A, "marta", "manager"], [A, "sara", "supervisor"], [A, "bruno", "seller"],
    [A, "beto", "seller"], [A, "bia", "seller"], [A, "rui", "seller"], [A, "ines", "seller"], [B, "carla", "admin"],
  ] as const) {
    await db.query("insert into crm.members (company_id, user_id, commercial_role) values ($1, $2, $3)", [company, U[user], userRole]);
  }
  await db.query("update crm.members set is_active = false where user_id = $1", [U.ines]);
  for (const user of ["bruno", "bia"] as const) {
    await db.query("insert into crm.member_accounts (user_id, company_id) values ($1, $2)", [U[user], A]);
  }
  await db.query("insert into crm.member_accounts (user_id, company_id) values ($1, $2)", [U.beto, A]);
  await db.query("insert into public.user_companies (user_id, company_id, role, is_active) values ($1, $2, 'viewer', true)", [U.beto, A]);
  await db.query("update public.companies set created_by = $1 where id = $2", [U.bia, B]);
  await run("alice", "select crm.setup_company_defaults($1)", [A]);
  await run("carla", "select crm.setup_company_defaults($1)", [B]);
}

describe("quem pode excluir", () => {
  before(setup);

  test("vendedor, supervisor e gerente não excluem; admin de outra empresa nem enxerga", async () => {
    for (const actor of ["rui", "sara", "marta"] as const) {
      assert.equal(await removeFails(actor, "bruno", "rui"), "admin_only", actor);
    }
    assert.equal(await removeFails("carla", "bruno", "rui"), "member_not_found");
    assert.equal(await count("select 1 from crm.members where user_id = $1", [U.bruno]), 1);
  });

  test("ninguém apaga direto na tabela, nem o admin (pularia a transferência)", async () => {
    assert.equal(await failure("alice", "delete from crm.members where user_id = $1", [U.bruno]), "42501");
    assert.equal(await failure("alice", "select * from crm.deleted_members"), "42501");
    assert.equal(await failure("alice", "insert into crm.deleted_members (company_id, user_id, commercial_role) values ($1, $2, 'seller')", [A, U.rui]), "42501");
  });

  test("anônimo não executa a função", async () => {
    await assert.rejects(asUser(db, {}, async () =>
      db.query("select crm.delete_member($1, $2)", [await memberId("bruno"), U.rui]), "anon"), /permission denied/);
  });

  test("não exclui a si mesmo; quem recebe tem que ser membro ativo da mesma empresa", async () => {
    assert.equal(await removeFails("alice", "alice", "rui"), "self_delete");
    for (const receiver of ["ines", "carla", "ada", "bruno"] as const) {
      assert.equal(await removeFails("alice", "bruno", receiver), "invalid_receiver", receiver);
    }
    assert.equal(await failure("alice", "select crm.delete_member($1, null)", [await memberId("bruno")]), "invalid_receiver");
  });

  test("o último administrador ativo não sai", async () => {
    // Pela função, quem chama é admin e não pode ser o alvo: sempre sobra um.
    // A trava do banco continua valendo para qualquer outro caminho.
    await assert.rejects(db.query("delete from crm.members where user_id = $1", [U.alice]),
      (e: { hint?: string }) => e.hint === "last_admin");
    await db.query("insert into crm.members (company_id, user_id, commercial_role) values ($1, $2, 'admin')", [A, U.ada]);
    await remove("ada", "alice", "ada");
    assert.equal(await removeFails("ada", "ada", "rui"), "self_delete");
    assert.equal(await count("select 1 from crm.members where company_id = $1 and commercial_role = 'admin' and is_active", [A]), 1);
  });
});

const MOVES_BY_BRUNO = "select 1 from crm.audit_log where action = 'stage_changed' and actor_id = $1";

describe("transferência e histórico", () => {
  let open: Deal, won: Deal, lost: Deal, archived: Deal, biaDeal: Deal;
  let openTask: string, doneTask: string, saraTask: string, projectTask: string, note: string;
  let result: Result;
  let movesBefore: number;

  before(async () => {
    await setup();
    open = await newDeal("bruno");
    // Um movimento feito pelo próprio Bruno, para conferir o autor depois.
    const next = await one<{ id: string }>(
      "select id from crm.pipeline_stages where pipeline_id = $1 and stage_type = 'open' and id <> $2 order by position limit 1",
      [open.pipeline_id, open.stage_id]);
    await run("bruno", "select crm.move_opportunity($1, $2, $3, null)", [open.id, next.id, open.stage_id]);
    openTask = await activity("bruno", open, "Ligar");
    doneTask = await activity("bruno", open, "Visitar");
    await complete("bruno", doneTask);
    note = (await run<{ id: string }>("bruno",
      "insert into crm.notes (company_id, opportunity_id, client_id, body) values ($1, $2, $3, 'Telhado cerâmico') returning id",
      [A, open.id, open.client_id])).id;
    // Tarefa de outra pessoa num negócio do Bruno: não pode mudar de mão.
    saraTask = await activity("sara", open, "Conferir proposta");

    won = await newDeal("bruno");
    await close(won.id, "won");
    lost = await newDeal("bruno");
    await close(lost.id, "lost");
    archived = await newDeal("bruno");
    await db.query("update crm.opportunities set archived_at = now() where id = $1", [archived.id]);

    // Negócio de outra pessoa em que o Bruno é o Projetista (responsável no funil Projetos).
    biaDeal = await newDeal("bia");
    const projetos = await funnel("Projetos");
    await run("alice", "select crm.enviar_para_outro_funil($1, $2, $3)", [biaDeal.id, projetos, U.bruno]);
    projectTask = await activity("bruno", biaDeal, "Projeto elétrico", projetos);

    movesBefore = await count(MOVES_BY_BRUNO, [U.bruno]);
    result = await remove("alice", "bruno", "rui");
  });

  test("devolve o que passou para quem recebeu", () => {
    assert.equal(result.deals, 4);
    assert.ok(result.passages >= 5, `passagens: ${result.passages}`);
    assert.equal(result.card_roles, 1);
    assert.equal(result.activities, 2);
    assert.equal(result.login, "deleted");
  });

  test("negócios (abertos, ganhos, perdidos e arquivados), passagens e papéis são de quem recebeu", async () => {
    for (const d of [open, won, lost, archived]) assert.equal((await deal(d.id)).owner_id, U.rui);
    assert.equal((await deal(biaDeal.id)).owner_id, U.bia, "negócio dos outros não muda de dono");
    assert.equal(await count("select 1 from crm.card_passages where responsible_id = $1 and removed_at is null", [U.bruno]), 0);
    assert.equal(await count("select 1 from crm.card_roles where user_id = $1", [U.bruno]), 0);
    assert.equal(await count("select 1 from crm.card_roles where opportunity_id = $1 and role_id = $2 and user_id = $3",
      [biaDeal.id, await role("Projetista"), U.rui]), 1);
  });

  test("tarefas abertas passam; as concluídas, as notas e os movimentos ficam como estavam", async () => {
    assert.equal(await activityOwner(openTask), U.rui);
    assert.equal(await activityOwner(projectTask), U.rui);
    assert.equal(await activityOwner(saraTask), U.sara, "tarefa de outra pessoa continua com ela");
    assert.equal(await activityOwner(doneTask), U.bruno);
    assert.equal((await one<{ created_by: string }>("select created_by from crm.notes where id = $1", [note])).created_by, U.bruno);
    assert.ok(movesBefore > 0);
    assert.equal(await count(MOVES_BY_BRUNO, [U.bruno]), movesBefore);
  });

  test("o nome vira \"Membro excluído\", sem e-mail nem dado pessoal", async () => {
    const list = await asUser(db, { sub: U.alice }, () =>
      rows<Record<string, unknown>>("select * from crm.company_directory($1) where user_id = $2", [A, U.bruno]));
    assert.deepEqual(list.map((m) => [m.full_name, m.email, m.job_title, m.is_active, m.is_deleted]),
      [["Membro excluído", null, null, false, true]]);
    assert.equal(await count("select 1 from crm.members where user_id = $1", [U.bruno]), 0);
    assert.equal(await asUser(db, { sub: U.carla }, () => count("select 1 from crm.company_directory($1)", [A])), 0);
  });

  test("o login criado pelo CRM é apagado", async () => {
    assert.equal(await hasLogin("bruno"), false);
    assert.equal(await count("select 1 from crm.member_accounts where user_id = $1", [U.bruno]), 0);
  });

  test("atividade concluída pelo excluído continua contando no relatório filtrado por etapa", async () => {
    const stage = (await deal(open.id)).stage_id;
    const ids = await asUser(db, { sub: U.alice }, () =>
      rows<{ id: string }>("select id from crm.countable_activity_ids($1, null, $2) as id", [A, stage]));
    assert.ok(ids.some((r) => r.id === doneTask));
  });

  test("reabrir a tarefa concluída dá um responsável que existe", async () => {
    await run("alice", "update crm.activities set completed_at = null where id = $1 returning id", [doneTask]);
    assert.equal(await activityOwner(doneTask), U.rui);
  });
});

describe("login de quem não é só do CRM", () => {
  before(setup);

  test("quem usa o Lion Systems só sai do CRM", async () => {
    const r = await remove("alice", "beto", "rui");
    assert.equal(r.login, "kept");
    assert.equal(await hasLogin("beto"), true);
    assert.equal(await count("select 1 from public.user_companies where user_id = $1", [U.beto]), 1);
    assert.equal(await count("select 1 from public.profiles where id = $1", [U.beto]), 1);
  });

  test("conta apontada por um registro do Lion Systems fica, e o resto da exclusão vale", async () => {
    const r = await remove("alice", "bia", "rui");
    assert.equal(r.login, "kept");
    assert.equal(await hasLogin("bia"), true);
    assert.equal(await count("select 1 from crm.members where user_id = $1", [U.bia]), 0);
  });

  test("conta que não foi criada pelo CRM nunca é apagada", async () => {
    const r = await remove("alice", "marta", "rui");
    assert.equal(r.login, "kept");
    assert.equal(await hasLogin("marta"), true);
  });

  test("membro inativo também pode ser excluído", async () => {
    await remove("alice", "ines", "rui");
    assert.equal(await count("select 1 from crm.members where user_id = $1", [U.ines]), 0);
  });
});

describe("tudo ou nada", () => {
  before(setup);

  test("se algo falha no meio, nada muda", async () => {
    const d = await newDeal("bruno");
    await db.exec(`
      create function crm.tg_falha() returns trigger language plpgsql as $f$ begin raise exception 'falha de teste'; end $f$;
      create trigger falha before delete on crm.members for each row execute function crm.tg_falha();`);
    await assert.rejects(async () => remove("alice", "bruno", "rui"), /falha de teste/);
    assert.equal((await deal(d.id)).owner_id, U.bruno);
    assert.equal(await count("select 1 from crm.deleted_members"), 0);
    assert.equal(await hasLogin("bruno"), true);
  });
});

describe("funil do card só para quem enxerga o card", () => {
  before(setup);

  test("colega que não participa não descobre o funil pelo id", async () => {
    const d = await newDeal("bruno");
    const check = "select crm.home_pipeline($1) as home, crm.card_is_in($1, $2) as inside";
    const mine = await run<{ home: string | null; inside: boolean }>("bruno", check, [d.id, d.pipeline_id]);
    assert.deepEqual([mine.home, mine.inside], [d.pipeline_id, true]);
    const other = await run<{ home: string | null; inside: boolean }>("rui", check, [d.id, d.pipeline_id]);
    assert.deepEqual([other.home, other.inside], [null, false]);
  });
});
