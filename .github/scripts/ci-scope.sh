#!/usr/bin/env bash
# Works out which apps CI checks, and writes it to $GITHUB_ENV (via git, no token needed):
#   CI_APPS       "all", or the apps a pull request touches (e.g. "pantri website")
#   CI_FILTER     pnpm filter arguments for those apps ("" means every app)
#
# Pull requests that only touch files under apps/<name>/ check just those apps.
# Anything else (the lockfile, workflows, root config) checks everything, and so
# do pushes to dev and main, which the deploy workflows run.
set -euo pipefail

apps="all"
if [[ "${GITHUB_EVENT_NAME:-}" == "pull_request" ]]; then
  # A pull request checks out its merge commit; its first parent is the base branch,
  # so this diff is exactly what the PR changes. Needs checkout's fetch-depth: 2.
  if files=$(git diff --name-only HEAD^1 HEAD 2>/dev/null) && [[ -n "$files" ]]; then
    if ! printf '%s\n' "$files" | grep -qv '^apps/[^/]*/'; then
      apps=$(printf '%s\n' "$files" | cut -d/ -f2 | sort -u | tr '\n' ' ' | sed 's/ $//')
    fi
  fi
fi

filter=""
if [[ "$apps" != "all" ]]; then
  for app in $apps; do filter+=" --filter ./apps/${app}"; done
fi

echo "CI_APPS=${apps}" >> "$GITHUB_ENV"
echo "CI_FILTER=${filter# }" >> "$GITHUB_ENV"
echo "Checking: ${apps}"
