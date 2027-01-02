import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";

/** CP-342 · who can see and do what: saved items, the Ask switch, limits and patient messages. */
const HISTORY = path.join(__dirname, "../../../db/history/checkpoint-342-ask-profile");
const read = (p: string) => fs.readFileSync(p, "utf8");
const BASE = read(path.join(__dirname, "fixtures/live-baseline.sql"));
const UP = read(path.join(HISTORY, "01_ask_profile.sql")), DOWN = read(path.join(HISTORY, "00_rollback_cp342.sql"));
// What CP-342 needs beyond the CP-336 fixture, with the same shapes as the live database.
const EXTRA = `
  alter table profiles add column phone text;
  alter table businesses add column slug text, add column layout_preset text, add column status text default 'active', add column is_demo boolean default false,
    add column medspa_config jsonb default '{}', add column hero_image_url text;
  alter table business_memberships add column joined_at timestamptz default now();
  alter table notifications add column read_at timestamptz, add column push_sent_at timestamptz, add column idempotency_key text;
  create unique index notifications_idem on notifications (idempotency_key) where idempotency_key is not null;
  create function is_agency_admin() returns boolean language sql stable security definer as
    $$ select exists (select 1 from public.business_users where user_id = auth.uid() and role = 'agency_admin') $$;`;

const id = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
const PAT = id(1), PAM = id(2), DESK = id(3), BOSS = id(4), RIVAL = id(5), ADMIN = id(6), VA = id(7), A = id(10), B = id(11), V = id(12);
const MENU = JSON.stringify({ treatments: [{ id: "tr_1", name: "Facial", is_active: true }] });

let db: PGlite;
const rows = async (sql: string, args: unknown[] = []) => (await db.query<any>(sql, args)).rows;
const one = async (sql: string, args: unknown[] = []) => (await rows(sql, args))[0];
/** Runs as a signed-in person (or a visitor with no session) through the same database role the app uses. */
async function as<T>(uid: string | null, fn: () => Promise<T>): Promise<T> {
  await db.exec(`select set_config('test.uid', '${uid ?? ""}', false); set role ${uid ? "authenticated" : "anon"};`);
  try { return await fn(); } finally { await db.exec(`reset role; select set_config('test.uid', '', false);`); }
}
const call = (uid: string | null, fn: string, ...args: unknown[]) => as(uid, () => rows(`select * from ${fn}(${args.map((_, i) => `$${i + 1}`).join(",")})`, args));
const val = (uid: string | null, fn: string, ...args: unknown[]) => as(uid, () => one(`select ${fn}(${args.map((_, i) => `$${i + 1}`).join(",")}) as v`, args)).then((r) => r.v);
const no = (p: Promise<unknown>, re: RegExp = /denied|not allowed|sign in|not a patient/i) => assert.rejects(p, re);

async function seed() {
  const people = [[PAT, "Pat Patient"], [PAM, "Pam Patient"], [DESK, "Dana Desk"], [BOSS, "Bo Boss"], [RIVAL, "Riv Al"], [ADMIN, "Ad Min"], [VA, "Vi Ay"]];
  for (const [u, n] of people) await db.exec(`insert into auth.users values ('${u}', '${n[0]}@x.co', null); insert into profiles (id, full_name, email, phone) values ('${u}', '${n}', '${n[0]}@x.co', '+15550000000');`);
  for (const [b, s] of [[A, "alpha"], [B, "beta"]]) await db.query(
    `insert into businesses (id, name, slug, layout_preset, contact_info, medspa_config, hero_image_url) values ($1, $2, $2, 'medspa', '{"phone":"5551234"}', $3, '/h.jpg')`, [b, s, MENU]);
  await db.exec(`insert into businesses (id, name, slug, layout_preset) values ('${V}', 'arcade', 'arcade', 'venue');
    insert into business_users values ('${DESK}','${A}','business_staff'), ('${BOSS}','${A}','business_manager'), ('${RIVAL}','${B}','business_manager'), ('${ADMIN}',null,'agency_admin'), ('${VA}',null,'agency_va');
    insert into business_memberships (user_id, business_id, points_balance) values ('${PAT}','${A}',50), ('${PAM}','${A}',0), ('${PAM}','${B}',0);`);
}
const on = (b = A) => val(ADMIN, "ask_set", b, true);

before(async () => { db = new PGlite(); await db.exec(BASE); await db.exec(EXTRA); await db.exec(UP); await db.exec(UP); /* twice: safe to re-run */ });
beforeEach(async () => {
  const t = await rows(`select format('%I.%I', schemaname, tablename) as t from pg_tables where schemaname in ('public','auth')`);
  await db.exec(`truncate ${t.map((r) => r.t).join(", ")} cascade`);
  await seed();
});
after(async () => { await db.exec(DOWN); assert.equal((await one(`select count(*)::int n from pg_tables where tablename like 'ask_%' or tablename like 'patient_%' or tablename = 'medspa_saves'`)).n, 0); await db.close(); });

test("saves: only mine, at my clinics, real item keys, up to 100", async () => {
  assert.equal(await val(PAT, "medspa_set_saved", A, "t:tr_1", true), true);
  await val(PAT, "medspa_set_saved", A, "t:tr_1", true); // again: no error, no double
  assert.equal((await as(PAT, () => rows("select * from medspa_saves"))).length, 1);
  assert.equal((await as(PAM, () => rows("select * from medspa_saves"))).length, 0);
  assert.equal((await as(BOSS, () => rows("select * from medspa_saves"))).length, 0); // the clinic can't read it either
  await no(as(null, () => rows("select * from medspa_saves")));
  await no(val(PAT, "medspa_set_saved", B, "t:tr_1", true));
  await no(val(null, "medspa_set_saved", A, "t:tr_1", true));
  await no(val(PAT, "medspa_set_saved", A, "<script>", true), /check constraint/);
  await no(as(PAT, () => rows(`insert into medspa_saves values ('${PAM}','${A}','t:x')`)));
  await no(as(PAT, () => rows("delete from medspa_saves")));
  for (let i = 2; i <= 100; i++) await val(PAT, "medspa_set_saved", A, `i:${i}`, true);
  await no(val(PAT, "medspa_set_saved", A, "i:101", true), /up to 100/);
  assert.equal(await val(PAT, "medspa_set_saved", A, "t:tr_1", false), false);
  assert.equal((await one("select count(*)::int n from medspa_saves")).n, 99);
});

test("switch: off by default, Atlas turns it on first, then the manager can pause and resume", async () => {
  assert.equal(await val(null, "ask_is_on", A), false);
  await no(val(BOSS, "ask_set", A, true), /Atlas turns Ask on/);
  await no(val(DESK, "ask_set", A, true)); await no(val(PAT, "ask_set", A, true)); await no(val(RIVAL, "ask_set", A, false)); await no(val(VA, "ask_set", A, true)); await no(val(null, "ask_set", A, true));
  assert.deepEqual(await on(), { enabled: true, approved: true, admin: true, missing: [] });
  assert.equal(await val(null, "ask_is_on", A), true);
  assert.equal(await val(null, "ask_is_on", B), false);
  assert.equal((await val(BOSS, "ask_set", A, false)).enabled, false);
  assert.equal((await val(BOSS, "ask_set", A, true)).enabled, true);
  await no(val(ADMIN, "ask_set", V, true), /not a med spa/);
  await no(val(PAT, "ask_state", A));
  for (const t of ["ask_clinics", "ask_consents", "ask_daily", "ask_usage", "patient_threads"]) for (const who of [PAT, BOSS, null]) await no(as(who, () => rows(`select * from ${t}`)));
});

test("switch: needs a photo, a phone number and a menu", async () => {
  await db.query(`update businesses set contact_info = '{}', hero_image_url = null, medspa_config = '{"treatments":[{"id":"x","is_active":false}]}' where id = $1`, [A]);
  assert.deepEqual((await val(BOSS, "ask_state", A)).missing, ["photo", "phone", "menu"]);
  await no(on(), /photo, phone, menu/);
  await db.query(`update businesses set medspa_config = $2 where id = $1`, [A, JSON.stringify({ treatments: [{ id: "x" }], ask: { photo_url: "/p.jpg" }, booking: { phone: "555" } })]);
  assert.equal((await on()).enabled, true);
  await no(as(BOSS, () => rows("select ask_missing($1)", [A])));
});

test("AI limits: sign in, switch, notice, 30 a day, monthly cost", async () => {
  assert.equal(await val(PAT, "ask_take", A), "off");
  await on();
  assert.equal(await val(PAT, "ask_take", A), "consent");
  await val(PAT, "ask_agree", A);
  await no(val(PAT, "ask_agree", B));
  assert.deepEqual(await val(PAT, "ask_me", A), { agreed: true, thread: false, unread: 0 });
  assert.equal((await val(PAM, "ask_me", A)).agreed, false);
  for (let i = 0; i < 30; i++) assert.equal(await val(PAT, "ask_take", A), "ok");
  assert.equal(await val(PAT, "ask_take", A), "daily");
  assert.equal(await val(RIVAL, "ask_take", A), "signin");
  await no(val(null, "ask_take", A)); await no(val(PAT, "ask_usage_add", A, 0)); await no(val(BOSS, "ask_usage_add", A, 1));
  await val(PAM, "ask_agree", A);
  await db.query("select ask_usage_add($1, 2499)", [A]); assert.equal(await val(PAM, "ask_take", A), "ok");
  await db.query("select ask_usage_add($1, 1)", [A]); assert.equal(await val(PAM, "ask_take", A), "budget");
});

test("messages: the patient and their clinic only", async () => {
  await no(val(PAT, "patient_send", A, "hi"), /off right now/);
  await on(); await on(B);
  await val(PAT, "patient_send", A, "  Is redness normal?  "); await val(PAM, "patient_send", A, "Pam here"); await val(PAM, "patient_send", B, "Pam at beta");
  await no(val(PAT, "patient_send", B, "hi")); await no(val(null, "patient_send", A, "hi"));
  await no(val(PAT, "patient_send", A, "   "), /Write a message/); await no(val(PAT, "patient_send", A, "x".repeat(2001)), /too long/);
  const mine = await call(PAT, "patient_chat", A, 50);
  assert.deepEqual(mine.map((m) => [m.body, m.from_team, m.author_name]), [["Is redness normal?", false, null]]);
  // the same rule guards live updates (a direct read of the table)
  const seen = async (u: string) => (await as(u, () => rows("select body from patient_messages order by created_at"))).map((r) => r.body);
  assert.deepEqual(await seen(PAT), ["Is redness normal?"]);
  assert.deepEqual(await seen(PAM), ["Pam here", "Pam at beta"]);
  assert.deepEqual(await seen(DESK), ["Is redness normal?", "Pam here"]);
  assert.deepEqual(await seen(RIVAL), ["Pam at beta"]);
  assert.deepEqual(await seen(VA), []);
  await no(as(null, () => rows("select * from patient_messages")));
  await no(as(PAT, () => rows(`insert into patient_messages (business_id,user_id,from_team,body) values ('${A}','${PAT}',true,'fake reply')`)));
  await no(as(PAT, () => rows("update patient_messages set body = 'x'"))); await no(as(DESK, () => rows("delete from patient_messages")));
  for (const who of [PAT, RIVAL, VA, null]) {
    await no(call(who, "patient_inbox", A)); await no(call(who, "patient_thread_desk", A, PAT, 10)); await no(val(who, "patient_reply", A, PAT, "x"));
    await no(val(who, "patient_thread_read", A, PAT, new Date().toISOString())); await no(val(who, "patient_thread_done", A, PAT));
  }
  assert.equal(await val(RIVAL, "patient_waiting", A), 0);
  await no(val(DESK, "patient_reply", A, RIVAL, "cold message"), /not found/);
});

test("messages: reply, unread, done and read marks", async () => {
  await on();
  await val(PAT, "patient_send", A, "Hi"); await val(PAT, "patient_send", A, "Are you there?");
  assert.equal(await val(DESK, "patient_waiting", A), 1);
  let inbox = await call(DESK, "patient_inbox", A);
  assert.deepEqual([inbox.length, inbox[0].full_name, inbox[0].last_body, inbox[0].unread, inbox[0].points_balance], [1, "Pat Patient", "Are you there?", true, 50]);
  const thread = await call(DESK, "patient_thread_desk", A, PAT, 50);
  await val(DESK, "patient_thread_read", A, PAT, thread[0].created_at.toISOString());
  assert.equal((await call(DESK, "patient_inbox", A))[0].unread, true); // only the first line was on screen
  await val(DESK, "patient_reply", A, PAT, "Yes! Come by any time.");
  inbox = await call(BOSS, "patient_inbox", A);
  assert.deepEqual([inbox[0].unread, inbox[0].last_from_team, inbox[0].waiting_since], [false, true, null]);
  assert.equal((await val(PAT, "ask_me", A)).unread, 1);
  const chat = await call(PAT, "patient_chat", A, 50);
  assert.deepEqual([chat[2].from_team, chat[2].author_name], [true, "Dana Desk"]);
  assert.equal((await call(BOSS, "patient_thread_desk", A, PAT, 50))[2].mine, false);
  await val(PAT, "patient_mark_read", A, new Date(Date.now() + 1000).toISOString());
  assert.equal((await val(PAT, "ask_me", A)).unread, 0);
  assert.ok((await one("select read_at from notifications where kind = 'team_reply'")).read_at);
  await val(PAT, "patient_send", A, "Thanks!"); assert.equal(await val(DESK, "patient_waiting", A), 1);
  await val(DESK, "patient_thread_done", A, PAT); assert.equal(await val(DESK, "patient_waiting", A), 0);
});

test("alerts: staff once per burst, patient on a reply, never the text", async () => {
  await on();
  for (const m of ["My secret concern", "line two", "line three"]) await val(PAT, "patient_send", A, m);
  let n = await rows("select user_id, kind, title, body, link_path from notifications order by user_id");
  assert.deepEqual(n.map((x) => x.user_id), [DESK, BOSS]);
  assert.ok(n.every((x) => x.link_path === "/alpha/desk?view=messages" && !/secret|Pat/.test(x.title + x.body)));
  await val(DESK, "patient_reply", A, PAT, "private answer"); await val(DESK, "patient_reply", A, PAT, "and another");
  n = await rows("select * from notifications where kind = 'team_reply'");
  assert.deepEqual(n.map((x) => [x.user_id, x.title, x.link_path]), [[PAT, "alpha replied", "/alpha/ask?team=1"]]);
  assert.ok(!/private/.test(n[0].title + n[0].body));
  await val(PAT, "patient_send", A, "new question"); // the team answered since, so this one rings again
  assert.equal((await one("select count(*)::int n from notifications where kind = 'patient_message'")).n, 4);
});

test("messages: 20 an hour", async () => {
  await on();
  for (let i = 0; i < 20; i++) await val(PAT, "patient_send", A, `m${i}`);
  await no(val(PAT, "patient_send", A, "one more"), /call the clinic/);
});

test("admin overview: Atlas admins only, counts but never words", async () => {
  await on(); await val(PAT, "patient_send", A, "My secret concern"); await db.query("select ask_usage_add($1, 3.25)", [A]);
  const list = await val(ADMIN, "ask_admin_overview");
  assert.deepEqual(list.map((c: any) => [c.slug, c.enabled, c.waiting, c.questions, c.cents]), [["alpha", true, 1, 1, 3.3], ["beta", false, 0, 0, 0]]);
  assert.ok(!/secret|Pat/.test(JSON.stringify(list)));
  for (const who of [PAT, BOSS, VA, null]) await no(val(who, "ask_admin_overview"));
});

test("deleting an account removes saves, questions, consent and messages", async () => {
  await on(); await val(PAT, "patient_send", A, "hi"); await val(DESK, "patient_reply", A, PAT, "hello"); await val(PAT, "ask_agree", A); await val(PAT, "ask_take", A); await val(PAT, "medspa_set_saved", A, "t:tr_1", true);
  await val(PAM, "patient_send", A, "stays"); await val(DESK, "patient_reply", A, PAM, "also stays");
  await db.exec(`delete from auth.users where id = '${PAT}'`);
  for (const t of ["medspa_saves", "ask_consents", "ask_daily"]) assert.equal((await one(`select count(*)::int n from ${t}`)).n, 0, t);
  assert.equal((await one("select count(*)::int n from patient_messages")).n, 2);
  await db.exec(`delete from auth.users where id = '${DESK}'`); // staff leaving keeps the conversation, without a name
  const c = await call(PAM, "patient_chat", A, 9); assert.deepEqual(c.map((m) => m.body), ["stays", "also stays"]);
});
