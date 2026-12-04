-- 174: the annual review's last steps change (owner, 4 December 2026;
-- docs/annual-review/01-workflow-2026-11.md, "Change of 4 December 2026").
--
-- Nobody approves a review by hand any more. At the meeting step both people write notes, each in
-- their own box; the reviewer adds the final remarks to their notes and sends the finished review to
-- the person; the person reads and agrees, and that approves it (or sends it back with a reason).
--
-- The step values do not change, so no CHECK is touched. What changes is the meaning of 'approval':
-- it was "the person agreed, the reviewer has still to approve"; it is now "with the person, to read
-- and agree" (locked for both). 'approved' follows the person's agreement at once.
--
-- 1. person_notes: the person's own meeting notes, on a review (its first reviewer's part) and on a
--    second reviewer's part. meeting_notes stays the reviewer's.
-- 2. final_sent_at: when the reviewer sent the finished review to the person. Empty on every review
--    approved before this change (the 2025 imports, and anything approved by the old rule): those
--    render as before.
-- 3. A row at 'approval' by the OLD meaning (agreed_at set, not approved): there is none in production
--    today (4 December 2026: 13 at review, 2 at self-review, one second part at meeting), but if one
--    exists when this runs it is converted to the new meaning: it counts as sent to the person when
--    they agreed, and their agreement is cleared, so they press "I have read and agree" once more and
--    that approval makes the PDF and tells HR like any other. The database cannot make the PDF, so
--    such a row is not approved from here. The new code never leaves a row with agreed_at set and
--    approved_at empty (it writes both at once), so running this again changes nothing.
-- 4. review_goals.checkin_change / checkin_by: a goal adjusted or added AT the 6-month check-in, and
--    by whom. "Adjusted by" used to read changed_by, which the annual review sets too. The goals
--    already added at a check-in (staging tests) are marked from their check-in note.
--
-- New columns only: the tables keep giving nothing to the anonymous or signed-in role (148, 164), so
-- there is no grant, policy or db_protections_check change. Safe to run again.

BEGIN;

ALTER TABLE reviews
  ADD COLUMN IF NOT EXISTS person_notes  TEXT NOT NULL DEFAULT '' CHECK (length(person_notes) <= 20000),
  ADD COLUMN IF NOT EXISTS final_sent_at TIMESTAMPTZ;

ALTER TABLE review_parts
  ADD COLUMN IF NOT EXISTS person_notes  TEXT NOT NULL DEFAULT '' CHECK (length(person_notes) <= 20000),
  ADD COLUMN IF NOT EXISTS final_sent_at TIMESTAMPTZ;

ALTER TABLE review_goals
  ADD COLUMN IF NOT EXISTS checkin_change TEXT CHECK (checkin_change IN ('adjusted','added')),
  ADD COLUMN IF NOT EXISTS checkin_by     UUID REFERENCES people(id) ON DELETE SET NULL;

-- 3. The old meaning of 'approval', if any row has it.
UPDATE reviews
   SET final_sent_at = COALESCE(final_sent_at, agreed_at), agreed_at = NULL
 WHERE step = 'approval' AND agreed_at IS NOT NULL AND approved_at IS NULL;
UPDATE review_parts
   SET final_sent_at = COALESCE(final_sent_at, agreed_at), agreed_at = NULL
 WHERE step = 'approval' AND agreed_at IS NOT NULL AND approved_at IS NULL;

-- 4. Goals added at a check-in before this column existed.
UPDATE review_goals g
   SET checkin_change = 'added', checkin_by = g.added_by
 WHERE g.checkin_change IS NULL
   AND EXISTS (SELECT 1 FROM review_goal_updates u
                WHERE u.goal_id = g.id AND u.kind = 'checkin' AND u.body = 'Added at the 6-month check-in.');

COMMIT;

NOTIFY pgrst, 'reload schema';
