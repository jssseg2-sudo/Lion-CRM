/**
 * QA Fase 06 (Calendário): regras por cargo pela API REAL do Supabase de DESENVOLVIMENTO,
 * com chave pública e login de cada pessoa. Nunca usa service_role.
 * Contas "e2e-f051-qa-f06-*" são desativadas no fim; atividades criadas são apagadas,
 * negócios e clientes "[E2E] QA06" são apagados ou arquivados.
 *
 * Rodar: node --env-file=.env.e2e.local --import tsx --test --test-concurrency=1 tests/e2e/fase06-api.e2e.ts
 */
import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import {
  CalendarError, completeCalendarActivity, createCalendarActivity, editCalendarActivity, fetchCalendarActivities,
  fetchOverdueActivities, reopenCalendarActivity, rescheduleCalendarActivity,
} from "../../src/modules/calendar/services/calendar-service.ts";
import { fortalezaDay, isActivityOverdue } from "../../src/modules/calendar/domain/calendar.ts";
import {
  account, adminA, COMPANY_A as A, COMPANY_B as B, crm, deactivate, excluir, mk, provisionTemp, signIn,
  type Account, type Row, type Session,
} from "./fase051-contas.ts";

const env = process.env;
const RUN = `qa06-${Date.now().toString(36)}`;
type Cal = NonNullable<Parameters<typeof fetchCalendarActivities>[1]>;
const cal = (s: { c: Session["c"] }) => crm(s) as unknown as Cal;

let admin: Session, otherAdmin: Session, pending: Session;
let manager: Account, supervisor: Account, v1: Account, v2: Account, off: Account;
let pendingId = "";
type Deal = { id: string; client_id: string };
let deal1: Deal, deal2: Deal, deal3: Deal, dealOff: Deal;
let a1: string, b1: string, offTask: string;
const DAY = "2021-07-15";
const at = (time: string, day = DAY) => `${day}T${time}-03:00`;

async function deal(s: Session, label: string): Promise<Deal> {
  const r = await crm(s).rpc("create_opportunity", {
    p_company_id: A, p_client_id: null,
    p_client: { name: `[E2E] QA06 ${label} ${RUN}`, client_type: "pf", phone: "85999990000" },
    p_opportunity: { title: `[E2E] QA06 ${label} ${RUN}` },
  });
  assert.equal(r.error, null, r.error?.message);
  const o = r.data as Row;
  return { id: o.id as string, client_id: o.client_id as string };
}
const make = (s: Session, d: Deal, label: string, dueAt = at("10:00:00"), extra: Row = {}) =>
  createCalendarActivity({ companyId: A, opportunityId: d.id, type: "call", title: `${label} ${RUN}`, dueAt, ...extra }, cal(s));
const read = async (id: string) =>
  (await crm(admin).from("activities").select("*").eq("id", id).single()).data as Row;
const mine = <T extends { title: string }>(list: T[]) => list.filter((a) => a.title.includes(RUN));
const period = async (s: Session, from = DAY, to = from, ownerId?: string) =>
  mine(await fetchCalendarActivities({ companyId: A, from, to, ownerId }, cal(s)));
const overdue = async (s: Session, before = "2021-08-01", ownerId?: string) =>
  mine(await fetchOverdueActivities({ companyId: A, before, ownerId }, cal(s)));
const give = async (d: Deal, ownerId: string) => {
  const r = await crm(admin).from("opportunities").update({ owner_id: ownerId }).eq("id", d.id).select("id");
  assert.equal(r.error, null, r.error?.message);
  assert.equal(r.data!.length, 1);
};
const notFound = (e: unknown) => e instanceof CalendarError && e.code === "not_found";

before(async () => {
  admin = await adminA();
  otherAdmin = await signIn(env.CRM_TEST_ADMIN_B_EMAIL!, env.CRM_TEST_ADMIN_B_PASSWORD!);
  manager = await account(admin, "f06-ger", "QA Gerente F06", "manager");
  supervisor = await account(admin, "f06-sup", "QA Supervisora F06", "supervisor");
  v1 = await account(admin, "f06-v1", "QA Vendedor Um F06", "seller");
  v2 = await account(admin, "f06-v2", "QA Vendedor Dois F06", "seller");
  off = await account(admin, "f06-off", "QA Desativado F06", "seller");
  const email = "e2e-f051-qa-f06-pend@example.com";
  const p = await provisionTemp(admin, email, "QA Senha Pendente F06", "seller");
  pendingId = p.userId;
  pending = await signIn(email, p.temp);

  deal1 = await deal(v1, "d1");
  deal2 = await deal(v2, "d2");
  deal3 = await deal(v1, "d3");
  dealOff = await deal(off, "doff");
  a1 = await make(v1, deal1, "tarefa-v1");
  b1 = await make(v2, deal2, "tarefa-v2");
  offTask = await make(off, dealOff, "tarefa-off");
  await deactivate(admin, [off.id]); // a sessão continua aberta de propósito
});

after(async () => {
  const problems: string[] = [];
  const del = await crm(admin).from("activities").delete().eq("company_id", A).like("title", `%${RUN}%`);
  if (del.error) problems.push(del.error.message);
  const now = new Date().toISOString();
  for (const table of ["opportunities", "clients"] as const) {
    const col = table === "clients" ? "name" : "title";
    const found = (await crm(admin).from(table).select("id").eq("company_id", A).like(col, `%${RUN}%`)).data ?? [];
    for (const { id } of found) {
      const gone = await crm(admin).from(table).delete().eq("id", id).select("id");
      if (gone.error || !gone.data?.length) await crm(admin).from(table).update({ archived_at: now }).eq("id", id);
    }
  }
  await excluir(admin, [manager, supervisor, v1, v2, off].map((a) => a.id).concat(pendingId));
  assert.deepEqual(problems, []);
});

describe("vendedor não vê nem mexe no que é de outro", () => {
  test("consulta por período e atrasadas, com e sem filtro de outro vendedor", async () => {
    assert.deepEqual((await period(v1)).map((a) => a.id), [a1]);
    assert.deepEqual(await period(v1, DAY, DAY, v2.id), []);
    assert.deepEqual((await overdue(v1)).map((a) => a.id), [a1]);
    assert.deepEqual(await overdue(v1, "2021-08-01", v2.id), []);
    const raw = await crm(v1).from("activities").select("id, owner_id").eq("company_id", A);
    assert.equal(raw.error, null);
    assert.ok((raw.data ?? []).every((r) => r.owner_id === v1.id), "leu atividade que não é sua");
    const embed = await crm(v1).from("opportunities").select("id, activities(id)").eq("id", deal2.id);
    assert.deepEqual(embed.data ?? [], [], "alcançou o negócio alheio por junção");
  });

  test("concluir, reabrir, mudar data (arrastar), editar, apagar e tomar para si", async () => {
    const before = await read(b1);
    await assert.rejects(completeCalendarActivity(A, b1, cal(v1)), notFound);
    await assert.rejects(reopenCalendarActivity(A, b1, cal(v1)), notFound);
    await assert.rejects(rescheduleCalendarActivity(A, b1, at("18:00:00"), cal(v1)), notFound);
    await assert.rejects(editCalendarActivity(A, b1, { title: `invadida ${RUN}` }, cal(v1)), notFound);
    for (const patch of [{ owner_id: v1.id }, { description: "x" }, { opportunity_id: deal1.id }]) {
      const r = await crm(v1).from("activities").update(patch).eq("id", b1).select("id");
      assert.ok(r.error || r.data!.length === 0, `PATCH ${Object.keys(patch)} passou`);
    }
    const del = await crm(v1).from("activities").delete().eq("id", b1).select("id");
    assert.ok(del.error || del.data!.length === 0, "vendedor apagou");
    const up = await crm(v1).from("activities").upsert({ ...before, title: `upsert ${RUN}` }).select("id");
    assert.ok(up.error, "upsert em linha alheia passou");
    assert.deepEqual(await read(b1), before);
  });

  test("não cria em nome de outro, nem no negócio ou cliente de outro", async () => {
    const base = { companyId: A, type: "call" as const, title: `indevida ${RUN}`, dueAt: at("11:00:00") };
    await assert.rejects(createCalendarActivity({ ...base, opportunityId: deal1.id, ownerId: v2.id }, cal(v1)));
    await assert.rejects(createCalendarActivity({ ...base, opportunityId: deal2.id }, cal(v1)));
    await assert.rejects(createCalendarActivity({ ...base, clientId: deal2.client_id }, cal(v1)));
    await assert.rejects(createCalendarActivity({ ...base, clientId: deal1.client_id, ownerId: v2.id }, cal(v1)));
    for (const row of [
      { company_id: A, opportunity_id: deal2.id },
      { company_id: A, opportunity_id: deal1.id, client_id: deal2.client_id },
      { company_id: A, client_id: deal1.client_id, owner_id: v2.id },
      { company_id: B, client_id: deal1.client_id },
    ]) {
      const r = await crm(v1).from("activities")
        .insert({ activity_type: "call", title: `indevida ${RUN}`, due_at: at("11:00:00"), ...row }).select("id");
      assert.ok(r.error, `inserção passou: ${JSON.stringify(Object.keys(row))}`);
    }
    const spoof = await crm(v1).from("activities")
      .insert({ company_id: A, client_id: deal1.client_id, activity_type: "call", title: `autor ${RUN}`, due_at: at("11:00:00", "2021-09-01"), created_by: v2.id })
      .select("owner_id, created_by").single();
    assert.equal(spoof.error, null, spoof.error?.message);
    assert.deepEqual(spoof.data, { owner_id: v1.id, created_by: v1.id });
  });
});

describe("supervisor, gerente e admin veem o time", () => {
  for (const who of ["supervisor", "manager", "admin"] as const) {
    test(who, async () => {
      const s = { supervisor, manager, admin }[who];
      const ids = (await period(s)).map((a) => a.id);
      for (const id of [a1, b1, offTask]) assert.ok(ids.includes(id), "não viu o time");
      assert.deepEqual((await period(s, DAY, DAY, v2.id)).map((a) => a.id), [b1]);
      await rescheduleCalendarActivity(A, b1, at("15:00:00"), cal(s));
      await completeCalendarActivity(A, b1, cal(s));
      await reopenCalendarActivity(A, b1, cal(s));
      await editCalendarActivity(A, b1, { description: `por ${who}` }, cal(s));
      const id = await make(s, deal2, `por-${who}`, at("12:00:00", "2021-09-02"), { ownerId: v2.id });
      assert.equal((await read(id)).owner_id, v2.id);
    });
  }
  test("admin de outra empresa não vê nem altera", async () => {
    assert.deepEqual(await period(otherAdmin), []);
    await assert.rejects(completeCalendarActivity(A, a1, cal(otherAdmin)), notFound);
    await assert.rejects(make(otherAdmin, deal1, "outra-empresa"));
  });
});

describe("desativado, senha pendente e anônimo não veem nem gravam nada", () => {
  for (const who of ["desativado", "senha pendente"] as const) {
    test(who, async () => {
      const s = who === "desativado" ? off : pending;
      const raw = await crm(s).from("activities").select("id").limit(5);
      assert.deepEqual(raw.data ?? [], []);
      assert.deepEqual(await fetchCalendarActivities({ companyId: A, from: DAY, to: DAY }, cal(s)), []);
      assert.deepEqual(await fetchOverdueActivities({ companyId: A, before: "2021-08-01" }, cal(s)), []);
      await assert.rejects(completeCalendarActivity(A, offTask, cal(s)), notFound);
      await assert.rejects(rescheduleCalendarActivity(A, offTask, at("18:00:00"), cal(s)), notFound);
      await assert.rejects(createCalendarActivity(
        { companyId: A, clientId: dealOff.client_id, type: "call", title: `x ${RUN}`, dueAt: at("10:00:00") }, cal(s)));
      const ins = await crm(s).from("activities")
        .insert({ company_id: A, client_id: dealOff.client_id, activity_type: "call", title: `x ${RUN}`, due_at: at("10:00:00"), owner_id: s.id }).select("id");
      assert.ok(ins.error, "inseriu");
    });
  }
  test("anônimo", async () => {
    const anon = { c: mk() };
    const r = await crm(anon).from("activities").select("id").limit(1);
    assert.ok(r.error);
    await assert.rejects(fetchCalendarActivities({ companyId: A, from: DAY, to: DAY }, cal(anon)));
  });
});

describe("N1 / D37: passagem de negócio", () => {
  let done: string, open: string;
  before(async () => {
    done = await make(v1, deal1, "n1-concluida", at("09:00:00", "2021-07-20"));
    open = await make(v1, deal1, "n1-aberta", at("09:30:00", "2021-07-20"));
    await completeCalendarActivity(A, done, cal(v1));
    await reopenCalendarActivity(A, done, cal(v1)); // ainda é dono: pode
    await completeCalendarActivity(A, done, cal(v1));
    await give(deal1, v2.id);
  });

  test("a aberta vai para o novo dono; a concluída fica com quem fez", async () => {
    assert.equal((await read(open)).owner_id, v2.id);
    assert.equal((await read(done)).owner_id, v1.id);
    await assert.rejects(completeCalendarActivity(A, open, cal(v1)), notFound);
  });

  test("antigo dono não reabre nem tira do negócio, por nenhum caminho", async () => {
    const before = await read(done);
    await assert.rejects(reopenCalendarActivity(A, done, cal(v1)),
      (e) => e instanceof CalendarError && /passou para outra pessoa/.test(e.message));
    for (const patch of [
      { completed_at: null }, { opportunity_id: null }, { opportunity_id: deal3.id },
      { completed_at: null, opportunity_id: null }, { completed_at: null, opportunity_id: deal3.id },
    ]) {
      const r = await crm(v1).from("activities").update(patch).eq("id", done).select("id");
      assert.equal(r.error?.hint, "reopen_not_allowed", `passou: ${JSON.stringify(patch)}`);
    }
    const up = await crm(v1).from("activities").upsert({ ...before, completed_at: null }).select("id");
    assert.ok(up.error, "upsert reabriu");
    const del = await crm(v1).from("activities").delete().eq("id", done).select("id");
    assert.ok(del.error || del.data!.length === 0);
    assert.deepEqual(await read(done), before);
  });

  test("tela: o antigo dono recebe o título do negócio vazio (esconde Reabrir)", async () => {
    const [item] = (await period(v1, "2021-07-20")).filter((a) => a.id === done);
    assert.equal(item.opportunity_title, null);
    assert.equal((await period(v2, "2021-07-20")).some((a) => a.id === done), false);
  });

  test("novo dono não altera a concluída do antigo; supervisor reabre", async () => {
    await assert.rejects(reopenCalendarActivity(A, done, cal(v2)), notFound);
    await reopenCalendarActivity(A, done, cal(supervisor));
    assert.equal((await read(done)).completed_at, null);
    await completeCalendarActivity(A, done, cal(supervisor));
  });

  test("negócio devolvido: volta a poder reabrir", async () => {
    await give(deal1, v1.id);
    await reopenCalendarActivity(A, done, cal(v1));
    assert.equal((await read(done)).completed_at, null);
  });

  test("regras antigas seguem: só cliente reabre normal; vendedor não passa tarefa nem negócio", async () => {
    const solo = await createCalendarActivity(
      { companyId: A, clientId: deal3.client_id, type: "call", title: `solo ${RUN}`, dueAt: at("10:00:00", "2021-09-03") }, cal(v1));
    await completeCalendarActivity(A, solo, cal(v1));
    await reopenCalendarActivity(A, solo, cal(v1));
    const pass = await crm(v1).from("activities").update({ owner_id: v2.id }).eq("id", solo).select("id");
    assert.equal(pass.error?.hint, "transfer_not_allowed");
    const passDeal = await crm(v1).from("opportunities").update({ owner_id: v2.id }).eq("id", deal3.id).select("id");
    assert.ok(passDeal.error);
    const card = await crm(v1).from("opportunities").select("next_activity_at").eq("id", deal1.id).single();
    assert.ok(card.data?.next_activity_at, "próxima atividade do cartão sumiu");
  });
});

describe("fuso de Fortaleza e atraso", () => {
  test("23:59 fica no dia; 00:00 é o dia seguinte; atrasada = vencida e sem conclusão", async () => {
    const late = await make(v1, deal3, "tz-2359", at("23:59:59", "2021-10-10"));
    const next = await make(v1, deal3, "tz-0000", at("00:00:00", "2021-10-11"));
    assert.deepEqual((await period(v1, "2021-10-10")).map((a) => a.id), [late]);
    assert.deepEqual((await period(v1, "2021-10-11")).map((a) => a.id), [next]);
    const [item] = await period(v1, "2021-10-10");
    assert.equal(fortalezaDay(item.due_at), "2021-10-10");
    assert.equal(isActivityOverdue(item), true);
    const tz = async () => (await overdue(v1, "2021-10-11")).filter((a) => a.title.startsWith("tz-")).map((a) => a.id);
    assert.deepEqual(await tz(), [late]);
    await completeCalendarActivity(A, late, cal(v1));
    assert.deepEqual(await tz(), []);
    const future = await make(v1, deal3, "tz-futuro", new Date(Date.now() + 36e5).toISOString());
    assert.equal((await overdue(v1, "2999-01-01")).some((a) => a.id === future), false, "futura contada como atrasada");
  });
});

describe("dados do cliente e entrada direta pela API", () => {
  test("a consulta não traz telefone, documento nem endereço", async () => {
    const list = await period(admin);
    assert.ok(list.length > 0);
    const keys = Object.keys(list[0]).sort();
    assert.deepEqual(keys, ["activity_type", "client_id", "client_name", "completed_at", "description", "due_at", "id",
      "opportunity_id", "opportunity_title", "owner_id", "owner_name", "pipeline_name", "title"]);
    assert.equal(JSON.stringify(list).includes("85999990000"), false);
  });

});

// ---------------------------------------------------------------------------
// Reteste 06d
// ---------------------------------------------------------------------------
const BAD = ["-infinity", "infinity", "4000-01-01 00:00:00+00 BC", "20000-01-01T00:00:00Z", "1999-12-31T23:59:59-03:00", "2101-01-01T00:00:00-03:00"];
const BAD_DAY = ["-infinity", "infinity", "4000-01-01 BC", "20000-01-01", "1999-12-31", "2101-01-01"];
type Result = { error: { code?: string; message: string } | null };
/** Lista o que NÃO foi recusado pela restrição de faixa (aceito ou recusado por outro motivo). */
async function notRefused(label: string, values: string[], run: (v: string) => PromiseLike<Result>) {
  const out: string[] = [];
  for (const value of values) {
    const r = await run(value);
    if (!r.error) out.push(`${label} aceitou ${value}`);
    else if (!(r.error.code === "23514" && r.error.message.includes("_date_range"))) out.push(`${label} ${value}: ${r.error.code} ${r.error.message}`);
  }
  return out;
}

describe("A1: datas fora de 2000 a 2100 são recusadas pelo banco", () => {
  test("atividade: due_at e completed_at, ao criar e ao alterar, pelo vendedor e pelo admin", async () => {
    const id = await make(v1, deal3, "faixa", at("10:00:00", "2021-11-01"));
    const base = { company_id: A, client_id: deal3.client_id, activity_type: "call", title: `faixa ${RUN}`, due_at: at("10:00:00") };
    const out: string[] = [];
    for (const [who, s] of [["vendedor", v1], ["admin", admin]] as const) {
      for (const col of ["due_at", "completed_at"] as const) {
        out.push(...await notRefused(`${who} insert ${col}`, BAD, (v) => crm(s).from("activities").insert({ ...base, [col]: v }).select("id")));
        out.push(...await notRefused(`${who} update ${col}`, BAD, (v) => crm(s).from("activities").update({ [col]: v }).eq("id", id).select("id")));
      }
    }
    assert.deepEqual(out, []);
    for (const due of ["2000-01-01T00:00:00-03:00", "2100-12-31T23:59:59-03:00"]) {
      const r = await crm(v1).from("activities").update({ due_at: due }).eq("id", id).select("id");
      assert.equal(r.error, null, `${due}: ${r.error?.message}`);
      await assert.doesNotReject(rescheduleCalendarActivity(A, id, due, cal(v1)));
    }
    await assert.rejects(rescheduleCalendarActivity(A, id, "2101-01-01T00:00:00-03:00", cal(v1)), /entre 01\/01\/2000/);
    await assert.rejects(make(v1, deal3, "faixa-servico", "1999-12-31T23:59:59-03:00"), /entre 01\/01\/2000/);
  });

  test("funil e clientes: colunas limitadas pela migration 015", async () => {
    const opp = (col: string) => (v: string) => crm(v1).from("opportunities").update({ [col]: v }).eq("id", deal3.id).select("id");
    const cli = (col: string) => (v: string) => crm(v1).from("clients").update({ [col]: v }).eq("id", deal3.client_id).select("id");
    const out = [
      ...await notRefused("opportunities.next_activity_at", BAD, opp("next_activity_at")),
      ...await notRefused("opportunities.created_at", BAD, opp("created_at")),
      ...await notRefused("opportunities.expected_close_date", BAD_DAY, opp("expected_close_date")),
      ...await notRefused("notes.created_at", BAD, (v) =>
        crm(v1).from("notes").insert({ company_id: A, opportunity_id: deal3.id, client_id: deal3.client_id, body: `nota ${RUN}`, created_at: v }).select("id")),
      ...await notRefused("clients.created_at", BAD, cli("created_at")),
      ...await notRefused("clients.archived_at", BAD, cli("archived_at")),
      ...await notRefused("clients.created_at (insert)", BAD, (v) =>
        crm(v1).from("clients").insert({ company_id: A, name: `[E2E] QA06 faixa ${RUN}`, client_type: "pf", created_at: v }).select("id")),
    ];
    assert.deepEqual(out, []);
    for (const day of ["2000-01-01", "2100-12-31"]) {
      const r = await opp("expected_close_date")(day);
      assert.equal(r.error, null, r.error?.message);
    }
  });

  test("won_at, lost_at e last_movement_at: o gatilho ignora o que vem de fora", async () => {
    const cols = "last_movement_at, won_at, lost_at";
    const snapshot = async () => (await crm(admin).from("opportunities").select(cols).eq("id", deal3.id).single()).data;
    const before = await snapshot();
    for (const v of BAD) {
      for (const col of ["last_movement_at", "won_at", "lost_at"]) {
        await crm(v1).from("opportunities").update({ [col]: v }).eq("id", deal3.id).select("id");
      }
    }
    assert.deepEqual(await snapshot(), before);
  });
});

// ---------------------------------------------------------------------------
describe("D38: concluída de negócio que passou", () => {
  let deal4: Deal, done: string, solo: string;
  const day = "2021-12-10";
  before(async () => {
    deal4 = await deal(v1, "d4");
    done = await make(v1, deal4, "d38", at("09:00:00", day), { description: "original" });
    solo = await createCalendarActivity(
      { companyId: A, clientId: deal4.client_id, type: "call", title: `d38-solo ${RUN}`, dueAt: at("10:00:00", day) }, cal(v1));
    await completeCalendarActivity(A, done, cal(v1));
    await completeCalendarActivity(A, solo, cal(v1));
    await editCalendarActivity(A, done, { description: "ainda sou dono" }, cal(v1));
    await give(deal4, v2.id);
  });

  test("antigo dono não altera nada, por nenhum caminho", async () => {
    const before = await read(done);
    const locked = (e: unknown) => e instanceof CalendarError && /passou para outra pessoa.*alterar/.test(e.message);
    await assert.rejects(editCalendarActivity(A, done, { title: `reescrito ${RUN}` }, cal(v1)), locked);
    await assert.rejects(editCalendarActivity(A, done, { description: "apagado" }, cal(v1)), locked);
    await assert.rejects(editCalendarActivity(A, done, { type: "meeting" }, cal(v1)), locked);
    await assert.rejects(rescheduleCalendarActivity(A, done, at("18:00:00", day), cal(v1)), locked);
    for (const patch of [
      { title: `reescrito ${RUN}` }, { description: null }, { due_at: at("18:00:00", day) }, { activity_type: "meeting" },
      { completed_at: at("08:00:00", "2021-01-01") }, { client_id: null }, { client_id: deal3.client_id }, { owner_id: v2.id }, { created_at: at("08:00:00") },
    ]) {
      const r = await crm(v1).from("activities").update(patch).eq("id", done).select("id");
      assert.ok(r.error, `passou: ${JSON.stringify(patch)}`);
    }
    const up = await crm(v1).from("activities").upsert({ ...before, title: `upsert ${RUN}` }).select("id");
    assert.ok(up.error, "upsert alterou");
    const del = await crm(v1).from("activities").delete().eq("id", done).select("id");
    assert.ok(del.error || del.data!.length === 0, "apagou");
    await completeCalendarActivity(A, done, cal(v1)).catch(() => {});
    assert.deepEqual(await read(done), before);
    await assert.rejects(editCalendarActivity(A, done, { title: `novo dono ${RUN}` }, cal(v2)), notFound);
  });

  test("a concluída só com cliente continua editável", async () => {
    await editCalendarActivity(A, solo, { description: "segue minha" }, cal(v1));
    assert.equal((await read(solo)).description, "segue minha");
  });

  test("supervisor, gerente e admin não são bloqueados", async () => {
    for (const [who, s] of [["supervisor", supervisor], ["gerente", manager], ["admin", admin]] as const) {
      await editCalendarActivity(A, done, { title: `d38 ${who} ${RUN}`, description: who, type: "meeting" }, cal(s));
      await rescheduleCalendarActivity(A, done, at("11:00:00", day), cal(s));
      await reopenCalendarActivity(A, done, cal(s));
      await completeCalendarActivity(A, done, cal(s));
      const off = await crm(s).from("activities").update({ opportunity_id: null }).eq("id", done).select("id");
      assert.equal(off.error, null, `${who} não tirou do negócio: ${off.error?.message}`);
      const back = await crm(s).from("activities").update({ opportunity_id: deal4.id }).eq("id", done).select("id");
      assert.equal(back.error, null, `${who} não devolveu ao negócio: ${back.error?.message}`);
    }
  });

  test("negócio arquivado do próprio vendedor não trava; negócio devolvido destrava", async () => {
    await give(deal4, v1.id);
    await editCalendarActivity(A, done, { description: "voltou" }, cal(v1));
    const arch = await crm(admin).from("opportunities").update({ archived_at: new Date().toISOString() }).eq("id", deal4.id);
    assert.equal(arch.error, null);
    await editCalendarActivity(A, done, { description: "arquivado" }, cal(v1));
    assert.equal((await read(done)).description, "arquivado");
  });
});
