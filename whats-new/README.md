# What's new: the notes behind the System manual's page

Every change people can notice gets a note here, in the same commit as the change (owner, 16 December 2026).
Every night at 10 PM New York, after production is deployed, the portal records the notes that went live
as that night's release (`/api/cron/whats-new`, called by `deploy/portal/nightly-deploy.sh`), tells everyone
in the bell, and lists it on **System manual › What's new**.

One JSON file a change (or a day), named `YYYY-MM-DD-short-name.json`, holding a list of notes:

```json
[{
  "id": "time-off-check-days",
  "date": "2026-12-15",
  "kind": "improved",
  "area": "Requests",
  "title": "Time off: check the days before you send",
  "text": "Before a time off request goes out, a summary shows each day ... Then **Yes, send it**.",
  "where": "Requests › Time off",
  "href": "/requests/time-off",
  "guide": "time-off"
}]
```

- `id`: unique across all notes, never changed once it went live.
- `kind`: `new`, `improved`, `fixed` or `behind` (behind the scenes).
- `text`: plain English for the team, not the commit message; `**bold**` for a button or a name on screen.
- `href` and `guide` (a manual guide's slug) are optional; `"audience": "admins"` hides a note from everyone else.
- A change only inside the portal (a test, a server setting) needs no note.
