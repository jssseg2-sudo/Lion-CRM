/** Fase 06a: o serviço do calendário com um banco de mentira (confere o que ele pede e o que devolve). */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";
import {
  CalendarError, completeCalendarActivity, createCalendarActivity, editCalendarActivity, fetchCalendarActivities,
  fetchOverdueActivities, OFFLINE_MESSAGE, OVERDUE_LIMIT, PAGE_SIZE, rescheduleCalendarActivity, reopenCalendarActivity,
} from "../src/modules/calendar/services/calendar-service.ts";
import { addActivity, PipelineError } from "../src/modules/sales-pipeline/services/pipeline-service.ts";

type Call = [string, ...unknown[]];
type Answer = { data?: unknown; error?: { message: string; code?: string } | null; count?: number };
type Db = NonNullable<Parameters<typeof fetchCalendarActivities>[1]>;

/** Cada consulta grava os métodos chamados e recebe a resposta que o teste decidir. */
function fakeDb(answer: (calls: Call[]) => Answer) {
  const queries: Call[][] = [];
  const builder = (first: Call) => {
    const calls: Call[] = [first];
    queries.push(calls);
    const proxy: unknown = new Proxy({}, {
      get: (_t, name: string) => name === "then"
        ? (ok: (v: unknown) => unknown, ko: (e: unknown) => unknown) =>
          Promise.resolve({ data: null, error: null, ...answer(calls) }).then(ok, ko)
        : (...args: unknown[]) => { calls.push([name, ...args]); return proxy; },
    });
    return proxy;
  };
  const db = { from: (t: string) => builder(["from", t]), rpc: (fn: string, args: unknown) => builder(["rpc", fn, args]) };
  return { db: db as unknown as Db, queries };
}
const has = (calls: Call[], ...expected: Call) => calls.some((c) => JSON.stringify(c) === JSON.stringify(expected));

const row = (extra: Record<string, unknown> = {}) => ({
  id: "a1", activity_type: "call", title: "Ligar", description: null, due_at: "2026-12-15T12:00:00+00:00", completed_at: null,
  owner_id: "u1", opportunity_id: "o1", client_id: "c1",
  client: { name: "Cliente", archived_at: null },
  opportunity: { title: "Obra", archived_at: null, client: { id: "c1", name: "Cliente", archived_at: null } },
  ...extra,
});
const team = { data: [{ user_id: "u1", full_name: "  Bruna  ", email: "x@exemplo.test" }] };
const query = { companyId: "emp", from: "2026-12-15", to: "2026-12-15" };

describe("consulta por período", () => {
  test("pede o intervalo de Fortaleza e devolve só o que a tela usa, com os nomes", async () => {
    const { db, queries } = fakeDb((c) => c[0][0] === "rpc" ? team : { data: [row()], count: 1 });
    const result = await fetchCalendarActivities(query, db);
    assert.deepEqual(result, [{
      id: "a1", activity_type: "call", title: "Ligar", description: null, due_at: "2026-12-15T12:00:00+00:00", completed_at: null,
      owner_id: "u1", owner_name: "Bruna", opportunity_id: "o1", opportunity_title: "Obra", client_id: "c1", client_name: "Cliente",
    }]);
    assert.equal(queries.length, 2, "uma consulta de atividades e uma da equipe");
    const activities = queries.find((q) => q[0][0] === "from")!;
    assert.ok(has(activities, "eq", "company_id", "emp"));
    assert.ok(has(activities, "gte", "due_at", "2026-12-15T03:00:00.000Z"));
    assert.ok(has(activities, "lt", "due_at", "2026-12-16T03:00:00.000Z"));
    assert.ok(!activities.some((c) => c[0] === "eq" && c[1] === "owner_id"), "sem filtro de vendedor");
    const columns = String(activities.find((c) => c[0] === "select")![1]);
    for (const sensitive of ["phone", "whatsapp", "document", "email", "address", "*"]) {
      assert.ok(!columns.includes(sensitive), sensitive);
    }
  });

  test("filtra por vendedor quando pedido", async () => {
    const { db, queries } = fakeDb((c) => c[0][0] === "rpc" ? team : { data: [], count: 0 });
    await fetchCalendarActivities({ ...query, ownerId: "u9" }, db);
    assert.ok(has(queries.find((q) => q[0][0] === "from")!, "eq", "owner_id", "u9"));
  });

  test("nomes que o banco esconde viram null, e o cliente vem da oportunidade quando falta", async () => {
    const rows = [
      row({ id: "escondido", owner_id: null, client: null, opportunity: null }),
      row({ id: "so-oportunidade", client_id: null, client: null, owner_id: "fora-da-equipe" }),
    ];
    const { db } = fakeDb((c) => c[0][0] === "rpc" ? team : { data: rows, count: 2 });
    const [a, b] = await fetchCalendarActivities(query, db);
    assert.deepEqual([a.owner_name, a.opportunity_title, a.client_name, a.client_id], [null, null, null, "c1"]);
    assert.deepEqual([b.owner_name, b.client_id, b.client_name], [null, "c1", "Cliente"]);
  });

  test("atividade de oportunidade ou cliente arquivado não aparece", async () => {
    const gone = "2026-12-01T00:00:00+00:00";
    const rows = [
      row({ id: "ok" }),
      row({ id: "x1", opportunity: { title: "Obra", archived_at: gone, client: null } }),
      row({ id: "x2", client: { name: "Cliente", archived_at: gone } }),
      row({ id: "x3", client: null, opportunity: { title: "O", archived_at: null, client: { id: "c", name: "C", archived_at: gone } } }),
    ];
    const { db } = fakeDb((c) => c[0][0] === "rpc" ? team : { data: rows, count: rows.length });
    assert.deepEqual((await fetchCalendarActivities(query, db)).map((a) => a.id), ["ok"]);
  });

  test("período grande é lido em páginas até o total", async () => {
    const total = PAGE_SIZE + 5;
    const { db, queries } = fakeDb((c) => {
      if (c[0][0] === "rpc") return team;
      const [, from, to] = c.find((x) => x[0] === "range") as [string, number, number];
      const size = Math.min(to + 1, total) - from;
      return { data: Array.from({ length: size }, (_, i) => row({ id: `a${from + i}` })), count: total };
    });
    assert.equal((await fetchCalendarActivities(query, db)).length, total);
    assert.equal(queries.filter((q) => q[0][0] === "from").length, 2);
  });

  test("erro do banco vira CalendarError, sem seguir adiante", async () => {
    const { db } = fakeDb(() => ({ error: { message: "permission denied", code: "42501" } }));
    await assert.rejects(fetchCalendarActivities(query, db), (e) => e instanceof CalendarError && /permissão/.test(e.message));
  });
});

describe("ações", () => {
  const notFound = (e: unknown) => e instanceof CalendarError && e.code === "not_found";

  test("nenhuma linha alterada (atividade de outra pessoa) é erro, não sucesso", async () => {
    const { db } = fakeDb(() => ({ data: [] }));
    await assert.rejects(reopenCalendarActivity("emp", "a1", db), notFound);
    await assert.rejects(rescheduleCalendarActivity("emp", "a1", "2026-12-20T10:00:00-03:00", db), notFound);
    await assert.rejects(editCalendarActivity("emp", "a1", { title: "Novo" }, db), notFound);
    const hidden = fakeDb((c) => has(c, "maybeSingle") ? { data: null } : { data: [] });
    await assert.rejects(completeCalendarActivity("emp", "a1", hidden.db), notFound);
  });

  test("concluir de novo não troca a data da primeira conclusão", async () => {
    const { db, queries } = fakeDb((c) => has(c, "maybeSingle") ? { data: { completed_at: "2026-12-01T00:00:00Z" } } : { data: [] });
    await completeCalendarActivity("emp", "a1", db);
    assert.ok(has(queries[0], "is", "completed_at", null), "só atualiza o que está em aberto");
  });

  test("cada ação grava só a sua coluna, na empresa e atividade certas", async () => {
    const { db, queries } = fakeDb(() => ({ data: [{ id: "a1" }] }));
    await completeCalendarActivity("emp", "a1", db);
    await reopenCalendarActivity("emp", "a1", db);
    await rescheduleCalendarActivity("emp", "a1", "2026-12-15T22:00:00-03:00", db);
    await editCalendarActivity("emp", "a1", { type: "meeting" }, db);
    const patches = queries.map((q) => q.find((c) => c[0] === "update")![1] as Record<string, unknown>);
    assert.deepEqual(patches.map((p) => Object.keys(p)), [["completed_at"], ["completed_at"], ["due_at"], ["activity_type"]]);
    assert.equal(patches[1].completed_at, null);
    assert.equal(patches[2].due_at, "2026-12-16T01:00:00.000Z");
    for (const q of queries) assert.ok(has(q, "eq", "company_id", "emp") && has(q, "eq", "id", "a1"));
  });

  test("dado inválido nem chega ao banco", async () => {
    const { db, queries } = fakeDb(() => ({ data: [{ id: "a1" }] }));
    await assert.rejects(rescheduleCalendarActivity("emp", "a1", "2026-12-15T22:00", db));
    await assert.rejects(editCalendarActivity("emp", "a1", { title: "" }, db));
    assert.equal(queries.length, 0);
  });
});

describe("atrasadas antigas", () => {
  const now = new Date("2026-12-15T12:00:00Z");
  const overdue = { companyId: "emp", before: "2026-12-10" };
  const answer = (rows: unknown[]) => (c: Call[]) => c[0][0] === "rpc" ? team : { data: rows, count: rows.length };

  test("só em aberto, antes do começo do dia em Fortaleza, no formato da consulta por período", async () => {
    const { db, queries } = fakeDb(answer([row()]));
    const [item] = await fetchOverdueActivities(overdue, db, now);
    assert.equal(item.owner_name, "Bruna");
    assert.equal(item.client_name, "Cliente");
    const q = queries.find((x) => x[0][0] === "from")!;
    assert.ok(has(q, "eq", "company_id", "emp"));
    assert.ok(has(q, "is", "completed_at", null));
    assert.ok(has(q, "lt", "due_at", "2026-12-10T03:00:00.000Z"));
    assert.ok(has(q, "order", "due_at"), "mais antigas primeiro");
    assert.ok(!q.some((c) => c[0] === "eq" && c[1] === "owner_id"));
  });

  test("dia no futuro nunca inclui o que ainda não venceu; filtro de vendedor", async () => {
    const { db, queries } = fakeDb(answer([]));
    await fetchOverdueActivities({ ...overdue, before: "2027-01-01", ownerId: "u9" }, db, now);
    const q = queries.find((x) => x[0][0] === "from")!;
    assert.ok(has(q, "lt", "due_at", now.toISOString()));
    assert.ok(has(q, "eq", "owner_id", "u9"));
    await assert.rejects(fetchOverdueActivities({ ...overdue, before: "ontem" }, db, now), /Data inválida/);
  });

  test("devolve no máximo o limite, sem contar as arquivadas", async () => {
    const gone = { name: "Cliente", archived_at: "2026-01-01T00:00:00Z" };
    const rows = Array.from({ length: OVERDUE_LIMIT + 60 }, (_, i) => row({ id: `a${i}`, ...(i < 50 ? { client: gone } : {}) }));
    const result = await fetchOverdueActivities(overdue, fakeDb(answer(rows)).db, now);
    assert.equal(result.length, OVERDUE_LIMIT);
    assert.equal(result[0].id, "a50");
  });
});

describe("criar atividade", () => {
  const input = { companyId: "emp", type: "call" as const, title: "  Ligar  ", dueAt: "2026-12-15T22:00:00-03:00" };
  const answer = (c: Call[]) => c[0][1] === "opportunities" ? { data: { client_id: "c1" } } : { data: { id: "novo" } };
  const inserted = (queries: Call[][]) => queries.flat().find((c) => c[0] === "insert")![1] as Record<string, unknown>;

  test("só com cliente", async () => {
    const { db, queries } = fakeDb(answer);
    assert.equal(await createCalendarActivity({ ...input, clientId: "c7" }, db), "novo");
    assert.equal(queries.length, 1);
    assert.deepEqual(inserted(queries), {
      company_id: "emp", opportunity_id: null, client_id: "c7", title: "Ligar", activity_type: "call", description: null,
      due_at: "2026-12-16T01:00:00.000Z", owner_id: null,
    });
  });

  test("com oportunidade, grava o cliente dela e o responsável informado", async () => {
    const { db, queries } = fakeDb(answer);
    await createCalendarActivity({ ...input, opportunityId: "o1", ownerId: "u1", description: " obs " }, db);
    const row = inserted(queries);
    assert.deepEqual([row.opportunity_id, row.client_id, row.owner_id, row.description], ["o1", "c1", "u1", "obs"]);
  });

  test("recusa sem vínculo, cliente de outra oportunidade, oportunidade invisível e dado inválido", async () => {
    const { db, queries } = fakeDb(answer);
    await assert.rejects(createCalendarActivity(input, db), /cliente ou uma oportunidade/);
    await assert.rejects(createCalendarActivity({ ...input, opportunityId: "", clientId: "" }, db), /cliente ou uma oportunidade/);
    await assert.rejects(createCalendarActivity({ ...input, clientId: "c1", title: " " }, db), /título/);
    await assert.rejects(createCalendarActivity({ ...input, clientId: "c1", dueAt: "2026-12-15T22:00" }, db), /Data e hora/);
    assert.equal(queries.length, 0);
    await assert.rejects(createCalendarActivity({ ...input, opportunityId: "o1", clientId: "outro" }, db), /não é o desta/);
    const hidden = fakeDb(() => ({ data: null }));
    await assert.rejects(createCalendarActivity({ ...input, opportunityId: "o1" }, hidden.db), /Oportunidade não encontrada/);
    assert.ok(![...queries, ...hidden.queries].flat().some((c) => c[0] === "insert"));
  });

  test("a recusa de reabrir chega com o motivo do banco", async () => {
    const message = "Este negócio passou para outra pessoa";
    const { db } = fakeDb(() => ({ error: { message, code: "42501", hint: "reopen_not_allowed" } as { message: string; code: string } }));
    await assert.rejects(reopenCalendarActivity("emp", "a1", db), (e) => e instanceof CalendarError && e.message === message);
  });
});

describe("faixa de datas (A1)", () => {
  const bad = ["1999-12-31T23:59:00-03:00", "2101-01-01T00:00:00-03:00"];
  const range = /entre 01\/01\/2000 e 31\/12\/2100/;

  test("criar e mudar data recusam antes de chamar o banco", async () => {
    const { db, queries } = fakeDb(() => ({}));
    for (const dueAt of bad) {
      await assert.rejects(createCalendarActivity({ companyId: "emp", clientId: "c1", type: "call", title: "Ligar", dueAt }, db), range);
      await assert.rejects(rescheduleCalendarActivity("emp", "a1", dueAt, db), range);
    }
    for (const dueAt of ["infinity", "-infinity", "20000-01-01T00:00:00Z"]) {
      await assert.rejects(rescheduleCalendarActivity("emp", "a1", dueAt, db), /inválidas/);
    }
    assert.equal(queries.length, 0);
  });

  test("os dois extremos da faixa são aceitos", async () => {
    const { db } = fakeDb(() => ({ data: [{ id: "a1" }] }));
    await rescheduleCalendarActivity("emp", "a1", "2000-01-01T00:00:00-03:00", db);
    await rescheduleCalendarActivity("emp", "a1", "2100-12-31T23:59:00-03:00", db);
  });

  test("addActivity (funil) também recusa, sem precisar de banco", async () => {
    for (const dueAt of [...bad, "infinity", "ontem"]) {
      await assert.rejects(addActivity({
        companyId: "emp", opportunityId: "o1", clientId: "c1", type: "call", title: "Ligar",
        description: null, dueAt, ownerId: null, completed: false,
      }), (e) => e instanceof PipelineError && range.test(e.message));
    }
  });
});

describe("mensagens de erro (B1)", () => {
  const failing = (error: { message: string; code?: string; hint?: string }) => fakeDb(() => ({ error })).db;
  const message = async (error: { message: string; code?: string; hint?: string }) => {
    try {
      await reopenCalendarActivity("emp", "a1", failing(error));
    } catch (e) {
      assert.ok(e instanceof CalendarError);
      return e.message;
    }
    assert.fail("deveria recusar");
  };

  test("falha de rede de cada navegador vira português", async () => {
    for (const text of [
      "TypeError: Failed to fetch", "TypeError: fetch failed", "TypeError: Load failed",
      "TypeError: NetworkError when attempting to fetch resource.", "AbortError: This operation was aborted",
    ]) {
      assert.equal(await message({ message: text, code: "" }), OFFLINE_MESSAGE, text);
    }
  });

  test("com o cliente real do Supabase e servidor fora do ar", async () => {
    const db = createClient("http://127.0.0.1:9", "chave-publica-falsa").schema("crm") as unknown as Db;
    await assert.rejects(rescheduleCalendarActivity("emp", "a1", "2026-12-15T10:00:00-03:00", db),
      (e) => e instanceof CalendarError && e.message === OFFLINE_MESSAGE && e.code === "network");
  });

  test("outros textos em inglês não passam; os do CRM passam", async () => {
    assert.match(await message({ message: 'new row violates check constraint "x"', code: "23514" }), /Tente de novo/);
    assert.match(await message({ message: "JWT expired", code: "PGRST301" }), /sessão expirou/);
    assert.match(await message({ message: "Bad Gateway" }), /Tente de novo/);
    assert.match(await message({ message: 'violates check constraint "activities_due_at_date_range"', code: "23514" }), /31\/12\/2100/);
    const owner = "O responsável precisa ser um membro comercial ativo da empresa";
    assert.equal(await message({ message: owner, code: "23503" }), owner);
    const locked = "Este negócio passou para outra pessoa: não dá para alterar";
    assert.equal(await message({ message: locked, code: "42501", hint: "done_task_locked" }), locked);
  });
});

describe("atrasadas: saber se ficou alguma de fora (B2)", () => {
  const overdue = { companyId: "emp", before: "2026-12-15" };
  const load = async (total: number) => {
    const rows = Array.from({ length: total }, (_, i) => row({ id: `a${i}` }));
    const { db } = fakeDb((c) => {
      if (c[0][0] === "rpc") return team;
      const range = c.find((x) => x[0] === "range")!;
      return { data: rows.slice(range[1] as number, (range[2] as number) + 1), count: rows.length };
    });
    return fetchOverdueActivities(overdue, db, new Date("2026-12-20T12:00:00Z"));
  };

  test("com exatamente 200 não sobra nada; com 201 sobra", async () => {
    for (const [total, shown, more] of [[0, 0, undefined], [200, 200, undefined], [201, 200, true]] as const) {
      const result = await load(total);
      assert.deepEqual([result.length, result.hasMore], [shown, more], String(total));
    }
  });
});
