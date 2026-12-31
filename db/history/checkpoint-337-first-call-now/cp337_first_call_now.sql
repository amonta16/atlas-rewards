-- CP-337: the first call task opens right away (was 5 h); day 8 email states the real expiry.
-- Steps run in step-number order, so the call becomes step 1, the text 2 and the email 3.
-- The log rows move with them, or old open call tasks would show the wrong script.
-- Safe to run twice: the block does nothing once step 1 is the call.
do $cp337$
begin
if exists (select 1 from public.lead_sequence_steps where step = 1 and channel = 'sms') then

if exists (select 1 from public.app_previews where contact_at > now() - interval '30 days' and nurture_stopped_at is null and seq_step in (1, 2)) then
  raise exception 'A lead is between steps 1 and 3. Try again once it has passed the 5 hour call.';
end if;

update public.lead_sequence_log set step = step + 20 where step in (1, 2, 3);
update public.lead_sequence_log set step = case step when 21 then 2 when 22 then 3 else 1 end where step in (21, 22, 23);

insert into public.lead_sequence_steps (step, channel, name, delay_minutes, subject, preheader, body, enabled) values
(1, 'call', 'First call', 1, null, null, E'Hi, is this the owner of {spa_name}? It''s Andrew from Atlas Engine. You just built your patient app on our site. Did it pull your logo and treatments right?\n\nIf yes: the next step is a 20-minute call where we switch it on together. Does tomorrow or the day after work?\nIf no answer: leave a 20-second voicemail (who you are, their app, the link is in their email) and mark "Voicemail".\nCame in overnight? Call first thing in the morning, their time.', true),
(2, 'sms', 'First text', 45, null, null, E'Atlas Engine: {spa_name}''s app is built and waiting for you: {app_link} Want me to switch it on with you? Book 15 min: {walkthrough_link} Reply STOP to opt out.', true),
(3, 'email', 'Saw you clicking around', 180, '{first_name}, saw you clicking around', 'Like what you see? This is just the start.', E'Hey {first_name},\n\nIt''s {spa_name}''s app. Yes, the one we built you.\n\nSaw you''ve been clicking around.\n\nLike what you see?\n\nI bet you do...\n\nBut right now I''m only a preview. I can''t save anything, and your patients can''t join me yet.\n\nSwitch me on and I start doing the work:\n- Reminding patients before their treatment wears off\n- Selling memberships that bill every month\n- Sending birthday and win-back gifts on my own\n\nIt takes one 15-minute call. Andrew switches me on with you, live:\n{walkthrough_link}\n\nTalk soon,\n{spa_name}''s app\n(sent by Andrew at Atlas Engine)', true),
(9, 'email', 'Break-up', 11520, '{spa_name}''s app is saved until {expires_on}', 'After that, your preview goes away.', E'{first_name},\n\nYou saw what I can do.\n\nYour logo. Your treatments. Your patients'' app, on their phones.\n\nAnd I know you liked it.\n\nBut you haven''t switched me on yet. I''m saved until {expires_on}. After that, your preview goes away.\n\nYou won''t let me go without a fight, will you?\n\nDidn''t think so.\n\nBook 20 minutes here and we switch me on for {spa_name}:\n{walkthrough_link}\n\nSincerely yours,\n{spa_name}''s app', true)
on conflict (step) do update set channel = excluded.channel, name = excluded.name, delay_minutes = excluded.delay_minutes,
  subject = excluded.subject, preheader = excluded.preheader, body = excluded.body, enabled = excluded.enabled, updated_at = now();

end if;
end
$cp337$;
