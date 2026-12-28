#!/usr/bin/env bash
# Print one ID for everything that ships in a commit. Plans, prototypes and docs
# do not change it, so merging them never redeploys. Reverting restores it.
set -euo pipefail
cd "$(dirname "$0")/.."
git ls-tree "${1:-HEAD}" -- Dockerfile .dockerignore apps compose.yaml games \
  package-lock.json package.json packages scripts/build.mjs \
  scripts/cloudflare.mjs tsconfig.json wrangler.template.json |
  git hash-object --stdin
