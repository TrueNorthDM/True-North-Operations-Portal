#!/usr/bin/env bash
# The container that serves an environment now (owner, 15 December 2026).
#   active.sh <production|staging>   prints its name
# With the switch (deploy/switch/README.md) it is the colour in
# /opt/tnportal/switch/<env>.color; before it, the one fixed name.
set -euo pipefail
case "${1:-production}" in
  production) BASE=tnportal-portal ;;
  staging)    BASE=tnportal-staging ;;
  *) echo "Usage: $0 <production|staging>" >&2; exit 2 ;;
esac
STATE=/opt/tnportal/switch/${1:-production}.color
if [ -f "$STATE" ]; then echo "$BASE-$(cat "$STATE")"; else echo "$BASE"; fi
