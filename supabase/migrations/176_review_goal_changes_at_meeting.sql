-- 176: the person changes their own goals at the meeting step (owner, 8 December 2026).
--
-- At the meeting the person and their reviewer may agree that the person rewrites some goals and
-- drops others. From the meeting step until the reviewer sends the finished review, the person changes
-- and removes their own goals (never one their reviewer added), then presses "Done, tell <reviewer>".
--
--   review_goals.person_changed_at  the last time the person changed the goal at the meeting step;
--                                   the original stays in `original`, as for a reviewer's change.
--   review_goals.removed_at / by    a goal removed at the meeting step stays, struck through, so the
--                                   reviewer sees it and can bring it back; it is deleted for good when
--                                   the review is approved, before the PDF is made.
--   reviews.goals_told_at           when the person told their reviewer(s) the goals are ready.
--
-- Nothing is given to the anonymous or signed-in role: the portal reads and writes these with the
-- privileged client after its own checks. Safe to run again.

ALTER TABLE review_goals ADD COLUMN IF NOT EXISTS person_changed_at TIMESTAMPTZ;
ALTER TABLE review_goals ADD COLUMN IF NOT EXISTS removed_at TIMESTAMPTZ;
ALTER TABLE review_goals ADD COLUMN IF NOT EXISTS removed_by UUID;
ALTER TABLE reviews ADD COLUMN IF NOT EXISTS goals_told_at TIMESTAMPTZ;

NOTIFY pgrst, 'reload schema';
