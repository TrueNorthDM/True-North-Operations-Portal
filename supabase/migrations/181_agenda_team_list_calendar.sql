-- 181: the team calendar's own list (owner, 17 December 2026).
--
-- Everything the portal put on Google went on office@'s primary calendar, mixed with the meetings
-- sent from it (annual review meetings among them). Time off, Schedule changes, Reminders for
-- everyone and Block time now go on a separate calendar of office@ ("True North Team Calendar"),
-- which anyone can subscribe to (Dave, 15 December 2026) without seeing office@'s meetings.
--
--   agenda_accounts.side_calendar_id         the team account's separate calendar (null: none, all on its primary)
--   agenda_account_tokens.side_sync_token    the Google sync's place in that calendar's changes
--   agenda_events.google_calendar_id         the calendar a Google copy is on (null: the account's primary)
--
-- Also: a Schedule change saved with only the name the drawer fills in ("Alyssa Sommerville:")
-- says what it is ("Alyssa Sommerville: Schedule change"). Safe to run again.

ALTER TABLE agenda_accounts ADD COLUMN IF NOT EXISTS side_calendar_id TEXT;
ALTER TABLE agenda_account_tokens ADD COLUMN IF NOT EXISTS side_sync_token TEXT;
ALTER TABLE agenda_events ADD COLUMN IF NOT EXISTS google_calendar_id TEXT;

UPDATE agenda_events SET title = regexp_replace(title, '\s+$', '') || ' Schedule change'
WHERE type = 'schedule' AND title ~ ':\s*$';

NOTIFY pgrst, 'reload schema';
