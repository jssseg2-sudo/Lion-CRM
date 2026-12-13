/** Fase 06a: o serviço do calendário com um banco de mentira (confere o que ele pede e o que devolve). */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import {
  CalendarError, completeCalendarActivity, editCalendarActivity, fetchCalendarActivities, PAGE_SIZE,
  rescheduleCalendarActivity, reopenCalendarActivity,
} from "../src/modules/calendar/services/calendar-service.ts";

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
