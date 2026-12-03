-- Tickets: who resolves each one (owner, 3 December 2026). The owner now
-- works on the portal with a small team, and wants to know who fixed what and
-- how much time each person spends on it.
--
--   tickets.assigned_to   the person who resolves the ticket (or resolved it)
--   ticket_settings       one row: the ticket team, the people a ticket can be
--                         assigned to. Chosen on the Tickets page by a Super
--                         Admin, never by name in code.
--
-- As 172: server writes only, nothing for the anonymous or signed-in role,
-- watched by the daily check. Safe to run again. Who is on the team and the
-- assignee of the tickets already there are data, set on each database apart.

BEGIN;

ALTER TABLE tickets ADD COLUMN IF NOT EXISTS assigned_to UUID REFERENCES people(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS tickets_assigned_idx ON tickets (assigned_to, done_on);
COMMENT ON COLUMN tickets.assigned_to IS 'Who resolves the ticket (one of the ticket team, ticket_settings.team).';

CREATE TABLE IF NOT EXISTS ticket_settings (
  singleton_id INTEGER PRIMARY KEY DEFAULT 1 CHECK (singleton_id = 1),
  team         UUID[] NOT NULL DEFAULT '{}',
  updated_by   UUID REFERENCES people(id) ON DELETE SET NULL,
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
INSERT INTO ticket_settings (singleton_id) VALUES (1) ON CONFLICT (singleton_id) DO NOTHING;
COMMENT ON TABLE ticket_settings IS 'The ticket team: who a ticket can be assigned to (the Tickets page, Super Admins).';

ALTER TABLE ticket_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ticket_settings FROM anon, authenticated;

DO $do$
DECLARE
  def TEXT := pg_get_functiondef('public.db_protections_check()'::regprocedure);
BEGIN
  IF position('''ticket_settings''' IN def) = 0 THEN
    IF position('''ticket_log''' IN def) = 0 THEN
      RAISE EXCEPTION 'db_protections_check has no ticket_log to add after: run migration 172 first';
    END IF;
    EXECUTE replace(def, '''ticket_log''', '''ticket_log'',''ticket_settings''');
  END IF;
END
$do$;

COMMIT;
