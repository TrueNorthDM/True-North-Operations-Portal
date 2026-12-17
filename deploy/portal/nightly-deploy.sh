#!/usr/bin/env bash
# The nightly production deploy (owner, 16 December 2026): every day at 10 PM New York time
# (the server's own time zone, so it follows daylight saving), production gets what staging
# runs, when that is newer. 10 PM New York is the hour with the fewest people on the clock
# (the last 30 days: 6 people, the US West Coast's evening and Africa's early morning); since
# the switch (deploy/switch) a deploy takes nobody offline, and the build's few minutes of
# heavy CPU land when the fewest people use the portal.
#
# What it deploys: the commit live on staging, so production only ever gets a build that
# passed the checks and ran on staging first. It waits (up to 45 minutes) while a deploy is
# running or staging has not caught up with main yet, then deploys through the same door as
# a deploy by hand (actions-deploy.sh: part of main only, one deploy at a time).
# Nothing new on staging: nothing happens.
#
# After a deploy it records What's new (the notes that went live tonight) and tells everyone in the bell.
#
# Installed as root: /opt/tnportal/bin/nightly-deploy.sh, run by tnportal-nightly-deploy.timer
# (deploy/portal/systemd). Log: /opt/tnportal/logs/nightly-deploy.log.
# DRY_RUN=1 says what it would do, without waiting or deploying.
set -uo pipefail
DRY="${DRY_RUN:-}"

LOG=/opt/tnportal/logs/nightly-deploy.log
APP=/opt/tnportal/app
say() { local line; line="$(date '+%Y-%m-%d %H:%M:%S %Z') ${DRY:+[dry run] }$*"; if [ -n "$DRY" ]; then echo "$line"; else echo "$line" >> "$LOG"; fi; }
as_portal() { sudo -u portal bash -lc "$1"; }
tag_of() { # the commit (short) an environment's serving container was built from
  local name
  name="$(as_portal "$APP/deploy/portal/active.sh $1" 2>/dev/null)" || return 1
  docker inspect -f '{{.Config.Image}}' "$name" 2>/dev/null | sed 's/.*://'
}
busy() { pgrep -u portal -f 'actions-deploy.sh|deploy/portal/deploy.sh' >/dev/null; }

say "Nightly deploy: start."
for i in $( [ -n "$DRY" ] && echo 1 || seq 1 45 ); do
  as_portal "cd $APP && git fetch --quiet origin main" || true
  head="$(as_portal "cd $APP && git rev-parse --short=8 origin/main")"
  staging="$(tag_of staging)"
  if ! busy && [ -n "$staging" ] && [[ "$head" == "$staging"* || "$staging" == "$head"* ]]; then break; fi
  [ -n "$DRY" ] && { say "main is at $head, staging runs ${staging:-?}$(busy && echo ', a deploy is running')."; break; }
  [ "$i" = 45 ] && say "Staging is at ${staging:-?}, main at $head, or a deploy is still running after 45 minutes: deploying what staging runs."
  sleep 60
done

staging="$(tag_of staging)"
production="$(tag_of production)"
if [ -z "$staging" ]; then say "Could not read what staging runs: nothing deployed."; exit 1; fi
record_whats_new() { # tonight's notes become tonight's release, and everyone is told in the bell; nothing new: nothing happens
  if as_portal "$APP/deploy/cron/run.sh '/api/cron/whats-new?commit=$1'"; then say "What's new recorded (cron.log has the answer)."; else say "What's new could not be recorded (see cron.log)."; fi
}
if [[ "$staging" == "$production"* || "$production" == "$staging"* ]]; then
  say "Production already runs $production: nothing new."
  # Deployed by hand earlier today (something urgent): its notes are still tonight's.
  [ -z "$DRY" ] && record_whats_new "$production"
  exit 0
fi

if [ -n "$DRY" ]; then say "Would deploy $staging to production (it runs $production)."; exit 0; fi
while busy; do sleep 30; done
say "Deploying $staging to production (it ran $production)."
if as_portal "cd $APP && SSH_ORIGINAL_COMMAND='deploy $staging' /opt/tnportal/bin/actions-deploy.sh" >> "$LOG" 2>&1; then
  say "Done: production runs $(tag_of production)."
  # What's new: tonight's notes become tonight's release, and everyone is told in the bell. Through the
  # scheduled jobs' own runner (deploy/cron/run.sh: the secret stays in portal.env, its answer in cron.log).
  record_whats_new "$staging"
else
  say "The deploy of $staging failed: production still runs $(tag_of production)."
  exit 1
fi
