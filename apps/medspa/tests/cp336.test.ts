import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { giftChoiceLabel, readGiftChoices } from "../lib/gift-choices";
import { rewardState } from "../lib/reward-state";
import type { GiftChoice } from "../lib/desk-types";

const HISTORY = path.join(__dirname, "../../../db/history/checkpoint-336-two-gifts-expiring-rewards");
const read = (p: string) => fs.readFileSync(p, "utf8");
const BASE = read(path.join(__dirname, "fixtures/live-baseline.sql"));
const UP = read(path.join(HISTORY, "01_two_gifts_expiring_rewards.sql"));
const DOWN = read(path.join(HISTORY, "00_rollback_before_cp336.sql"));

const id = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
const PATIENT = id(1), STAFF = id(2), OTHER = id(3), BIZ = id(10), MEMBER = id(20), MEMBER2 = id(21), TPL = id(30), DATED = id(31), CONFIG = id(40), REWARD = id(50);
const GIFTS = [
  { discount_type: "percent", discount_value: 20, treatment_id: "hydrafacial", name: "HydraFacial", image_url: "/a.jpg" },
  { discount_type: "flat_cents", discount_value: 5000, treatment_id: "botox", name: "Botox", image_url: "/b.jpg" },
];

let db: PGlite;
const rows = async (sql: string, args: unknown[] = []) => (await db.query<any>(sql, args)).rows;
const one = async (sql: string, args: unknown[] = []) => (await rows(sql, args))[0];
/** Runs as a signed-in person through the same database role the app uses. */
async function as<T>(uid: string, fn: () => Promise<T>): Promise<T> {
  await db.exec(`select set_config('test.uid', '${uid}', false); set role authenticated;`);
  try { return await fn(); } finally { await db.exec(`reset role; select set_config('test.uid', '', false);`); }
}
async function seed(d: PGlite) {
  await d.exec(`
    insert into auth.users values ('${PATIENT}', 'p@example.com', null), ('${OTHER}', 'o@example.com', null), ('${STAFF}', 's@example.com', null);
    insert into profiles values ('${PATIENT}', 'Pat Test', 'p@example.com'), ('${OTHER}', 'Olly Test', 'o@example.com');
    insert into businesses values ('${BIZ}', 'Test Clinic', '{"timezone":"America/New_York"}');
    insert into business_users values ('${STAFF}', '${BIZ}', 'business_manager');
    insert into business_memberships (id, user_id, business_id, points_balance) values ('${MEMBER}', '${PATIENT}', '${BIZ}', 100), ('${MEMBER2}', '${OTHER}', '${BIZ}', 0);
    insert into automated_offer_templates (id, slug, name, emoji, trigger_type, trigger_config) values
      ('${TPL}', 'birthday', 'Birthday Special', 'B', 'birthday', '{}'),
      ('${DATED}', 'st_patricks', 'St. Patrick''s Day', 'S', 'date',
        jsonb_build_object('month', extract(month from now() at time zone 'America/New_York')::int, 'day', extract(day from now() at time zone 'America/New_York')::int, 'window_days', 1));
    insert into rewards (id, business_id, name, point_cost) values ('${REWARD}', '${BIZ}', 'Glow Facial', 200);`);
}
async function fresh(migrate = true) {
  const d = new PGlite();
  await d.exec(BASE); await seed(d);
  if (migrate) await d.exec(UP);
  return d;
}
/** Empties every table and starts the story again; far quicker than a new database per test. */
async function reset(d: PGlite) {
  const t = await d.query<{ t: string }>(`select format('%I.%I', schemaname, tablename) as t from pg_tables where schemaname in ('public','auth')`);
  await d.exec(`truncate ${t.rows.map((r) => r.t).join(", ")} cascade`);
  await seed(d);
}
const save = (gifts: unknown, template = TPL, configId: string | null = null, type = "percent", value: number | null = 10) =>
  as(STAFF, () => one(`select medspa_save_automated_offer($1,$2,$3,true,'A gift for you','desc',null,$4,$5,7,'/voice.mp3',null,null,$6::jsonb) as id`,
    [configId, BIZ, template, type, value, gifts === null ? null : JSON.stringify(gifts)])).then((r) => r.id as string);
const grant = (config: string, member = MEMBER) => db.query(`select _grant_automated_offer($1,$2,'k','t','b','idem')`, [config, member]);
const claim = (offer: string, choice: string, who = PATIENT) => as(who, () => one(`select claim_gift_choice($1,$2) as r`, [offer, choice])).then((r) => r.r);
const setDays = (days: number | null) => as(STAFF, () => db.query(`update rewards set expires_after_days = $1 where id = $2`, [days, REWARD]));
const addPoints = (n: number, key: string) => as(STAFF, () => db.query(`select award_points($1,$2,'manual',null,$3)`, [MEMBER, n, key]));
const redeem = () => as(PATIENT, () => one(`select * from redeem_reward($1)`, [REWARD]));
const window_ = () => one(`select * from reward_unlocks where membership_id = $1 and reward_id = $2`, [MEMBER, REWARD]);
const lapse = () => db.query(`update reward_unlocks set expires_at = now() - interval '1 minute'`);

let shared: PGlite, old: PGlite;
before(async () => { [shared, old] = await Promise.all([fresh(), fresh(false)]); });
after(async () => { await Promise.all([shared.close(), old.close()]); });
beforeEach(async () => { db = shared; await reset(db); });

/* ───────── two gifts ───────── */

test("the patient picks one of two gifts and the other closes", async () => {
  await grant(await save(GIFTS));
  const offer = (await one(`select id from offers`)).id;
  const r = await claim(offer, "b");
  assert.equal(r.already, false); assert.equal(r.label, "$50 off Botox");
  const again = await claim(offer, "a");
  assert.equal(again.already, true); assert.equal(again.choice, "b", "the second gift cannot be claimed too");
  assert.equal((await one(`select count(*)::int as n from customer_saved_offers`)).n, 1);
  const saved = await as(PATIENT, () => rows(`select * from my_saved_offers($1)`, [BIZ]));
  assert.equal(saved.length, 1); assert.equal(saved[0].gift_reward_name, "$50 off Botox");
  assert.equal(saved[0].discount_type, "flat_cents"); assert.equal(saved[0].discount_value, 5000); assert.equal(saved[0].image_url, "/b.jpg");
});

test("a pick is final, even with a direct write", async () => {
  await grant(await save(GIFTS));
  const offer = (await one(`select id from offers`)).id;
  await claim(offer, "a");
  await assert.rejects(as(PATIENT, () => db.query(`update customer_saved_offers set chosen_gift = null`)), /permission denied/);
  await db.query(`update customer_saved_offers set chosen_gift = gift_choices->'gifts'->1`);
  assert.equal((await one(`select chosen_gift->>'key' as k from customer_saved_offers`)).k, "a");
});

test("an unpicked pair is refused at the desk, a picked one records which gift", async () => {
  const config = await save(GIFTS);
  await grant(config);
  const s = await one(`select * from customer_saved_offers`);
  assert.equal((await as(PATIENT, () => rows(`select * from my_saved_offers($1)`, [BIZ]))).length, 0);
  await assert.rejects(as(STAFF, () => db.query(`select fulfill_saved_offer($1)`, [s.id])), /picks one of their two gifts/);
  await claim(s.offer_id, "b");
  const code = await as(STAFF, () => one(`select * from resolve_saved_offer_by_code($1,$2)`, [s.redeem_code, BIZ]));
  assert.equal(code.gift_reward_name, "$50 off Botox"); assert.equal(code.discount_value, 5000);
  const store = await as(STAFF, () => rows(`select * from desk_member_store($1)`, [MEMBER]));
  assert.equal(store.find((x: any) => x.kind === "gift").name, "$50 off Botox");
  await as(STAFF, () => db.query(`select fulfill_saved_offer($1)`, [s.id]));
  const perf = (await as(STAFF, () => one(`select medspa_offer_performance($1,$2) as p`, [BIZ, config]))).p;
  assert.deepEqual([perf.sent, perf.opened, perf.redeemed], [1, 1, 1]);
  assert.deepEqual(perf.choices, [{ label: "$50 off Botox", picked: 1, redeemed: 1 }, { label: "20% off HydraFacial", picked: 0, redeemed: 0 }]);
  assert.equal(perf.history[0].gift, "$50 off Botox");
});

test("an expired gift is refused", async () => {
  await grant(await save(GIFTS));
  await db.query(`update customer_saved_offers set expires_at = now() - interval '1 second'`);
  await assert.rejects(claim((await one(`select id from offers`)).id, "a"), /expired/);
});

test("another patient cannot claim a gift that was not sent to them", async () => {
  await grant(await save(GIFTS));
  await assert.rejects(claim((await one(`select id from offers`)).id, "a", OTHER), /offer not found/);
});

test("an app from before the update keeps working and gets the first gift", async () => {
  await grant(await save(GIFTS));
  const shown = await as(PATIENT, () => one(`select * from my_unrevealed_welcome_gift($1)`, [BIZ]));
  assert.equal(shown.discount_value, 20, "it shows gift A");
  await as(PATIENT, () => db.query(`select mark_welcome_gift_revealed($1)`, [shown.saved_id]));
  assert.equal((await one(`select chosen_gift->>'key' as k from customer_saved_offers`)).k, "a");
});

test("next year's gift can be picked again", async () => {
  const config = await save(GIFTS);
  await grant(config);
  const offer = (await one(`select id from offers`)).id;
  await claim(offer, "a");
  await grant(config);
  assert.equal((await one(`select chosen_gift from customer_saved_offers`)).chosen_gift, null);
  assert.equal((await claim(offer, "b")).already, false);
});

test("editing the offer does not change gifts already sent", async () => {
  const config = await save(GIFTS);
  await grant(config);
  await save(null, TPL, config);
  assert.equal((await claim((await one(`select id from offers`)).id, "b")).label, "$50 off Botox");
});

test("dated occasions: two gifts, claimed from the shared offer, counted in Performance", async () => {
  const config = await save(GIFTS, DATED);
  assert.equal((await one(`select trigger_automated_offers() as n`)).n, 1);
  const offer = await one(`select * from offers`);
  assert.equal(offer.automation_config_id, config); assert.equal(offer.sent_count, 2);
  assert.equal((await claim(offer.id, "b")).label, "$50 off Botox");
  assert.equal((await claim(offer.id, "a")).choice, "b");
  await as(OTHER, () => db.query(`select save_offer($1)`, [offer.id]));   // an older app
  const perf = (await as(STAFF, () => one(`select medspa_offer_performance($1,$2) as p`, [BIZ, config]))).p;
  assert.equal(perf.sent, 2); assert.equal(perf.opened, 2);
  assert.deepEqual(perf.choices.map((c: any) => c.picked), [1, 1]);
});

test("the clinic cannot save half a pair, and patients cannot save at all", async () => {
  await assert.rejects(save([GIFTS[0]]), /exactly two/);
  await assert.rejects(save([GIFTS[0], { discount_type: "percent", discount_value: 120, name: "X" }]), /discount for gift b/);
  await assert.rejects(save([GIFTS[0], { discount_type: "points_bonus", discount_value: 100 }]), /treatment discount or a reward/);
  assert.equal((await one(`select count(*)::int as n from business_automated_offers`)).n, 0, "nothing half-saved");
  await assert.rejects(as(PATIENT, () => db.query(`select medspa_save_automated_offer(null,$1,$2,true,'t','d',null,'percent',10,7,null,null,null,null)`, [BIZ, TPL])), /permission denied/);
});

/* ───────── before and after, side by side ───────── */

/** The same single-gift and plain-reward story on a database, with the parts that differ by run removed. */
async function oldStory(d: PGlite) {
  const keep = db; db = d;
  const strip = (x: any) => JSON.parse(JSON.stringify(x, (k, v) =>
    k === "choices" || k === "gift" ? undefined :   // the two new keys
    /(_at|^id|_id|code)$/.test(k) ? (v === null ? null : undefined) : v));
  try {
    const cfg = (await as(STAFF, () => one(`select upsert_business_automated_offer(null,$1,$2,true,'Hi','d','/x.jpg','percent',15,7,null,null,null) as id`, [BIZ, TPL]))).id;
    await grant(cfg);
    const out: any[] = [];
    out.push(await as(PATIENT, () => rows(`select * from my_unrevealed_welcome_gift($1)`, [BIZ])));
    const s = await one(`select * from customer_saved_offers`);
    await as(PATIENT, () => db.query(`select mark_welcome_gift_revealed($1)`, [s.id]));
    out.push(await as(PATIENT, () => rows(`select * from my_saved_offers($1)`, [BIZ])));
    await addPoints(150, "k1");
    out.push(await as(STAFF, () => rows(`select * from desk_member_store($1)`, [MEMBER])));
    out.push(await as(STAFF, () => rows(`select * from resolve_saved_offer_by_code($1,$2)`, [s.redeem_code, BIZ])));
    await as(STAFF, () => db.query(`select fulfill_saved_offer($1)`, [s.id]));
    out.push((await as(STAFF, () => one(`select medspa_offer_performance($1,$2) as p`, [BIZ, cfg]))).p);
    out.push((await redeem()).new_balance);
    await assert.rejects(redeem(), /not enough points/);
    await addPoints(200, "k2");
    out.push((await as(STAFF, () => one(`select * from desk_redeem_reward($1,$2)`, [MEMBER, REWARD]))).new_balance);
    out.push(await rows(`select status, point_cost, expires_at is null as open_ended from redemptions order by created_at`));
    return strip(out);
  } finally { db = keep; }
}
test("single gifts and rewards without expiry behave exactly as before", async () => {
  assert.deepEqual(await oldStory(db), await oldStory(old));
  assert.equal((await one(`select count(*)::int as n from reward_unlocks`)).n, 0);
});

test("the migration can run twice, and the rollback restores the old behaviour", async () => {
  await reset(old);
  await db.exec(UP);
  await db.exec(DOWN);
  assert.deepEqual(await oldStory(db), await oldStory(old));
  await db.exec(UP);
});

/* ───────── rewards that expire ───────── */

test("reaching the points opens the window until the end of the clinic's Nth day", async () => {
  await setDays(5);
  assert.equal(await window_(), undefined, "100 of 200 points: still locked");
  await addPoints(150, "k1");
  const w = await one(`select to_char(expires_at at time zone 'America/New_York', 'HH24:MI:SS') as t,
    (expires_at at time zone 'America/New_York')::date - (now() at time zone 'America/New_York')::date as days from reward_unlocks`);
  assert.deepEqual([w.t, w.days], ["23:59:59", 5]);
  assert.equal((await redeem()).new_balance, 50);
});

test("an expired reward is refused everywhere and no points are taken", async () => {
  await setDays(5); await addPoints(150, "k1"); await lapse();
  await assert.rejects(redeem(), /reward has expired/);
  await assert.rejects(as(STAFF, () => db.query(`select * from desk_redeem_reward($1,$2)`, [MEMBER, REWARD])), /reward has expired/);
  assert.equal((await one(`select points_balance as b from business_memberships where id = $1`, [MEMBER])).b, 250);
  assert.equal((await one(`select count(*)::int as n from redemptions`)).n, 0);
  const r = (await as(STAFF, () => rows(`select * from desk_member_store($1)`, [MEMBER])))[0];
  assert.equal(r.affordable, false); assert.ok(r.expires_at);
});

test("earning points again unlocks it again; a live window is not extended", async () => {
  await setDays(5); await addPoints(150, "k1");
  const first = (await window_()).unlocked_at.getTime();
  await addPoints(10, "k2");
  assert.equal((await window_()).unlocked_at.getTime(), first);
  await lapse(); await addPoints(10, "k3");
  assert.ok((await window_()).expires_at > new Date());
  assert.equal((await redeem()).new_balance, 70);
});

test("switching expiry on gives everyone who has the points the full time; off removes it", async () => {
  await addPoints(150, "k1"); await setDays(3);
  const before_ = (await window_()).expires_at.getTime();
  assert.ok(before_ > Date.now() + 2 * 864e5);
  await setDays(1);
  assert.equal((await window_()).expires_at.getTime(), before_, "a date a patient has seen never moves");
  await lapse(); await setDays(null);
  assert.equal(await window_(), undefined);
  assert.equal((await redeem()).new_balance, 50);
});

test("no window on file never refuses a patient", async () => {
  await setDays(5); await db.query(`update business_memberships set points_balance = 250 where id = $1`, [MEMBER]);
  await db.query(`delete from reward_unlocks`);
  assert.equal((await redeem()).new_balance, 50);
});

test("patients can read only their own windows and write none", async () => {
  await addPoints(150, "k1"); await setDays(5);
  assert.equal((await as(PATIENT, () => rows(`select * from reward_unlocks`))).length, 1);
  assert.equal((await as(OTHER, () => rows(`select * from reward_unlocks`))).length, 0);
  await assert.rejects(as(PATIENT, () => db.query(`update reward_unlocks set expires_at = now() + interval '1 year'`)), /permission denied/);
});

/* ───────── what the app itself asks for ───────── */

test("the app's own reads and writes match the migrated columns", async () => {
  const config = await save(GIFTS);
  await grant(config); await addPoints(150, "k1");
  // lib/gifts.ts
  const saved = await as(PATIENT, () => one(`select gift_choices from customer_saved_offers`));
  const choices = readGiftChoices(saved.gift_choices)!;
  assert.deepEqual(choices.gifts.map((g) => g.label), ["20% off HydraFacial", "$50 off Botox"]);
  assert.equal(choices.gifts[1].imageUrl, "/b.jpg"); assert.equal(choices.slug, "birthday");
  // The desk shows the same words as the database for the same gift.
  assert.deepEqual(GIFTS.map((g) => giftChoiceLabel({ ...g, gift_reward_id: null } as GiftChoice)), choices.gifts.map((g) => g.label));
  // lib/desk-api.ts: reading the pair back, then the reward editor's update
  assert.equal((await as(STAFF, () => one(`select id, gift_choices from business_automated_offers where gift_choices is not null`))).gift_choices.gifts.length, 2);
  await as(STAFF, () => db.query(`update rewards set terms = null, expires_after_days = 3, treatment_id = 'h', treatment_discount_type = 'percent', treatment_discount_value = 50 where id = $1`, [REWARD]));
  // lib/reward-windows.ts and lib/clinic.ts
  const w = await as(PATIENT, () => one(`select reward_id, expires_at from reward_unlocks where membership_id = $1`, [MEMBER]));
  const reward = await one(`select * from rewards where id = $1`, [REWARD]);
  const at = (closesAt: string) => rewardState(reward, { signedIn: true, points: 250, closesAt, timezone: "America/New_York", treatments: [{ id: "h", price_cents: 17900 }] });
  assert.deepEqual(at(w.expires_at.toISOString()), { open: true, expired: false, label: "Expires in 3 days", price: { was: 17900, now: 8950 } });
});

test("the clinic can switch back to one gift", async () => {
  const config = await save(GIFTS);
  await save(null, TPL, config, "percent", 15);
  await grant(config);
  const s = await one(`select gift_choices from customer_saved_offers`);
  assert.equal(s.gift_choices, null);
  await assert.rejects(claim((await one(`select id from offers`)).id, "a"), /no choice/);
});
