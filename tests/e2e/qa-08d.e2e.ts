/**
 * QA 08d: segurança de Configurações parte 1, no Supabase de DESENVOLVIMENTO.
 * Perfil da empresa, listas, logo (Storage), Minha conta e funções. Só API (sem tela).
 * Rodar: node --env-file=../Lion-CRM/.env.e2e.local --import tsx --test --test-concurrency=1 tests/e2e/qa-08d.e2e.ts
 * Limpeza: itens de lista nascem com "[E2E]" e terminam desativados (a lista não tem DELETE);
 * o perfil da empresa volta ao estado de antes; contas de QA são excluídas; a logo de teste é removida.
 */
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { account, adminA, COMPANY_A as A, COMPANY_B as B, crm, mk, signIn, excluir, URL_, type Account, type Row, type Session } from "./fase051-contas.ts";

const env = process.env;
const RUN = `q08d${Date.now().toString(36)}`;
const BUCKET = "crm-company-logos";
// PNG 1x1 válido
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");

let admin: Session, seller: Session, adminB: Session, noMember: Session;
let manager: Account, supervisor: Account;
let original: Row | null = null;
const uploaded: string[] = [];

const denied = (r: { error: { message: string; code?: string } | null; data?: unknown }, what: string) =>
  assert.ok(r.error, `${what}: deveria ter sido recusado`);

before(async () => {
  admin = await adminA();
  seller = await signIn(env.E2E_EMAIL!, env.E2E_PASSWORD!);
  adminB = await signIn(env.CRM_TEST_ADMIN_B_EMAIL!, env.CRM_TEST_ADMIN_B_PASSWORD!);
  noMember = await signIn(env.CRM_TEST_NO_MEMBER_EMAIL!, env.CRM_TEST_NO_MEMBER_PASSWORD!);
  manager = await account(admin, "q08d-ger", "[E2E] QA 08d Gerente", "manager");
  supervisor = await account(admin, "q08d-sup", "[E2E] QA 08d Supervisor", "supervisor");
  const r = await crm(admin).from("company_profiles").select("*").eq("company_id", A).maybeSingle();
  assert.equal(r.error, null);
  original = r.data as Row | null;
});

after(async () => {
  for (const p of uploaded) await admin.c.storage.from(BUCKET).remove([p]);
  for (const kind of ["lead_sources", "loss_reasons", "project_types"] as const) {
    const rows = (await crm(admin).from(kind).select("id").eq("company_id", A).like("name", `[E2E] ${RUN}%`)).data ?? [];
    for (const x of rows as Row[]) await crm(admin).from(kind).update({ is_active: false }).eq("id", x.id as string);
  }
  const blank = { company_id: A, legal_name: null, cnpj: null, postal_code: null, street: null, street_number: null, complement: null,
    district: null, city: null, state: null, phone: null, email: null, website: null, instagram: null, facebook: null, linkedin: null,
    youtube: null, logo_path: null };
  if (original) {
    const keep: Row = { company_id: A };
    for (const k of Object.keys(blank)) if (k !== "company_id") keep[k] = original[k] ?? null;
    await crm(admin).from("company_profiles").upsert(keep, { onConflict: "company_id" });
  } else {
    await crm(admin).from("company_profiles").upsert(blank, { onConflict: "company_id" });
  }
  await excluir(admin, [manager?.id, supervisor?.id].filter(Boolean) as string[]);
});

test("perfil da empresa: só o admin grava; outros e outra empresa não", async () => {
  for (const [who, s] of [["vendedor", seller], ["supervisor", supervisor], ["gerente", manager], ["admin de outra empresa", adminB], ["sem vínculo", noMember]] as const) {
    const ins = await crm(s).from("company_profiles").upsert({ company_id: A, legal_name: `[E2E] ${RUN} ${who}` }, { onConflict: "company_id" }).select();
    assert.ok(ins.error || (ins.data ?? []).length === 0, `${who} gravou o perfil`);
  }
  const check = await crm(admin).from("company_profiles").select("legal_name").eq("company_id", A).maybeSingle();
  assert.ok(!String((check.data as Row | null)?.legal_name ?? "").includes(RUN), "o perfil foi alterado por quem não é admin");
  // leitura: membros leem; fora da empresa não
  assert.equal((await crm(seller).from("company_profiles").select("company_id").eq("company_id", A)).error, null);
  assert.equal(((await crm(adminB).from("company_profiles").select("company_id").eq("company_id", A)).data ?? []).length, 0, "admin de B lê o perfil de A");
  assert.equal(((await mk().schema("crm").from("company_profiles").select("company_id")).data ?? []).length, 0, "anônimo lê perfil");
  // não apaga
  denied(await crm(admin).from("company_profiles").delete().eq("company_id", A), "apagar perfil");
});

test("perfil da empresa: validações do banco", async () => {
  const bad = async (patch: Row, hint: string) => {
    const r = await crm(admin).from("company_profiles").upsert({ company_id: A, ...patch }, { onConflict: "company_id" });
    assert.ok(r.error, `aceitou ${JSON.stringify(patch)}`);
    assert.equal((r.error as { hint?: string }).hint, hint, `${JSON.stringify(patch)}: ${r.error?.message}`);
  };
  await bad({ cnpj: "11.111.111/1111-11" }, "invalid_cnpj");
  await bad({ website: "javascript:alert(1)" }, "invalid_website");
  await bad({ website: "ftp://x.com" }, "invalid_website");
  await bad({ instagram: "javascript:alert(1)" }, "invalid_social");
  await bad({ facebook: "<script>x</script>" }, "invalid_social");
  await bad({ email: "nao-e-email" }, "invalid_email");
  await bad({ phone: "abc" }, "invalid_phone");
  await bad({ postal_code: "123" }, "invalid_postal_code");
  await bad({ state: "XYZ" }, "invalid_state");
  await bad({ timezone: "UTC" }, "invalid_timezone");
  await bad({ logo_path: `${B}/logo.png` }, "invalid_logo_path");
  await bad({ logo_path: `${A}/../${B}/x.png` }, "invalid_logo_path");
  await bad({ logo_path: `${A}/a/b.png` }, "invalid_logo_path");
  // troca de empresa por update
  const move = await crm(admin).from("company_profiles").update({ company_id: B }).eq("company_id", A).select();
  assert.ok(move.error || (move.data ?? []).length === 0, "trocou a empresa do perfil");
  // dado válido grava e normaliza (CNPJ com pontuação)
  const ok = await crm(admin).from("company_profiles").upsert({ company_id: A, legal_name: `[E2E] ${RUN} <b>x</b>`, cnpj: "11.222.333/0001-81", website: "lionengenharia.com.br", instagram: "@lion", phone: "(85) 99999-1234", postal_code: "60000-000", state: "ce", email: "A@B.com" }, { onConflict: "company_id" }).select().single();
  assert.equal(ok.error, null, ok.error?.message);
});

test("listas: vendedor e supervisor só leem; gerente grava; ninguém apaga; 'Outro' protegido; sem cruzar empresa", async () => {
  for (const kind of ["lead_sources", "loss_reasons", "project_types"] as const) {
    const name = `[E2E] ${RUN} ${kind}`;
    for (const [who, s] of [["vendedor", seller], ["supervisor", supervisor]] as const) {
      const r = await crm(s).from(kind).insert({ company_id: A, name: `${name} ${who}` }).select();
      assert.ok(r.error || (r.data ?? []).length === 0, `${who} incluiu em ${kind}`);
    }
    assert.equal((await crm(seller).from(kind).select("id").eq("company_id", A)).error, null, "vendedor lê a lista");
    const mine = await crm(manager).from(kind).insert({ company_id: A, name }).select().single();
    assert.equal(mine.error, null, `gerente incluir em ${kind}: ${mine.error?.message}`);
    const id = (mine.data as Row).id as string;
    // vendedor não altera
    const up = await crm(seller).from(kind).update({ name: `${name} X` }).eq("id", id).select();
    assert.ok(up.error || (up.data ?? []).length === 0, `vendedor renomeou em ${kind}`);
    // duplicado
    const dup = await crm(manager).from(kind).insert({ company_id: A, name }).select();
    assert.equal((dup.error as { hint?: string } | null)?.hint, "duplicate_name", `duplicado em ${kind}: ${dup.error?.message}`);
    // nome vazio / gigante
    assert.ok((await crm(manager).from(kind).insert({ company_id: A, name: "   " })).error, "nome vazio aceito");
    // empresa B
    denied(await crm(admin).from(kind).insert({ company_id: B, name: `${name} B` }), `admin A incluiu na empresa B (${kind})`);
    // mover item para outra empresa
    const mv = await crm(admin).from(kind).update({ company_id: B }).eq("id", id).select();
    assert.ok(mv.error || (mv.data ?? []).length === 0, `moveu item de empresa (${kind})`);
    // admin B não vê
    assert.equal(((await crm(adminB).from(kind).select("id").eq("id", id)).data ?? []).length, 0, `admin B lê item de A (${kind})`);
    // ninguém apaga
    const del = await crm(admin).from(kind).delete().eq("id", id).select();
    assert.ok(del.error || (del.data ?? []).length === 0, `apagou item (${kind})`);
    // desativar funciona
    assert.equal((await crm(manager).from(kind).update({ is_active: false }).eq("id", id)).error, null);
  }
  // "Outro"
  for (const kind of ["loss_reasons", "project_types"] as const) {
    const other = ((await crm(admin).from(kind).select("id,is_other,is_active").eq("company_id", A).eq("is_other", true)).data ?? []) as Row[];
    assert.equal(other.length, 1, `deve haver exatamente um "Outro" em ${kind}`);
    const id = other[0].id as string;
    const ren = await crm(admin).from(kind).update({ name: `[E2E] ${RUN} renomeado` }).eq("id", id).select();
    assert.ok(ren.error || (ren.data ?? []).length === 0, `renomeou o Outro (${kind})`);
    const off = await crm(admin).from(kind).update({ is_active: false }).eq("id", id).select();
    assert.ok(off.error || (off.data ?? []).length === 0, `desativou o Outro (${kind})`);
    const second = await crm(admin).from(kind).insert({ company_id: A, name: "Outro", is_other: true }).select();
    assert.ok(second.error, `segundo Outro em ${kind}`);
  }
});

test("logo: só o admin da empresa envia, só PNG/JPG/WebP até 1 MB, só na pasta da empresa", async () => {
  const bucket = (s: { c: ReturnType<typeof mk> }) => s.c.storage.from(BUCKET);
  const png = new Blob([PNG], { type: "image/png" });
  const name = (company: string, tail = `qa-${RUN}.png`) => `${company}/${tail}`;
  for (const [who, s] of [["vendedor", seller], ["supervisor", supervisor], ["gerente", manager], ["admin de B", adminB], ["sem vínculo", noMember]] as const) {
    const r = await bucket(s).upload(name(A, `qa-${RUN}-${who.replace(/\W/g, "")}.png`), png, { contentType: "image/png" });
    assert.ok(r.error, `${who} enviou logo para a pasta de A`);
  }
  const anon = await bucket({ c: mk() }).upload(name(A), png, { contentType: "image/png" });
  assert.ok(anon.error, "anônimo enviou logo");
  assert.ok((await bucket(admin).upload(name(B), png, { contentType: "image/png" })).error, "admin de A enviou para a pasta de B");
  assert.ok((await bucket(admin).upload(`${A}/sub/x-${RUN}.png`, png, { contentType: "image/png" })).error, "subpasta aceita");
  assert.ok((await bucket(admin).upload(`x-${RUN}.png`, png, { contentType: "image/png" })).error, "arquivo fora de pasta aceito");
  assert.ok((await bucket(admin).upload(`${A}/../x-${RUN}.png`, png, { contentType: "image/png" })).error, "caminho com .. aceito");
  const html = await bucket(admin).upload(name(A, `qa-${RUN}.html`), new Blob(["<script>alert(1)</script>"], { type: "text/html" }), { contentType: "text/html" });
  assert.ok(html.error, "HTML aceito no bucket de logo");
  const svg = await bucket(admin).upload(name(A, `qa-${RUN}.svg`), new Blob(["<svg xmlns='http://www.w3.org/2000/svg'><script>1</script></svg>"], { type: "image/svg+xml" }), { contentType: "image/svg+xml" });
  assert.ok(svg.error, "SVG aceito no bucket de logo");
  const big = await bucket(admin).upload(name(A, `qa-${RUN}-big.png`), new Blob([Buffer.alloc(1024 * 1024 + 10, 1)], { type: "image/png" }), { contentType: "image/png" });
  assert.ok(big.error, "logo acima de 1 MB aceita");

  // admin da empresa: envia e o link público abre
  const path = name(A);
  const up = await bucket(admin).upload(path, png, { contentType: "image/png" });
  assert.equal(up.error, null, up.error?.message);
  uploaded.push(path);
  const url = admin.c.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
  assert.ok(url.startsWith(URL_), "link público fora do projeto de dev");
  const res = await fetch(url);
  assert.equal(res.status, 200);
  assert.match(res.headers.get("content-type") ?? "", /^image\/png/);
  // listar a pasta: ninguém lista
  for (const [who, s] of [["admin", admin], ["vendedor", seller], ["admin de B", adminB]] as const) {
    const l = await bucket(s).list(A);
    assert.ok(l.error || (l.data ?? []).length === 0, `${who} listou a pasta da empresa`);
  }
  // quem não é admin não troca nem apaga
  const over = await bucket(seller).upload(path, png, { contentType: "image/png", upsert: true });
  assert.ok(over.error, "vendedor sobrescreveu a logo");
  await bucket(seller).remove([path]);
  assert.equal((await fetch(url)).status, 200, "vendedor apagou a logo");
  await bucket(adminB).remove([path]);
  assert.equal((await fetch(url)).status, 200, "admin de B apagou a logo");
  // admin A grava como logo do perfil e o caminho aceito; link de outra empresa não
  const set = await crm(admin).from("company_profiles").upsert({ company_id: A, logo_path: path }, { onConflict: "company_id" }).select();
  assert.equal(set.error, null, set.error?.message);
  // remove (admin)
  const rm = await bucket(admin).remove([path]);
  const after = await fetch(url);
  console.log(`# remoção da logo de teste pelo admin: erro=${rm.error?.message ?? "nenhum"}, status do link depois=${after.status}`);
});

test("Minha conta e funções: cada um só mexe no que é seu; anônimo e outros recusados", async () => {
  const anon = mk();
  denied(await anon.schema("crm").rpc("my_account", { p_company_id: A }), "anônimo my_account");
  denied(await anon.schema("crm").rpc("update_my_name", { p_company_id: A, p_full_name: "Hacker" }), "anônimo update_my_name");
  const mine = await crm(seller).rpc("my_account", { p_company_id: A });
  assert.equal(mine.error, null, mine.error?.message);
  const rows = (mine.data ?? []) as Row[];
  assert.equal(rows.length, 1);
  assert.equal(String(rows[0].email).toLowerCase(), env.E2E_EMAIL!.toLowerCase());
  assert.deepEqual(Object.keys(rows[0]).sort(), ["can_change_password", "commercial_role", "email", "full_name", "job_title"]);
  assert.equal(((await crm(seller).rpc("my_account", { p_company_id: B })).data ?? []).length, 0, "vendedor lê conta na empresa B");
  assert.equal(((await crm(adminB).rpc("my_account", { p_company_id: A })).data ?? []).length, 0, "admin de B lê conta em A");
  denied(await crm(seller).rpc("update_my_name", { p_company_id: B, p_full_name: "Nome Novo" }), "update_my_name em empresa onde não é membro");
  denied(await crm(adminB).rpc("update_my_name", { p_company_id: A, p_full_name: "Nome Novo" }), "update_my_name de quem é de outra empresa");
  const short = await crm(manager).rpc("update_my_name", { p_company_id: A, p_full_name: "A" });
  assert.equal((short.error as { hint?: string } | null)?.hint, "invalid_name");
  assert.ok((await crm(manager).rpc("update_my_name", { p_company_id: A, p_full_name: "x".repeat(121) })).error, "nome de 121 caracteres aceito");
  const before = ((await crm(admin).rpc("list_company_members", { p_company_id: A })).data ?? []) as Row[];
  const ren = await crm(manager).rpc("update_my_name", { p_company_id: A, p_full_name: `  [E2E]   ${RUN}   Gerente  ` });
  assert.equal(ren.error, null, ren.error?.message);
  assert.equal(ren.data, `[E2E] ${RUN} Gerente`);
  const afterM = ((await crm(admin).rpc("list_company_members", { p_company_id: A })).data ?? []) as Row[];
  const diff = afterM.filter((m) => before.find((b) => b.user_id === m.user_id)?.full_name !== m.full_name).map((m) => m.user_id);
  assert.deepEqual(diff, [manager.id], "o nome de outra pessoa mudou");
  // cargo não muda pela função de nome
  const role = ((await crm(manager).rpc("my_account", { p_company_id: A })).data as Row[])[0].commercial_role;
  assert.equal(role, "manager");
  // senha: conta criada pelo CRM pode, conta do Lion Systems / super admin não (informativo)
  console.log(`# can_change_password: vendedor=${rows[0].can_change_password}, gerente(QA)=${((await crm(manager).rpc("my_account", { p_company_id: A })).data as Row[])[0].can_change_password}`);
});

test("funções internas fora da API de quem não deve", async () => {
  for (const fn of ["add_default_lists", "ensure_other_items", "setup_company_defaults"] as const) {
    denied(await mk().schema("crm").rpc(fn, { p_company_id: A }), `anônimo ${fn}`);
    for (const [who, s] of [["vendedor", seller], ["supervisor", supervisor], ["admin de B", adminB], ["sem vínculo", noMember]] as const) {
      denied(await crm(s).rpc(fn, { p_company_id: A }), `${who} ${fn}`);
    }
  }
  for (const fn of ["tg_company_profile", "tg_list_item", "logo_company_id", "clean_text"]) {
    const r = await mk().schema("crm").rpc(fn, {});
    assert.ok(r.error, `anônimo chamou ${fn}`);
  }
});

test("motivo de perda: item de outra empresa, inexistente ou desativado não passa pelo move_opportunity", async () => {
  const made = (await crm(admin).rpc("create_opportunity", {
    p_company_id: A, p_client_id: null,
    p_client: { name: `[E2E] ${RUN} cliente`, client_type: "pf", phone: "85977776666" },
    p_opportunity: { title: `[E2E] ${RUN} card`, estimated_value: "100" },
  }));
  assert.equal(made.error, null, made.error?.message);
  const opp = made.data as Row;
  try {
    const stages = ((await crm(admin).from("pipeline_stages").select("id,stage_type,name").eq("pipeline_id", opp.pipeline_id as string)).data ?? []) as Row[];
    const lost = stages.find((s) => s.stage_type === "lost")!;
    const ghost = "00000000-0000-4000-8000-000000000001";
    const r1 = await crm(admin).rpc("move_opportunity", { p_opportunity_id: opp.id, p_to_stage_id: lost.id, p_expected_stage_id: opp.stage_id, p_lost_reason: "Teste QA 08d", p_lost_reason_id: ghost });
    assert.ok(r1.error, "aceitou motivo inexistente");
    // desativado
    const it = await crm(admin).from("loss_reasons").insert({ company_id: A, name: `[E2E] ${RUN} motivo`, category: "Preço" }).select().single();
    assert.equal(it.error, null, it.error?.message);
    const rid = (it.data as Row).id as string;
    await crm(admin).from("loss_reasons").update({ is_active: false }).eq("id", rid);
    const r2 = await crm(admin).rpc("move_opportunity", { p_opportunity_id: opp.id, p_to_stage_id: lost.id, p_expected_stage_id: opp.stage_id, p_lost_reason: "x", p_lost_reason_id: rid });
    assert.ok(r2.error, "aceitou motivo desativado");
    assert.equal((r2.error as { hint?: string }).hint, "inactive_item");
    // sem motivo
    assert.ok((await crm(admin).rpc("move_opportunity", { p_opportunity_id: opp.id, p_to_stage_id: lost.id, p_expected_stage_id: opp.stage_id })).error, "perdeu sem motivo");
    // vendedor sem papel
    assert.ok((await crm(seller).rpc("move_opportunity", { p_opportunity_id: opp.id, p_to_stage_id: lost.id, p_expected_stage_id: opp.stage_id, p_lost_reason: "Teste QA 08d" })).error, "vendedor fora do card moveu");
    // motivo válido de item ativo: grava id + texto
    await crm(admin).from("loss_reasons").update({ is_active: true }).eq("id", rid);
    const okMove = await crm(admin).rpc("move_opportunity", { p_opportunity_id: opp.id, p_to_stage_id: lost.id, p_expected_stage_id: opp.stage_id, p_lost_reason_id: rid });
    assert.equal(okMove.error, null, okMove.error?.message);
    const got = (okMove.data as Row);
    assert.equal(got.lost_reason_id, rid);
    assert.equal(got.lost_reason, `[E2E] ${RUN} motivo`);
    // renomear acompanha
    await crm(admin).from("loss_reasons").update({ name: `[E2E] ${RUN} motivo2` }).eq("id", rid);
    const again = (await crm(admin).from("opportunities").select("lost_reason").eq("id", opp.id as string).single()).data as Row;
    assert.equal(again.lost_reason, `[E2E] ${RUN} motivo2`, "renomear não acompanhou o negócio antigo");
    // reabrir limpa o motivo
    const open = stages.find((s) => s.stage_type === "open")!;
    const back = await crm(admin).rpc("move_opportunity", { p_opportunity_id: opp.id, p_to_stage_id: open.id, p_expected_stage_id: lost.id });
    assert.equal(back.error, null, back.error?.message);
    assert.equal((back.data as Row).lost_reason, null);
    assert.equal((back.data as Row).lost_reason_id, null);
  } finally {
    const now = new Date().toISOString();
    await crm(admin).from("opportunities").update({ archived_at: now }).eq("id", opp.id as string);
    await crm(admin).from("clients").update({ archived_at: now }).eq("id", opp.client_id as string);
  }
});
