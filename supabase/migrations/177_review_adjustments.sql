-- 177: "Send for adjustments" at the meeting step (owner, 10 December 2026).
--
-- After the meeting the reviewer sends the review to the person for adjustments; the person changes
-- their goals for next year, their meeting notes and their questions, then sends it back. Back and
-- forth as often as needed, until the reviewer sends it to read and agree. One at a time: while it is
-- with the person, the reviewer only reads.
--
--   adjusting_since  when the reviewer sent it to the person; null while it is with the reviewer
--   adjust_note      what the last one to send it said (optional)
--
-- On the review row for the first reviewer's part, on review_parts for the second's. Nothing is given
-- to the anonymous or signed-in role: the portal reads and writes these with the privileged client
-- after its own checks. Safe to run again.

ALTER TABLE reviews ADD COLUMN IF NOT EXISTS adjusting_since TIMESTAMPTZ;
ALTER TABLE reviews ADD COLUMN IF NOT EXISTS adjust_note TEXT;
ALTER TABLE review_parts ADD COLUMN IF NOT EXISTS adjusting_since TIMESTAMPTZ;
ALTER TABLE review_parts ADD COLUMN IF NOT EXISTS adjust_note TEXT;

NOTIFY pgrst, 'reload schema';
