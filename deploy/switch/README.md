# The switch: deploys with no downtime (owner, 15 December 2026)

Before it, a deploy recreated the portal's container, so the portal was away for the seconds the new one
took to start, and pages clicked in that moment stayed on the grey loading screen (Tina, 15 December 2026).

Now each environment has two containers, **blue** and **green**, and a small nginx in front of them, the
**switch**, on the portal's old address (127.0.0.1:3000 production, 127.0.0.1:3001 staging) and with the
portal's old name on Supabase's network (so the sign-in service still fetches the email templates). LiteSpeed
and the cron jobs did not change.

A deploy (`deploy/portal/deploy.sh`):

1. builds the commit and starts it in the colour that is not serving (production blue 3100, green 3200;
   staging blue 3101, green 3201, on 127.0.0.1 only);
2. waits for it to answer, then points the switch at it and reloads nginx (requests in flight finish);
3. a minute later stops the old colour (kept, for a quick way back).

If the new build does not answer, the old colour keeps serving and nothing changes for anyone.

| File | What |
|---|---|
| `/opt/tnportal/switch/<env>.color` | the colour serving now (its presence turns the switch on for that environment) |
| `/opt/tnportal/switch/<env>.conf` | the switch's nginx file, written from `nginx.conf.template` |
| `deploy/portal/active.sh <env>` | the name of the container serving now (db-gate.sh uses it) |

Set up once per environment, as the portal user: `deploy/switch/setup.sh <staging|production>`.
Undo: `deploy/switch/setup.sh <env> undo` (the old container comes back on its address).

Way back to the previous build by hand: write the other colour's container name in `<env>.conf`, `docker start`
that colour, `docker exec tnportal-switch-<env> nginx -s reload`, and write the colour in `<env>.color`.
