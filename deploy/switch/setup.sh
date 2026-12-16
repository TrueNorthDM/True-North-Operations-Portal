#!/usr/bin/env bash
# Puts the switch in front of one environment, once (owner, 15 December 2026;
# deploy/switch/README.md). Run as the portal user:
#   /opt/tnportal/app/deploy/switch/setup.sh <staging|production>
#   /opt/tnportal/app/deploy/switch/setup.sh <staging|production> undo
#
# 1. starts the build that runs now as the "blue" colour, beside the old container
# 2. once blue answers, stops the old container and starts the switch on its
#    address (the only moment the address is down: a second or two)
# 3. from then on deploy.sh swaps colours with no downtime.
# Undo puts the old container back on its address and removes the switch.
set -euo pipefail
APP=/opt/tnportal/app
ENVIRONMENT="${1:-}"; ACTION="${2:-setup}"
case "$ENVIRONMENT" in
  production) ENV_FILE=/opt/tnportal/portal.env;  PROJECT=tnportal;         CONTAINER=tnportal-portal;  PORT=3000; NET=supabase_default ;;
  staging)    ENV_FILE=/opt/tnportal/staging.env; PROJECT=tnportal-staging; CONTAINER=tnportal-staging; PORT=3001; NET=supabase-staging_default ;;
  *) echo "Usage: $0 <staging|production> [undo]" >&2; exit 2 ;;
esac
cd "$APP"
DIR=/opt/tnportal/switch; STATE=$DIR/$ENVIRONMENT.color; CONF=$DIR/$ENVIRONMENT.conf
SWITCH=tnportal-switch-$ENVIRONMENT
answers() { curl -fsS -o /dev/null --max-time 5 "http://127.0.0.1:$1/login"; }
switch_compose() { SWITCH_CONTAINER="$SWITCH" SWITCH_PORT="$PORT" SWITCH_CONF="$CONF" PORTAL_ALIAS="$CONTAINER" PORTAL_NETWORK="${PROJECT}_net" SUPABASE_NETWORK="$NET" \
  docker compose -p "$SWITCH" -f deploy/switch/docker-compose.yml "$@"; }

if [ "$ACTION" = undo ]; then
  switch_compose down || true
  docker start "$CONTAINER"
  for _ in $(seq 1 30); do answers "$PORT" && break; sleep 2; done
  answers "$PORT" || { echo "$CONTAINER does not answer" >&2; exit 1; }
  for c in blue green; do docker stop "$CONTAINER-$c" >/dev/null 2>&1 || true; done
  rm -f "$STATE"
  echo "Back to the old container on 127.0.0.1:$PORT"
  exit 0
fi

[ -f "$STATE" ] && { echo "The switch is already set up for $ENVIRONMENT ($(cat "$STATE"))"; exit 0; }
mkdir -p "$DIR"
docker network inspect "${PROJECT}_net" >/dev/null 2>&1 || docker network create "${PROJECT}_net" >/dev/null
TAG="$(docker inspect --format '{{.Config.Image}}' "$CONTAINER")"; TAG="${TAG##*:}"
BLUE_PORT=$((PORT + 100))

echo "Starting $TAG as $CONTAINER-blue on 127.0.0.1:$BLUE_PORT"
PORTAL_TAG="$TAG" PORTAL_CONTAINER="$CONTAINER-blue" HOST_PORT="$BLUE_PORT" PORTAL_NETWORK="${PROJECT}_net" \
  docker compose -p "$PROJECT-blue" --env-file "$ENV_FILE" -f deploy/portal/docker-compose.yml up -d --no-build
for _ in $(seq 1 45); do answers "$BLUE_PORT" && break; sleep 2; done
answers "$BLUE_PORT" || { echo "Blue does not answer; nothing changed" >&2; docker stop "$CONTAINER-blue" >/dev/null 2>&1 || true; exit 1; }

sed "s/__UPSTREAM__/$CONTAINER-blue/" deploy/switch/nginx.conf.template > "$CONF"
echo "Moving 127.0.0.1:$PORT from $CONTAINER to the switch"
docker stop "$CONTAINER" >/dev/null
if ! switch_compose up -d; then
  echo "The switch did not start; the old container is back" >&2
  docker start "$CONTAINER" >/dev/null; exit 1
fi
for _ in $(seq 1 15); do answers "$PORT" && break; sleep 1; done
if ! answers "$PORT"; then
  echo "The switch does not answer; the old container is back" >&2
  switch_compose down || true; docker start "$CONTAINER" >/dev/null; exit 1
fi
echo blue > "$STATE"
echo "Switch live on 127.0.0.1:$PORT, serving $CONTAINER-blue. The old $CONTAINER is stopped (kept for undo)."
