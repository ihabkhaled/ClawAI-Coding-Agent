#!/usr/bin/env bash
# Builds the desktop image for every platform of $PLATFORMS and refuses it when it holds Node.js, runs
# as root or has a known HIGH or CRITICAL vulnerability. Run by .github/workflows/desktop-image.yml.
set -euo pipefail

for platform in ${PLATFORMS//,/ }; do
  image="clawai-desktop:${platform##*/}"
  docker buildx build --platform "$platform" --pull --load --tag "$image" resources/desktop

  user="$(docker image inspect --format '{{.Config.User}}' "$image")"
  test "$user" = "10001:10001" || { echo "::error::$image runs as $user"; exit 1; }
  # Root only for this look: the image user cannot open every folder, and find then fails the run.
  found="$(docker run --rm --network=none --user 0:0 --platform "$platform" --entrypoint /usr/bin/find "$image" \
    / -xdev \( -name node -o -name nodejs -o -name npm -o -name node_modules \) -print -quit)"
  test -z "$found" || { echo "::error::Node.js found in $image: $found"; exit 1; }

  docker run --rm -v /var/run/docker.sock:/var/run/docker.sock "$TRIVY_IMAGE" image \
    --exit-code 1 --severity HIGH,CRITICAL --ignore-unfixed --scanners vuln,secret \
    --platform "$platform" "$image"
done
