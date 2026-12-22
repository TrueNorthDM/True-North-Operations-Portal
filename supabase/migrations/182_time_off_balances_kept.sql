-- 182: Rippling's Time off balances reports, all kept, with the payroll they had (Tina, 22 December 2026).
--
-- Rippling takes time off off a balance only when the payroll is entered, so a report has the time
-- off up to the last pay period entered in it, not up to the report's own day. On Dec 14 the last
-- payroll in Rippling was Nov 22 to Dec 5, and time off from Dec 6 to 14 approved before Dec 14 was
-- taken off nowhere (Amy Prindle 9h of Vacation, Lana Hein 3.25h of Vacation and 3.75h of Sick).
--
--   through_date   the last day of the last pay period entered in Rippling when the report was run;
--                  the portal takes off every approved day after it. Asked when a report is loaded.
--   id             every load is kept (a new one used to replace the old): a person's balance stands
--                  on the last report loaded for them, and their History shows all of them.
--
-- The two loads already here: Dec 14 had the payroll through Dec 5; Nov 20, through Nov 7. Safe to run again.

ALTER TABLE tc_time_off_balances ADD COLUMN IF NOT EXISTS through_date DATE;
ALTER TABLE tc_time_off_balances ADD COLUMN IF NOT EXISTS id BIGSERIAL;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'tc_time_off_balances_pkey'
             AND pg_get_constraintdef(oid) LIKE 'PRIMARY KEY (person_id, kind)') THEN
    ALTER TABLE tc_time_off_balances DROP CONSTRAINT tc_time_off_balances_pkey;
    ALTER TABLE tc_time_off_balances ADD CONSTRAINT tc_time_off_balances_pkey PRIMARY KEY (id);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS tc_time_off_balances_person_idx ON tc_time_off_balances (person_id, kind, loaded_at DESC);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'tc_time_off_balances_through_check') THEN
    ALTER TABLE tc_time_off_balances ADD CONSTRAINT tc_time_off_balances_through_check CHECK (through_date IS NULL OR through_date <= as_of);
  END IF;
END $$;

UPDATE tc_time_off_balances SET through_date = DATE '2026-12-05' WHERE as_of = DATE '2026-12-14' AND through_date IS NULL;
UPDATE tc_time_off_balances SET through_date = DATE '2026-11-07' WHERE as_of = DATE '2026-11-20' AND through_date IS NULL;

NOTIFY pgrst, 'reload schema';
