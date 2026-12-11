-- 179: "No team priorities this year" (Tina and owner, 11 December 2026).
--
-- A Team Leader writes their team's priorities first, in their self-review, and could not send it
-- without at least one. Some teams have nothing to prioritise (the same tasks every month), so the
-- Team Leader can say so instead, and the self-review goes:
--
--   skipped_at  when the Team Leader said this team has no priorities this year; null otherwise
--   skipped_by  who said it
--
-- Nothing is given to the anonymous or signed-in role: the portal reads and writes this table with the
-- privileged client after its own checks. Safe to run again.

ALTER TABLE review_team_priorities ADD COLUMN IF NOT EXISTS skipped_at TIMESTAMPTZ;
ALTER TABLE review_team_priorities ADD COLUMN IF NOT EXISTS skipped_by UUID REFERENCES people(id) ON DELETE SET NULL;

NOTIFY pgrst, 'reload schema';
