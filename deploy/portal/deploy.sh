#!/usr/bin/env bash
# Build and start the portal on its server, from the code in /opt/tnportal/app.
# Run as the portal user:  /opt/tnportal/app/deploy/portal/deploy.sh [git ref] [production|staging]
#
#   staging      staging.truenorthportal.online: every push lands here first
#                (.github/workflows/deploy-staging.yml).
#   production   truenorthportal.online: only when a tested commit is promoted
#                (.github/workflows/deploy-server.yml, "Promote to production").
#
# 1. Fetches the code and checks out the commit (main, or a full or short hash).
# 2. Builds a new image tagged with the commit, at low priority so the websites
#    on this server keep their share of the CPU. Each environment has its own
#    build: the browser code carries that environment's addresses.
# 3. Starts it. Two ways:
#    - with the switch (/opt/tnportal/switch/<env>.color exists; deploy/switch/README.md,
#      owner, 15 December 2026): the new build starts beside the running one, in the
#      other colour; once it answers, the switch sends the traffic to it (nginx reload,
#      nothing in flight is dropped), and a minute later the old colour stops. Nobody
#      sees the portal go away. If the new build does not answer, the old one keeps
#      serving and the new one is stopped.
#    - without it (before the switch is set up): the container is recreated in place,
#      and the previous image is started again if the new one does not answer.
set -euo pipefail

APP=/opt/tnportal/app
REF="${1:-main}"
ENVIRONMENT="${2:-production}"
case "$ENVIRONMENT" in
  production) ENV_FILE=/opt/tnportal/portal.env;  PROJECT=tnportal;         CONTAINER=tnportal-portal;  IMAGE=tnportal/portal;         PORT=3000; NET=supabase_default ;;
  staging)    ENV_FILE=/opt/tnportal/staging.env; PROJECT=tnportal-staging; CONTAINER=tnportal-staging; IMAGE=tnportal/portal-staging; PORT=3001; NET=supabase-staging_default ;;
  *) echo "Unknown environment: $ENVIRONMENT (production or staging)" >&2; exit 2 ;;
esac
cd "$APP"

# Fetch everything, then resolve: GitHub cannot fetch a short hash by name.
git fetch --quiet origin
[ "$REF" = main ] && TARGET=origin/main || TARGET="$REF"
git checkout --quiet --detach "$(git rev-parse --verify "$TARGET^{commit}")"
SHA="$(git rev-parse --short HEAD)"

STATE=/opt/tnportal/switch/$ENVIRONMENT.color
answers() { curl -fsS -o /dev/null --max-time 5 "http://127.0.0.1:$1/login"; }
keep_images() {
  # Keep the builds named (the running ones, the way back); drop older ones.
  local keep="$*"
  docker images "$IMAGE" --format '{{.Tag}}' | while read -r t; do
    case " $keep " in *" $t "*) ;; *) docker rmi "$IMAGE:$t" >/dev/null 2>&1 || true ;; esac
  done
  docker image prune -f >/dev/null 2>&1 || true
  # The build cache grows with every build (9.5 GB by 6 October 2026); keep 3 GB.
  docker builder prune -f --keep-storage 3gb >/dev/null 2>&1 || true
}

if [ -f "$STATE" ]; then
  # ── With the switch ──
  OLD="$(cat "$STATE")"; [ "$OLD" = blue ] && NEW=green || NEW=blue
  port_of() { [ "$1" = blue ] && echo $((PORT + 100)) || echo $((PORT + 200)); }
  colour() { PORTAL_TAG="$2" PORTAL_CONTAINER="$CONTAINER-$1" HOST_PORT="$(port_of "$1")" PORTAL_NETWORK="${PROJECT}_net" \
    docker compose -p "$PROJECT-$1" --env-file "$ENV_FILE" -f deploy/portal/docker-compose.yml "${@:3}"; }
  OLD_TAG="$(docker inspect --format '{{.Config.Image}}' "$CONTAINER-$OLD" 2>/dev/null || true)"; OLD_TAG="${OLD_TAG##*:}"

  echo "Building $SHA for $ENVIRONMENT ($NEW, beside $OLD)"
  # Built under the colour's own settings, so the image is the one it runs.
  PORTAL_TAG="$SHA" PORTAL_CONTAINER="$CONTAINER-$NEW" HOST_PORT="$(port_of "$NEW")" PORTAL_NETWORK="${PROJECT}_net" \
    nice -n 10 docker compose -p "$PROJECT-$NEW" --env-file "$ENV_FILE" -f deploy/portal/docker-compose.yml build --pull
  colour "$NEW" "$SHA" up -d --no-build --force-recreate

  ok=0
  for _ in $(seq 1 45); do if answers "$(port_of "$NEW")"; then ok=1; break; fi; sleep 2; done
  if [ "$ok" != 1 ]; then
    echo "The new build ($NEW) did not answer; $OLD keeps serving" >&2
    colour "$NEW" "$SHA" stop >/dev/null 2>&1 || true
    exit 1
  fi

  # Point the switch at the new colour and reload it (a check first, so a bad file never goes live).
  CONF=/opt/tnportal/switch/$ENVIRONMENT.conf
  SW="tnportal-switch-$ENVIRONMENT"
  cp "$CONF" "$CONF.before" 2>/dev/null || true
  # Written over the same file (never replaced): the switch mounts this one file, and a
  # new file would stay invisible to it (the staging test of 15 December 2026).
  sed "s/__UPSTREAM__/$CONTAINER-$NEW/" deploy/switch/nginx.conf.template > "$CONF"
  if ! docker exec "$SW" grep -q "$CONTAINER-$NEW:" /etc/nginx/conf.d/default.conf || ! docker exec "$SW" nginx -t >/dev/null 2>&1; then
    echo "The switch refused the new setting; $OLD keeps serving" >&2
    [ -f "$CONF.before" ] && cp "$CONF.before" "$CONF"
    colour "$NEW" "$SHA" stop >/dev/null 2>&1 || true
    exit 1
  fi
  docker exec "$SW" nginx -s reload
  echo "$NEW" > "$STATE"
  sleep 2
  # It must answer, and from the new colour: what the switch runs now names it.
  if ! answers "$PORT" || ! docker exec "$SW" nginx -T 2>/dev/null | grep -q "proxy_pass http://$CONTAINER-$NEW:3000"; then
    echo "The switch does not serve $NEW after the reload; going back to $OLD" >&2
    cp "$CONF.before" "$CONF"; docker exec "$SW" nginx -s reload; echo "$OLD" > "$STATE"
    colour "$NEW" "$SHA" stop >/dev/null 2>&1 || true
    exit 1
  fi
  echo "Live on $ENVIRONMENT: $SHA"

  # The old colour finishes what it was answering, then stops (kept, for a quick way back).
  sleep 60
  docker stop "$CONTAINER-$OLD" >/dev/null 2>&1 || true
  keep_images "$SHA" "$OLD_TAG"
  exit 0
fi

# ── Without the switch (until deploy/switch/setup.sh has run for this environment) ──
PREV="$(docker inspect --format '{{.Config.Image}}' "$CONTAINER" 2>/dev/null || true)"
compose() { PORTAL_TAG="$1" PORTAL_NETWORK="${PROJECT}_default" docker compose -p "$PROJECT" --env-file "$ENV_FILE" -f deploy/portal/docker-compose.yml "${@:2}"; }

echo "Building $SHA for $ENVIRONMENT"
PORTAL_TAG="$SHA" PORTAL_NETWORK="${PROJECT}_default" nice -n 10 docker compose -p "$PROJECT" --env-file "$ENV_FILE" -f deploy/portal/docker-compose.yml build --pull
compose "$SHA" up -d

for _ in $(seq 1 30); do
  if answers "$PORT"; then
    echo "Live on $ENVIRONMENT: $SHA"
    keep_images "$SHA" "${PREV##*:}"
    exit 0
  fi
  sleep 2
done

echo "The new build did not answer; going back to ${PREV:-nothing}" >&2
if [ -n "$PREV" ]; then
  compose "${PREV##*:}" up -d --no-build
fi
exit 1
