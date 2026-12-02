-- Advances (owner and Finance, December 2026): money paid to a contractor
-- ahead of their invoice, then taken off their next invoices in installments.
-- An advance never changes the hours worked: reports, job codes and the i7
-- budget read hours only. Example: Saheed got a $100 advance; Tina (Finance)
-- pays his November invoice plus $100, and $100 comes off his December one.
--
--   advances                     ADV-YYYY-NNN, asked for by the person
--                                (pending, decided by the reimbursement
--                                approvers) or recorded by Finance or a Super
--                                Admin already agreed (approved, with who
--                                approved it). Paid by Finance on its own
--                                (paid_on, paid_ref) or with an invoice
--                                (paid_with_invoice_id: it goes paid when
--                                that invoice is marked paid). Repaid over 1
--                                to 6 invoices, equal installments in cents,
--                                from the first invoice whose period ends
--                                after it was paid.
--   invoice_lines.kind 'advance' one installment taken off an invoice, a
--                                negative amount, with the advance and which
--                                installment it is (1 of 3). The portal adds
--                                it when the invoice is sent.
--   invoice_settings.adv_*       the advance numbering, as RMB and RCT have.
--
-- As 116 and 133: server writes only, nothing for the anonymous or signed-in
-- role, watched by the daily check. Safe to run again.

BEGIN;

-- ── Numbering ─────────────────────────────────────────────────────────────
ALTER TABLE invoice_settings ADD COLUMN IF NOT EXISTS adv_prefix       TEXT    NOT NULL DEFAULT 'ADV';
ALTER TABLE invoice_settings ADD COLUMN IF NOT EXISTS adv_next_number  INTEGER NOT NULL DEFAULT 1;
ALTER TABLE invoice_settings ADD COLUMN IF NOT EXISTS adv_number_year  INTEGER;
ALTER TABLE invoice_settings DROP CONSTRAINT IF EXISTS invoice_settings_adv_next_number_check;
ALTER TABLE invoice_settings ADD CONSTRAINT invoice_settings_adv_next_number_check CHECK (adv_next_number > 0);
COMMENT ON COLUMN invoice_settings.adv_prefix IS 'Advances are numbered ADV-YYYY-NNN (next_document_number(''advance'')).';

-- next_document_number gets the advance, patched in place: the branch goes
-- before its last line, so the function stays as each database has it.
DO $do$
DECLARE
  def TEXT := pg_get_functiondef('public.next_document_number(text)'::regprocedure);
BEGIN
  IF position('adv_next_number' IN def) = 0 THEN
    IF position('rct_next_number' IN def) = 0 THEN
      RAISE EXCEPTION 'next_document_number has no receipt branch to follow: run migration 145 first';
    END IF;
    EXECUTE replace(def, 'RAISE EXCEPTION ''unknown document kind %''',
      'IF p_kind = ''advance'' THEN
    n := s.adv_next_number;
    UPDATE invoice_settings SET adv_next_number = n + 1, adv_number_year = y WHERE singleton_id = 1;
    RETURN s.adv_prefix || ''-'' || y || ''-'' || CASE WHEN n >= 1000 THEN n::TEXT ELSE lpad(n::TEXT, 3, ''0'') END;
  END IF;
  RAISE EXCEPTION ''unknown document kind %''');
  END IF;
END
$do$;
REVOKE ALL ON FUNCTION public.next_document_number(TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.next_document_number(TEXT) TO service_role;

-- ── Advances ──────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS advances (
  id                    BIGSERIAL PRIMARY KEY,
  number                TEXT NOT NULL UNIQUE,
  person_id             UUID NOT NULL REFERENCES people(id) ON DELETE RESTRICT,
  amount                NUMERIC(12, 2) NOT NULL CHECK (amount > 0),
  installments          SMALLINT NOT NULL CHECK (installments BETWEEN 1 AND 6),
  reason                TEXT,
  state                 TEXT NOT NULL DEFAULT 'pending' CHECK (state IN ('pending', 'approved', 'declined', 'paid')),
  -- Who asked (the person) or recorded it (Finance or a Super Admin), and when.
  asked_by              UUID REFERENCES people(id) ON DELETE SET NULL,
  asked_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
  -- Recorded by Finance or a Super Admin, already agreed outside the portal.
  recorded              BOOLEAN NOT NULL DEFAULT false,
  decided_by            UUID REFERENCES people(id) ON DELETE SET NULL,
  decided_at            TIMESTAMPTZ,
  decision_note         TEXT,
  paid_on               DATE,
  paid_ref              TEXT,
  paid_note             TEXT,
  paid_by               UUID REFERENCES people(id) ON DELETE SET NULL,
  -- Paid together with this invoice: it goes paid when the invoice does.
  paid_with_invoice_id  BIGINT REFERENCES invoices(id) ON DELETE SET NULL,
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (state <> 'paid' OR paid_on IS NOT NULL),
  CHECK (state <> 'declined' OR (decision_note IS NOT NULL AND length(trim(decision_note)) > 0))
);
CREATE INDEX IF NOT EXISTS advances_person_idx ON advances (person_id, asked_at DESC);
CREATE INDEX IF NOT EXISTS advances_state_idx ON advances (state);
CREATE INDEX IF NOT EXISTS advances_paid_with_idx ON advances (paid_with_invoice_id) WHERE paid_with_invoice_id IS NOT NULL;
COMMENT ON TABLE advances IS 'Money paid to a contractor ahead of their invoice, taken off their next invoices in installments (invoice_lines kind advance). Never hours.';

-- ── Installments on invoices ──────────────────────────────────────────────
ALTER TABLE invoice_lines ADD COLUMN IF NOT EXISTS advance_id BIGINT;
ALTER TABLE invoice_lines ADD COLUMN IF NOT EXISTS advance_installment SMALLINT;
ALTER TABLE invoice_lines DROP CONSTRAINT IF EXISTS invoice_lines_advance_fk;
ALTER TABLE invoice_lines ADD CONSTRAINT invoice_lines_advance_fk FOREIGN KEY (advance_id) REFERENCES advances(id) ON DELETE RESTRICT;
ALTER TABLE invoice_lines DROP CONSTRAINT IF EXISTS invoice_lines_kind_check;
ALTER TABLE invoice_lines ADD CONSTRAINT invoice_lines_kind_check CHECK (kind IN ('hours', 'fixed', 'reimbursement', 'deliverable', 'advance'));
ALTER TABLE invoice_lines DROP CONSTRAINT IF EXISTS invoice_lines_advance_check;
ALTER TABLE invoice_lines ADD CONSTRAINT invoice_lines_advance_check CHECK (
  kind <> 'advance' OR (amount < 0 AND advance_id IS NOT NULL AND advance_installment IS NOT NULL AND advance_installment BETWEEN 1 AND 6)
);
CREATE INDEX IF NOT EXISTS invoice_lines_advance_idx ON invoice_lines (advance_id) WHERE advance_id IS NOT NULL;
COMMENT ON COLUMN invoice_lines.advance_id IS 'kind advance: the advance this installment repays (a negative amount).';
COMMENT ON COLUMN invoice_lines.advance_installment IS 'kind advance: which installment it is, 1 of advances.installments.';

-- ── Server only ───────────────────────────────────────────────────────────
ALTER TABLE advances ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON advances FROM anon, authenticated;
REVOKE ALL ON SEQUENCE advances_id_seq FROM anon, authenticated;

-- The daily check watches the new table too. The check's list differs by
-- database, so the table is added to the function as each database has it.
DO $do$
DECLARE
  def TEXT := pg_get_functiondef('public.db_protections_check()'::regprocedure);
BEGIN
  IF position('''advances''' IN def) = 0 THEN
    IF position('''tc_time_off_balances''' IN def) = 0 THEN
      RAISE EXCEPTION 'db_protections_check has no tc_time_off_balances to add after: run migration 169 first';
    END IF;
    EXECUTE replace(def, '''tc_time_off_balances''', '''tc_time_off_balances'',''advances''');
  END IF;
END
$do$;

COMMIT;
