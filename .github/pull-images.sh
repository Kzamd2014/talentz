#!/usr/bin/env bash
# Downloads container images before CI uses them, with retries and a second
# source. Free registries limit downloads per address, and GitHub's runners
# share theirs with everyone, so any one registry refuses now and then.
#   .github/pull-images.sh mirror.gcr.io/library/postgres:17-alpine ...
set -uo pipefail

for image in "$@"; do
  sources=("$image")
  # Google's and Amazon's copies of Docker Hub's official images are the same.
  if [[ $image == mirror.gcr.io/library/* ]]; then
    sources+=("public.ecr.aws/docker/library/${image#mirror.gcr.io/library/}")
  fi
  pulled=""
  for attempt in 1 2 3 4; do
    for source in "${sources[@]}"; do
      if docker pull --quiet "$source"; then
        # Same name either way, so Compose and the Dockerfile find it.
        [[ $source == "$image" ]] || docker tag "$source" "$image"
        pulled=yes
        break 2
      fi
      echo "Couldn't download $source (attempt $attempt)"
    done
    sleep $((attempt * 5))
  done
  if [[ -z $pulled ]]; then
    echo "::error::$image could not be downloaded from any registry"
    exit 1
  fi
done
