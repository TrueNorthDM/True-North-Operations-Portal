-- 180: What's new, the record of every night's update to the portal (owner, 16 December 2026).
--
-- Each change people can notice is a note in the repository (whats-new/*.json, written with the
-- change). Every night at 10 PM New York, after production is deployed (deploy/portal/nightly-deploy.sh),
-- the portal records the notes that went live that night as one release, and tells everyone in the bell.
-- The System manual's What's new page lists the releases, newest first.
--
--   portal_releases   one row a night: when it went live, the commit, and the notes in it.
--                     `backfilled`: the releases before this page existed (December 1 to 15), written
--                     from the commits of each day, without an hour.
--   whats_new_seen    when each person last opened What's new: the dot on the manual's rail icon
--                     shows until they open it after a newer release.
--
-- Nothing is given to the anonymous or signed-in role: the portal reads and writes these with the
-- privileged client after its own checks. Safe to run again.

CREATE TABLE IF NOT EXISTS portal_releases (
  id          BIGSERIAL PRIMARY KEY,
  live_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  commit_sha  TEXT,
  note_ids    TEXT[] NOT NULL DEFAULT '{}',
  backfilled  BOOLEAN NOT NULL DEFAULT false,
  notified_at TIMESTAMPTZ,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS portal_releases_live_idx ON portal_releases (live_at DESC);

CREATE TABLE IF NOT EXISTS whats_new_seen (
  person_id UUID PRIMARY KEY REFERENCES people(id) ON DELETE CASCADE,
  seen_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE portal_releases ENABLE ROW LEVEL SECURITY;
ALTER TABLE whats_new_seen ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON portal_releases, whats_new_seen FROM anon, authenticated;
REVOKE ALL ON SEQUENCE portal_releases_id_seq FROM anon, authenticated;

-- The releases from December 1 to 15, one a day with changes, from the notes in whats-new/2026-12-*.json.
INSERT INTO portal_releases (live_at, note_ids, backfilled, notified_at)
SELECT (d || ' 22:00 America/New_York')::timestamptz, ids, true, now()
FROM (VALUES
  ('2026-12-01', ARRAY['i7-code-on-i7-jobs','invoice-shows-entries','fix-own-tsheets-entries','invoice-form-fixes','invoice-sent-back','long-entries-warn','counts-update-at-once','hourly-timesheet-first']),
  ('2026-12-02', ARRAY['advances','bonuses']),
  ('2026-12-03', ARRAY['tickets','advances-bonuses-videos','invoice-page-approve']),
  ('2026-12-04', ARRAY['review-answers-stay','review-steps-who-is-left','review-one-reminder','review-meeting-notes-agree']),
  ('2026-12-06', ARRAY['annual-review-videos','holidays-paid','manual-search','review-priority-groups','review-two-reviewers-goals','review-book-meeting','clock-drawer-on-top']),
  ('2026-12-07', ARRAY['review-expected-questions','review-goals-how-it-went']),
  ('2026-12-08', ARRAY['holidays-full-time-payroll','reports-timesheet-column','back-to-link','review-meeting-layout']),
  ('2026-12-09', ARRAY['approvals-paid-filters','tabs-switch-again']),
  ('2026-12-10', ARRAY['review-send-for-adjustments','schedule-change','approvals-see-all','entries-buttons-and-reload']),
  ('2026-12-11', ARRAY['schedule-change-simpler','review-no-team-priorities','manual-over-the-page']),
  ('2026-12-15', ARRAY['time-off-check-days','home-agenda-top','loading-screen-fix','updates-no-downtime'])
) AS b(d, ids)
WHERE NOT EXISTS (SELECT 1 FROM portal_releases WHERE backfilled);

NOTIFY pgrst, 'reload schema';
