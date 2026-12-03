-- Tickets (owner, 3 December 2026): every fix and change to the portal, with
-- the day it came up, the day it was done and about how long it took. A
-- simpler version of Clinica Sentido's Operations module: no triage, no
-- sprints, and nobody sends a ticket from their profile.
--
--   tickets      TN-NNN (number), title, what happened, type, area, who
--                reported it, opened on, state (open, in progress, done,
--                won't do), done on, the minutes it took, the commit and notes.
--                Everyone signed in reads them; Super Admins and whoever holds
--                "Add and change tickets" (Access levels, tk-edit) write them.
--   ticket_log   one line per change: who, when and what.
--
-- The 27 tickets of the old code-based list (src/lib/tickets/data.ts, retired
-- on 10 October 2026 in commit c18088a6) come in as history, so new ones
-- start at TN-028.
--
-- As 171: server writes only, nothing for the anonymous or signed-in role,
-- watched by the daily check. Safe to run again.

BEGIN;

CREATE SEQUENCE IF NOT EXISTS tickets_number_seq AS INTEGER START 28;

CREATE TABLE IF NOT EXISTS tickets (
  id           BIGSERIAL PRIMARY KEY,
  number       INTEGER NOT NULL UNIQUE DEFAULT nextval('tickets_number_seq') CHECK (number > 0),
  title        TEXT NOT NULL CHECK (length(trim(title)) > 0 AND length(title) <= 200),
  description  TEXT CHECK (description IS NULL OR length(description) <= 5000),
  type         TEXT NOT NULL CHECK (type IN ('bug', 'change', 'feature')),
  area         TEXT NOT NULL CHECK (length(trim(area)) > 0 AND length(area) <= 60),
  reported_by  UUID REFERENCES people(id) ON DELETE SET NULL,
  opened_on    DATE NOT NULL,
  state        TEXT NOT NULL DEFAULT 'open' CHECK (state IN ('open', 'progress', 'done', 'wont')),
  done_on      DATE,
  minutes      INTEGER CHECK (minutes IS NULL OR (minutes >= 0 AND minutes < 100000)),
  commit_ref   TEXT CHECK (commit_ref IS NULL OR length(commit_ref) <= 60),
  notes        TEXT CHECK (notes IS NULL OR length(notes) <= 5000),
  created_by   UUID REFERENCES people(id) ON DELETE SET NULL,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_by   UUID REFERENCES people(id) ON DELETE SET NULL,
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  -- Done and Won't do carry the day they were settled; Open and In progress never do.
  CONSTRAINT tickets_done_on_check CHECK ((state IN ('done', 'wont')) = (done_on IS NOT NULL)),
  CONSTRAINT tickets_done_after_check CHECK (done_on IS NULL OR done_on >= opened_on)
);
ALTER SEQUENCE tickets_number_seq OWNED BY tickets.number;
CREATE INDEX IF NOT EXISTS tickets_state_idx ON tickets (state, opened_on DESC);
COMMENT ON TABLE tickets IS 'Fixes and changes to the portal (the Tickets page). Read by everyone signed in, written by Super Admins and tk-edit.';
COMMENT ON COLUMN tickets.minutes IS 'About how long the fix took, in minutes (entered as hours and minutes).';

CREATE TABLE IF NOT EXISTS ticket_log (
  id         BIGSERIAL PRIMARY KEY,
  ticket_id  BIGINT NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
  at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  by_person  UUID REFERENCES people(id) ON DELETE SET NULL,
  what       TEXT NOT NULL CHECK (length(trim(what)) > 0)
);
CREATE INDEX IF NOT EXISTS ticket_log_ticket_idx ON ticket_log (ticket_id, at);
COMMENT ON TABLE ticket_log IS 'Who changed a ticket, when, and what (shown at the foot of the ticket).';

-- The old list, as history. Its numbers are kept, so new tickets start at TN-028.
INSERT INTO tickets (number, title, description, type, area, opened_on, state, done_on, commit_ref, notes) VALUES
  (1, 'Apply migration 014 (People & Teams directory + access grants) in Supabase', 'F1 schema: people, teams, team_members, grants + RLS. Run 014_directory_and_access.sql in the portal Supabase SQL Editor. Foundation for the org chart and RBAC.', 'change', 'Admin', '2026-06-09', 'done', '2026-06-09', NULL, 'Applied by Arnaldo in Supabase (014 + 015 seed).'),
  (2, 'Seed the directory from the company org chart', 'Migration 015: 33 people, titles, teams and (best-guess) reporting lines seeded into people/teams/team_members so the chart starts populated.', 'change', 'People', '2026-06-09', 'done', '2026-06-09', NULL, 'Written; applied as part of TN-001 (run after 014).'),
  (3, 'Company org chart on Home (auto-layout, read-only)', 'People + teams + manager_id rendered as an auto-laid-out pure-CSS connector tree, pinned to the home page. Everyone sees it; admins will edit (F2).', 'feature', 'People', '2026-06-09', 'done', '2026-06-09', NULL, 'Shows once 014 + 015 are applied and deployed.'),
  (4, 'Admin → People editor (F2a)', 'Add/edit/remove people; set title, manager (reporting line) and status. Edits revalidate the home org chart. Unblocks fixing the seeded reporting lines (TN-014).', 'feature', 'Admin', '2026-06-09', 'done', '2026-06-09', NULL, NULL),
  (5, 'Access matrix + per-project "Manage access" (F3)', 'Teams × Projects matrix at /admin/access, each cell an inline role select (none/admin/member/viewer). Plus an admin-only "Manage access" link on each project page.', 'feature', 'Admin', '2026-06-09', 'done', '2026-06-09', NULL, NULL),
  (6, 'Enforce access by grants (F4)', 'accessible_site_ids() SECURITY DEFINER (migration 016) resolves a user’s reachable projects; /projects hub filters its cards and /aaaf,/hfa guard (redirect). Safe rule: admins → all, ungranted site → everyone, else needs a grant.', 'feature', 'Admin', '2026-06-09', 'done', '2026-06-09', NULL, 'Migration 016 applied 2026-06-12. Zero grants today → nothing hidden yet.'),
  (7, 'Custom SMTP (Resend) for production login', 'Supabase built-in email hits a ~4/hour rate limit, blocking real logins. Configure Resend SMTP in Supabase → Auth → SMTP.', 'change', 'Sign-in', '2026-06-09', 'open', NULL, NULL, NULL),
  (8, 'Raise nightly ingest window 365 → 730 days', 'The ingest route allows 300 s (maxDuration); bump INGEST_DAYS for a true 2-year rolling window in the dashboards.', 'change', 'Tools', '2026-06-09', 'open', NULL, NULL, NULL),
  (9, 'Verify /ops/boards visually (B1-B5)', 'The React rewrite of Boards Review (Goals, Translation, Targets) passed tsc/eslint but was never run. Verify on the live deploy before any cutover.', 'change', 'Tools', '2026-06-09', 'done', '2026-06-09', NULL, 'Verified: all 3 tabs render with real data (Goals/Translation/Targets). But the desired Boards Review functionality is under review, see TN-019.'),
  (10, 'B6 cutover: retire boards.html, /ops/boards becomes Boards Review', 'Remove the legacy static dashboard and promote the React version. Destructive, only after the Boards Review direction is settled.', 'change', 'Tools', '2026-06-09', 'open', NULL, NULL, 'Blocked when the old list closed. On hold: /ops/boards renders, but its purpose is being rethought (TN-019). Don’t cut over until that’s decided.'),
  (11, 'F0, reshape IA into Dashboards / Projects / Tools / Admin', NULL, 'feature', 'Whole portal', '2026-06-09', 'done', '2026-06-09', '3aef995', NULL),
  (12, 'Unify page background + make framed COE dashboard fill the shell', NULL, 'change', 'Whole portal', '2026-06-09', 'done', '2026-06-09', '0bbcac8', NULL),
  (13, 'Done pages stuck in On-going, backfill confirmed_done_at (migration 013)', NULL, 'bug', 'Tools', '2026-06-09', 'done', '2026-06-09', NULL, 'On-going HFA 21→12; the 3 lingering Run Link pages were deleted manually.'),
  (14, 'Refine org chart reporting lines + verify on deploy', 'After 014/015 are applied: check the org chart renders, then correct the best-guess manager lines (who reports to whom), easiest once the People editor (F2) exists, or directly in SQL.', 'change', 'People', '2026-06-09', 'open', NULL, NULL, NULL),
  (15, 'Admin → Teams editor (F2b): members + project grants', 'Team list + detail (members add/remove, project access with role). The core "who can access what" screen. Writes team_members + grants.', 'feature', 'Admin', '2026-06-09', 'done', '2026-06-09', NULL, NULL),
  (16, 'Link a person to a portal account (in People editor)', 'People editor now has a "Portal account" field (links people.profile_id). Migration 017 enforces one account ↔ one person. Closes the RBAC loop, grants now resolve to real logins.', 'feature', 'Admin', '2026-06-09', 'done', '2026-06-09', NULL, 'Migration 017 applied 2026-06-12.'),
  (17, 'Admin → System manual (auto-maintained)', 'Admin page at /admin/manual documenting the whole system: overview & pillars, the RBAC access model, a per-page table (what it does / who sees it), how Monday feeds it (the two flows + token), where data lives, and the roadmap. Code-based (lib/manual/data.ts), kept current by Claude as features change.', 'feature', 'System manual', '2026-06-09', 'done', '2026-06-12', NULL, NULL),
  (18, 'Admin → Test page (auto-maintained)', 'Interactive checklist at /admin/tests covering the whole system (nav, org chart, People/Teams/Access, enforcement, projects, dashboards). Tick-offs saved per browser. Kept current by Claude as features ship.', 'feature', 'Admin', '2026-06-09', 'done', '2026-06-09', NULL, NULL),
  (19, 'Boards Review → "My Work" view (what everyone works on across Monday)', 'DIRECTION CHOSEN (2026-06-12): option C. Boards Review should become a person-centric "My Work" view, for each user, everything they’re working on across the whole Monday account (all boards), not the board-centric editorial port from the COE. Converges with TN-022 (the Home "My Work" widget), same concept, two surfaces (a Home summary + a full view). Open design questions for when we resume: which Monday boards/columns define "assigned to me" and "in progress"; grouping (by board? by status? by project?); whether it’s read-only or actionable. Deferred. Arnaldo doesn’t want to build it yet. Done so far: targets editing moved out of the dashboard to Settings (TN-025). Still pending here: build the My Work view, then retire the legacy boards.html (+ its orphaned target modal that writes to the dead COE Supabase) in the cutover (TN-010).', 'feature', 'Tools', '2026-06-09', 'open', NULL, NULL, NULL),
  (20, 'Home redesign: 5 widgets + My favourites + wider container', 'Home rebuilt in 3 blocks: five compact destination widgets (Dashboards/Projects/Tools + My Team & My Work placeholders), a per-user "My favourites" block (up to 5, picked from a catalog, stored in the DB), and the org chart. Home now uses a wider container so the five widgets sit side by side.', 'feature', 'Home', '2026-06-12', 'done', '2026-06-12', NULL, 'Migration 018 applied 2026-06-12.'),
  (21, 'My Team widget, decide and build the content', 'The Home "My Team" widget is a placeholder. Decide what it shows (your team’s members? activity? leader view?) and build it on the directory data.', 'feature', 'Home', '2026-06-12', 'open', NULL, NULL, NULL),
  (22, 'My Work widget, everything a person works on across Monday', 'The Home "My Work" widget is a placeholder. Eventually: pull every item assigned to the signed-in person across the Monday account (boards/columns TBD) and list it. Same concept as TN-019 (Boards Review → "My Work"): this is the Home summary, TN-019 is the full view, build them together.', 'feature', 'Home', '2026-06-12', 'open', NULL, NULL, NULL),
  (23, 'Design system v2, dark mode, navy identity, top-bar avatar + theme toggle', 'Portal-wide light/dark theme via a semantic palette remap (one CSS layer, contrast preserved by construction), True North navy + north-star gold identity on the chrome, Space Grotesk display headings, and a redesigned top bar: avatar menu (rightmost, with email + Sign out, replaces the sidebar "Signed in" block) and a sun/moon theme toggle. Theme persists per browser and follows the system preference on first visit.', 'feature', 'Whole portal', '2026-06-12', 'done', '2026-06-12', NULL, 'Known gaps in dark mode: the legacy Publishing Goals iframe (boards.html) and the beta chart.js charts stay light, both pending the Boards Review rethink (TN-019).'),
  (24, 'Project cards vanished from /projects, enforcement failed closed', 'With migration 016 not applied, the accessible_site_ids RPC errored and the code treated it as "no access", hiding AAAF/HFA for everyone (even admins). Fixed: access now fails OPEN when it can’t be evaluated (per the "unrestricted until granted" rule) and logs the error. Applies to /projects, /aaaf and /hfa guards.', 'bug', 'Admin', '2026-06-12', 'done', '2026-06-12', NULL, 'Migrations 016/017 applied 2026-06-12, enforcement fully wired.'),
  (25, 'Move the publishing-targets editor to Settings', 'The original target modal lived inside boards.html and wrote to the old COE Supabase, orphaned after the merge (the dashboard reads /api/targets from the PORTAL DB). The connected React editor (TargetsEditor, writes portal publishing_targets) was hidden under the /ops/boards beta tab. Re-homed it in Settings, targets are configuration; the dashboard only shows progress against them. Admin edits, viewer read-only.', 'feature', 'Tools', '2026-06-12', 'done', '2026-06-12', NULL, NULL),
  (26, 'QuickBooks Time (TSheets) integration, Budget Usage Report tool', 'Automates the admin assistant''s manual process: TSheets → CSV → Excel pivot → copy hours into Google Sheet. Portal now pulls hours directly from the TSheets REST API (3 endpoints: /users, /jobcodes, /timesheets) and renders the employee × job code pivot for any month. Token stored in app_settings. Settings system: clients/budgets (tr_budgets), people rates with history (tr_assignments), immutable audit log (tr_audit_log), all changes require justification. Migrations 019, 020, 021 applied.', 'feature', 'Tools', '2026-06-30', 'done', '2026-06-30', NULL, NULL),
  (27, 'Budget Usage Report, Phase D: date range + cost columns', 'Add day/week/month/custom date range picker (beyond the current month-only selector). Add cost columns to the matrix (hours × hourly rate from tr_assignments), budget vs actual variance per client, and total cost per employee. Requires tr_assignments to be populated first.', 'feature', 'Tools', '2026-06-30', 'open', NULL, NULL, NULL)
ON CONFLICT (number) DO NOTHING;
SELECT setval('tickets_number_seq', GREATEST((SELECT max(number) FROM tickets), 27));

-- ── Server only ───────────────────────────────────────────────────────────
ALTER TABLE tickets ENABLE ROW LEVEL SECURITY;
ALTER TABLE ticket_log ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON tickets, ticket_log FROM anon, authenticated;
REVOKE ALL ON SEQUENCE tickets_id_seq, tickets_number_seq, ticket_log_id_seq FROM anon, authenticated;

-- The daily check watches the new tables too, added as each database has the list.
DO $do$
DECLARE
  def TEXT := pg_get_functiondef('public.db_protections_check()'::regprocedure);
BEGIN
  IF position('''tickets''' IN def) = 0 THEN
    IF position('''bonuses''' IN def) = 0 THEN
      RAISE EXCEPTION 'db_protections_check has no bonuses to add after: run migration 171 first';
    END IF;
    EXECUTE replace(def, '''bonuses''', '''bonuses'',''tickets'',''ticket_log''');
  END IF;
END
$do$;

COMMIT;
