import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";

/** CP-343 · Ask is on for every med spa that's ready for it, and nobody's message goes unseen. Runs on top of CP-342. */
const dir = (p: string) => path.join(__dirname, "../../../db/history", p);
const read = (p: string) => fs.readFileSync(p, "utf8");
const UP = read(dir("checkpoint-343-ask-everywhere/01_ask_everywhere.sql")), DOWN = read(dir("checkpoint-343-ask-everywhere/00_rollback_cp343.sql"));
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
const PAT = id(1), DESK = id(3), BOSS = id(4), ADMIN = id(6), ADMIN2 = id(7), A = id(10), NOTEAM = id(11), V = id(12), BARE = id(13);
const MENU = JSON.stringify({ treatments: [{ id: "tr_1", name: "Facial", is_active: true }] });

let db: PGlite;
const rows = async (sql: string, args: unknown[] = []) => (await db.query<any>(sql, args)).rows;
const val = async (uid: string | null, fn: string, ...args: unknown[]) => {
  await db.exec(`select set_config('test.uid', '${uid ?? ""}', false); set role ${uid ? "authenticated" : "anon"};`);
  try { return (await rows(`select ${fn}(${args.map((_, i) => `$${i + 1}`).join(",")}) as v`, args))[0].v; } finally { await db.exec(`reset role; select set_config('test.uid', '', false);`); }
};
const alerted = async () => (await rows("select user_id, title, body, link_path from notifications where kind = 'patient_message' order by user_id"));

before(async () => {
  db = new PGlite();
  for (const s of [read(path.join(__dirname, "fixtures/live-baseline.sql")), EXTRA, read(dir("checkpoint-342-ask-profile/01_ask_profile.sql")), UP, UP]) await db.exec(s);
});
beforeEach(async () => {
  const t = await rows(`select format('%I.%I', schemaname, tablename) as t from pg_tables where schemaname in ('public','auth')`);
  await db.exec(`truncate ${t.map((r) => r.t).join(", ")} cascade`);
  for (const u of [PAT, DESK, BOSS, ADMIN, ADMIN2]) await db.exec(`insert into auth.users values ('${u}', '${u}@x.co', null); insert into profiles (id, full_name, email) values ('${u}', 'Some One', '${u}@x.co');`);
  for (const [b, s, preset, menu, hero] of [[A, "alpha", "medspa", MENU, "/h.jpg"], [NOTEAM, "solo", "medspa", MENU, "/h.jpg"], [V, "arcade", "venue", MENU, "/h.jpg"], [BARE, "bare", "medspa", "{}", null]])
    await db.query(`insert into businesses (id, name, slug, layout_preset, contact_info, medspa_config, hero_image_url) values ($1, $2, $2, $3, '{"phone":"5551234"}', $4, $5)`, [b, s, preset, menu, hero]);
  await db.exec(`insert into business_users values ('${DESK}','${A}','business_staff'), ('${BOSS}','${A}','business_manager'), ('${ADMIN}',null,'agency_admin'), ('${ADMIN2}',null,'agency_admin');
    insert into business_memberships (user_id, business_id, points_balance) values ('${PAT}','${A}',0), ('${PAT}','${NOTEAM}',0), ('${ADMIN}','${NOTEAM}',0);`);
});
after(async () => {
  await db.exec(DOWN); // back to CP-342: off until Atlas switches it on
  assert.equal(await val(null, "ask_is_on", A), false);
  await db.close();
});

test("on for every med spa that has a photo, a phone number and a menu", async () => {
  assert.equal(await val(null, "ask_is_on", A), true);
  assert.equal(await val(null, "ask_is_on", NOTEAM), true);
  assert.equal(await val(null, "ask_is_on", BARE), false); // keeps Scan until it's ready
  assert.equal(await val(null, "ask_is_on", V), false); // never a venue
  assert.equal(await val(null, "ask_is_on", id(99)), false);
  await db.query(`update businesses set medspa_config = $2, hero_image_url = '/h.jpg' where id = $1`, [BARE, MENU]);
  assert.equal(await val(null, "ask_is_on", BARE), true); // and turns on by itself once it is
});

test("a clinic can pause it and turn it back on without Atlas", async () => {
  assert.equal((await val(BOSS, "ask_state", A)).enabled, true);
  assert.equal((await val(BOSS, "ask_set", A, false)).enabled, false);
  assert.equal(await val(null, "ask_is_on", A), false);
  assert.equal(await val(PAT, "ask_take", A), "off");
  await assert.rejects(val(PAT, "patient_send", A, "hi"), /off right now/);
  assert.equal((await val(BOSS, "ask_set", A, true)).enabled, true);
  await assert.rejects(val(DESK, "ask_set", A, false), /not allowed/); await assert.rejects(val(PAT, "ask_set", A, false), /not allowed/);
  await assert.rejects(val(BOSS, "ask_set", NOTEAM, false), /not allowed/); await assert.rejects(val(null, "ask_set", A, false));
});

test("the monthly AI limit holds for a clinic nobody has switched by hand", async () => {
  await val(PAT, "ask_agree", A);
  assert.equal(await val(PAT, "ask_take", A), "ok");
  await db.query("select ask_usage_add($1, 2499)", [A]); assert.equal(await val(PAT, "ask_take", A), "ok");
  await db.query("select ask_usage_add($1, 1)", [A]); assert.equal(await val(PAT, "ask_take", A), "budget");
});

test("messages alert the clinic's team; with no team, Atlas admins; never the sender, never the text", async () => {
  await val(PAT, "patient_send", A, "Secret question");
  assert.deepEqual((await alerted()).map((r) => r.user_id), [DESK, BOSS]);
  await db.exec("truncate notifications");
  await val(PAT, "patient_send", NOTEAM, "Secret question");
  const got = await alerted();
  assert.deepEqual(got.map((r) => r.user_id), [ADMIN, ADMIN2]);
  assert.equal(got[0].link_path, "/solo/desk?view=messages");
  assert.ok(!JSON.stringify(got).includes("Secret"));
  await db.exec("truncate notifications");
  await val(ADMIN, "patient_send", NOTEAM, "Testing"); // an Atlas admin trying it as a patient
  assert.deepEqual((await alerted()).map((r) => r.user_id), [ADMIN2]);
});

test("admin list: what's on, what's paused and who has no team", async () => {
  await val(ADMIN, "ask_set", A, false);
  const all = (await val(ADMIN, "ask_admin_overview")) as { slug: string; enabled: boolean; paused: boolean; staff: number; missing: string[] }[];
  assert.deepEqual(all.map((r) => [r.slug, r.enabled, r.paused, r.staff, r.missing.length]), [["alpha", false, true, 2, 0], ["bare", false, false, 0, 2], ["solo", true, false, 0, 0]]);
  await assert.rejects(val(BOSS, "ask_admin_overview"), /not allowed/);
});
