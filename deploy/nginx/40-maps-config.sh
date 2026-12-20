#!/bin/sh
# Runs from the nginx image's entrypoint before nginx starts. Writes the browser's Google Maps
# settings from environment variables, so the key lives in your local .env file and never in
# the image or in git. With no key set, the app shows its usual "no API key configured" notice.
set -eu

key="${MAPS_API_KEY:-}"
map_id="${MAPS_MAP_ID:-DEMO_MAP_ID}"

# Google keys and map IDs are letters, digits, '-' and '_'. Refusing anything else also means
# neither value can break out of the JSON string it is written into.
for value in "$key" "$map_id"; do
  case "$value" in
    *[!A-Za-z0-9_-]*)
      echo "40-maps-config.sh: MAPS_API_KEY and MAPS_MAP_ID may only contain letters, digits, '-' and '_'." >&2
      exit 1
      ;;
  esac
done

mkdir -p /tmp/maps-config
printf '{\n  "apiKey": "%s",\n  "mapId": "%s"\n}\n' "$key" "$map_id" \
  > /tmp/maps-config/maps-config.local.json

if [ -n "$key" ]; then
  echo "40-maps-config.sh: Google Maps key configured."
else
  echo "40-maps-config.sh: no MAPS_API_KEY set; maps will show the no-key notice."
fi
