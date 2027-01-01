-- Undo CP-342. Deletes saved items and every patient message: export them first if a clinic has used Ask.
-- To only switch the feature off, run: update public.ask_clinics set enabled = false;
begin;
drop function if exists public.medspa_set_saved(uuid,text,boolean), public.ask_is_on(uuid), public.ask_missing(uuid), public.ask_state(uuid), public.ask_set(uuid,boolean),
  public.ask_agree(uuid), public.ask_me(uuid), public.ask_take(uuid), public.ask_usage_add(uuid,numeric), public.patient_send(uuid,text), public.patient_reply(uuid,uuid,text),
  public.patient_chat(uuid,integer), public.patient_mark_read(uuid,timestamptz), public.patient_inbox(uuid), public.patient_thread_desk(uuid,uuid,integer),
  public.patient_thread_read(uuid,uuid,timestamptz), public.patient_thread_done(uuid,uuid), public.patient_waiting(uuid), public.ask_admin_overview();
drop table if exists public.patient_messages, public.patient_threads, public.ask_usage, public.ask_daily, public.ask_consents, public.ask_clinics, public.medspa_saves;
drop function if exists public.ask_staff(uuid);
commit;
