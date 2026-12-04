-- CP-281 rollback: the values from before cp281_bonus_month.sql (read 2026-12-03).
update app_previews p set expires_at = v.e::timestamptz, bonus_deadline_at = v.b::timestamptz from (values
  ('pv-spa-by-the-bay-u4udjt','2026-12-10 10:17:18.379+00','2026-11-17 22:50:54.446+00'),
  ('pv-the-skin-lab-med-spa-mezqrk','2026-11-21 21:06:40.209+00',null),
  ('pv-tirage-medspa-smhd5u','2026-11-21 22:45:29.516+00',null),
  ('pv-st-george-med-spa-a8ydu4','2026-11-22 06:09:11.221+00','2026-11-17 07:40:23.127+00'),
  ('pv-medspa-slo-l-san-luis-obispo-osrw87','2026-12-10 10:18:59.74+00','2026-11-15 06:47:34.603+00'),
  ('pv-mavie-med-spa-5j17i4','2026-11-22 23:24:01.447+00',null),
  ('pv-leftcoast-healthcare-advisors-wjcwlb','2026-11-27 06:51:00.619+00','2026-11-16 06:51:06.44+00'),
  ('pv-lip-ology-medspa-4mrhz9','2026-11-27 06:51:29.384+00','2026-11-16 06:51:34.077+00'),
  ('pv-california-cfgewe','2026-12-04 05:14:13.731+00','2026-11-23 05:14:19.664+00'),
  ('pv-the-look-med-spa-zum95a','2026-12-07 23:04:04.22+00','2026-11-26 23:04:10.636+00'),
  ('pv-vibrant-u-med-spa-ebit59','2026-12-08 02:17:49.952+00','2026-11-27 02:17:56.457+00'),
  ('pv-riviere-med-spa-opaecm','2026-12-08 12:33:31.427+00',null)
) as v(slug, e, b) where p.slug = v.slug;
