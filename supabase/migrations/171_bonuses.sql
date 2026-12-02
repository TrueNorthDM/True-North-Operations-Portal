-- Bonuses (Finance, December 2026): a gift or bonus True North decided to give
-- someone, added to their next invoice (a contractor) or their next pay (a US
-- employee). It never changes hours: reports, job codes and the i7 budget read
-- hours only.
--
--   bonuses                     BON-YYYY-NNN, recorded by Finance or a Super
--                               Admin (no approval step in the portal), with
--                               who approved it and what it is for. It goes on
--                               the person's invoice or pay period that ends
--                               on period_end (a later one still catches it if
--                               that one was never sent). Edited or removed
--                               only while no invoice carries it; removed ones
--                               stay as history (removed_at).
--   invoice_lines.kind 'bonus'  the bonus on an invoice: a positive amount
--                               with the bonus, added by the portal when the
--                               invoice is sent.
--   invoice_settings.bon_*      the bonus numbering, as ADV has.
--
-- As 170: server writes only, nothing for the anonymous or signed-in role,
-- watched by the daily check. Safe to run again.

BEGIN;

-- ── Numbering ─────────────────────────────────────────────────────────────
ALTER TABLE invoice_settings ADD COLUMN IF NOT EXISTS bon_prefix       TEXT    NOT NULL DEFAULT 'BON';
ALTER TABLE invoice_settings ADD COLUMN IF NOT EXISTS bon_next_number  INTEGER NOT NULL DEFAULT 1;
ALTER TABLE invoice_settings ADD COLUMN IF NOT EXISTS bon_number_year  INTEGER;
ALTER TABLE invoice_settings DROP CONSTRAINT IF EXISTS invoice_settings_bon_next_number_check;
ALTER TABLE invoice_settings ADD CONSTRAINT invoice_settings_bon_next_number_check CHECK (bon_next_number > 0);
COMMENT ON COLUMN invoice_settings.bon_prefix IS 'Bonuses are numbered BON-YYYY-NNN (next_document_number(''bonus'')).';

-- next_document_number gets the bonus, patched in place before its last line,
-- so the function stays as each database has it.
DO $do$
DECLARE
  def TEXT := pg_get_functiondef('public.next_document_number(text)'::regprocedure);
BEGIN
  IF position('bon_next_number' IN def) = 0 THEN
    IF position('adv_next_number' IN def) = 0 THEN
      RAISE EXCEPTION 'next_document_number has no advance branch to follow: run migration 170 first';
    END IF;
    EXECUTE replace(def, 'RAISE EXCEPTION ''unknown document kind %''',
      'IF p_kind = ''bonus'' THEN
    n := s.bon_next_number;
    UPDATE invoice_settings SET bon_next_number = n + 1, bon_number_year = y WHERE singleton_id = 1;
    RETURN s.bon_prefix || ''-'' || y || ''-'' || CASE WHEN n >= 1000 THEN n::TEXT ELSE lpad(n::TEXT, 3, ''0'') END;
  END IF;
  RAISE EXCEPTION ''unknown document kind %''');
  END IF;
END
$do$;
REVOKE ALL ON FUNCTION public.next_document_number(TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.next_document_number(TEXT) TO service_role;

-- ── Bonuses ───────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS bonuses (
  id            BIGSERIAL PRIMARY KEY,
  number        TEXT NOT NULL UNIQUE,
  person_id     UUID NOT NULL REFERENCES people(id) ON DELETE RESTRICT,
  amount        NUMERIC(12, 2) NOT NULL CHECK (amount > 0),
  reason        TEXT NOT NULL CHECK (length(trim(reason)) > 0),
  approved_by   UUID REFERENCES people(id) ON DELETE SET NULL,
  recorded_by   UUID REFERENCES people(id) ON DELETE SET NULL,
  recorded_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  -- The invoice or pay period it goes on: the person's own period.
  period_start  DATE NOT NULL,
  period_end    DATE NOT NULL,
  updated_by    UUID REFERENCES people(id) ON DELETE SET NULL,
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  removed_by    UUID REFERENCES people(id) ON DELETE SET NULL,
  removed_at    TIMESTAMPTZ,
  CHECK (period_end >= period_start)
);
CREATE INDEX IF NOT EXISTS bonuses_person_idx ON bonuses (person_id, period_end);
COMMENT ON TABLE bonuses IS 'A gift or bonus added to a person''s next invoice (invoice_lines kind bonus) or pay (the Payroll summary). Never hours.';

-- ── On invoices ───────────────────────────────────────────────────────────
ALTER TABLE invoice_lines ADD COLUMN IF NOT EXISTS bonus_id BIGINT;
ALTER TABLE invoice_lines DROP CONSTRAINT IF EXISTS invoice_lines_bonus_fk;
ALTER TABLE invoice_lines ADD CONSTRAINT invoice_lines_bonus_fk FOREIGN KEY (bonus_id) REFERENCES bonuses(id) ON DELETE RESTRICT;
ALTER TABLE invoice_lines DROP CONSTRAINT IF EXISTS invoice_lines_kind_check;
ALTER TABLE invoice_lines ADD CONSTRAINT invoice_lines_kind_check CHECK (kind IN ('hours', 'fixed', 'reimbursement', 'deliverable', 'advance', 'bonus'));
ALTER TABLE invoice_lines DROP CONSTRAINT IF EXISTS invoice_lines_bonus_check;
ALTER TABLE invoice_lines ADD CONSTRAINT invoice_lines_bonus_check CHECK (kind <> 'bonus' OR (amount > 0 AND bonus_id IS NOT NULL));
CREATE INDEX IF NOT EXISTS invoice_lines_bonus_idx ON invoice_lines (bonus_id) WHERE bonus_id IS NOT NULL;
COMMENT ON COLUMN invoice_lines.bonus_id IS 'kind bonus: the bonus this line adds (a positive amount).';

-- ── Server only ───────────────────────────────────────────────────────────
ALTER TABLE bonuses ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON bonuses FROM anon, authenticated;
REVOKE ALL ON SEQUENCE bonuses_id_seq FROM anon, authenticated;

-- The daily check watches the new table too, added as each database has the list.
DO $do$
DECLARE
  def TEXT := pg_get_functiondef('public.db_protections_check()'::regprocedure);
BEGIN
  IF position('''bonuses''' IN def) = 0 THEN
    IF position('''advances''' IN def) = 0 THEN
      RAISE EXCEPTION 'db_protections_check has no advances to add after: run migration 170 first';
    END IF;
    EXECUTE replace(def, '''advances''', '''advances'',''bonuses''');
  END IF;
END
$do$;

COMMIT;
