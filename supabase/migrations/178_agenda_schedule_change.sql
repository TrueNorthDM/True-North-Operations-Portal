-- 178: Schedule change on the Agenda (Tina and owner, 10 December 2026; mockup "Schedule change").
--
-- A person tells the team their day is different (traveling while working, another time zone,
-- out for part of a day), with no approval: everyone sees it, it goes on the team calendar with
-- nobody invited, and the supervisor gets a note in the bell. It took in the contractors'
-- Absence type (migration 163) as its choice "Away".
--
--   change_reason     travel, zone, partial, away or other
--   change_place      traveling: where they will be (optional)
--   change_zone       different time zone: the zone (IANA name)
--   change_zone_from  ... and the hours worked there, minutes from midnight in that zone (optional)
--   change_zone_to
--   change_hours      part of a day: makeup (the hours are made up) or pto (asked for in Time off)
--
-- Who sees it reuses the audience in place (everyone). Nothing is given to the anonymous or
-- signed-in role: the portal reads and writes events with the privileged client after its own
-- checks. Safe to run again.

BEGIN;

ALTER TABLE agenda_events ADD COLUMN IF NOT EXISTS change_reason TEXT;
ALTER TABLE agenda_events ADD COLUMN IF NOT EXISTS change_place TEXT;
ALTER TABLE agenda_events ADD COLUMN IF NOT EXISTS change_zone TEXT;
ALTER TABLE agenda_events ADD COLUMN IF NOT EXISTS change_zone_from INTEGER;
ALTER TABLE agenda_events ADD COLUMN IF NOT EXISTS change_zone_to INTEGER;
ALTER TABLE agenda_events ADD COLUMN IF NOT EXISTS change_hours TEXT;

-- An Absence made before becomes a Schedule change of the kind Away.
ALTER TABLE agenda_events DROP CONSTRAINT IF EXISTS agenda_events_type_check;
UPDATE agenda_events SET type = 'schedule', change_reason = 'away' WHERE type = 'absence';
ALTER TABLE agenda_events ADD CONSTRAINT agenda_events_type_check
  CHECK (type IN ('meeting', 'training', 'deadline', 'milestone', 'company', 'celebration', 'reminder', 'block', 'schedule'));

ALTER TABLE agenda_events DROP CONSTRAINT IF EXISTS agenda_events_change_check;
ALTER TABLE agenda_events ADD CONSTRAINT agenda_events_change_check CHECK (
  (type IS DISTINCT FROM 'schedule' AND change_reason IS NULL)
  OR (type = 'schedule' AND change_reason IN ('travel', 'zone', 'partial', 'away', 'other'))
);
ALTER TABLE agenda_events DROP CONSTRAINT IF EXISTS agenda_events_change_hours_check;
ALTER TABLE agenda_events ADD CONSTRAINT agenda_events_change_hours_check CHECK (change_hours IS NULL OR change_hours IN ('makeup', 'pto'));
ALTER TABLE agenda_events DROP CONSTRAINT IF EXISTS agenda_events_change_zone_hours_check;
ALTER TABLE agenda_events ADD CONSTRAINT agenda_events_change_zone_hours_check CHECK (
  (change_zone_from IS NULL AND change_zone_to IS NULL)
  OR (change_zone_from BETWEEN 0 AND 1440 AND change_zone_to BETWEEN 0 AND 1440 AND change_zone_to > change_zone_from)
);

COMMIT;

NOTIFY pgrst, 'reload schema';
