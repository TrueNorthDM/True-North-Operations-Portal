-- 175: "Expected in <year> that didn't happen" in the annual review (owner, 6 December 2026).
--
-- A list on each review of what was planned or promised in the year and did not happen, a goal or
-- not, so it is not lost: what was expected, optionally the goal of that year it comes from, what it
-- depended on, and whether it is still wanted or no longer needed. The person and their reviewer add
-- to it; an item still wanted can become a goal for next year, and shows again at the 6-month check-in.
--
-- The meeting questions (the same day) need no table: they are answers of the review
-- (review_answers keys person_questions and reviewer_questions).
--
-- Like every review table, nothing is given to the anonymous or signed-in role: the portal reads and
-- writes it with the privileged client after its own checks. Safe to run again.

CREATE TABLE IF NOT EXISTS review_expected (
  id           BIGSERIAL PRIMARY KEY,
  review_id    BIGINT NOT NULL REFERENCES reviews(id) ON DELETE CASCADE,
  position     INTEGER NOT NULL DEFAULT 0,
  what         TEXT NOT NULL DEFAULT '' CHECK (length(what) <= 1000),
  -- The goal of the year under review it comes from; empty for anything else.
  from_goal_id BIGINT REFERENCES review_goals(id) ON DELETE SET NULL,
  depended_on  TEXT CHECK (depended_on IN ('person', 'reviewer', 'team', 'company')),
  status       TEXT NOT NULL DEFAULT 'wanted' CHECK (status IN ('wanted', 'dropped')),
  -- The goal for next year made from it, if any.
  goal_id      BIGINT REFERENCES review_goals(id) ON DELETE SET NULL,
  added_by     UUID REFERENCES people(id) ON DELETE SET NULL,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS review_expected_review_idx ON review_expected (review_id, position);

ALTER TABLE review_expected ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON review_expected FROM anon, authenticated;
REVOKE ALL ON SEQUENCE review_expected_id_seq FROM anon, authenticated;
