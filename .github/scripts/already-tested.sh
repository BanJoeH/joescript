#!/usr/bin/env bash
# Whether this push is a pull request merge that the pull request's own CI already passed
# on exactly this code. Writes tested=true or tested=false to $GITHUB_OUTPUT. Needs gh and
# GH_TOKEN with actions, contents and pull-requests read.
#
# A pull request's CI runs on its branch merged into the base as the base was then. The
# real merge commit (parents: the base, the branch) is that same code when the branch is
# the head CI passed on, and the base hadn't moved on since that run started. Anything
# else, or any doubt (a squash merge, a direct push, an API error), says false, so the
# deploy runs CI first.
set -uo pipefail

tested=false
reason="not a push"
finish() {
  echo "tested=${tested}" >> "$GITHUB_OUTPUT"
  echo "Already tested: ${tested} (${reason})"
}
trap finish EXIT

[[ "${GITHUB_EVENT_NAME:-}" == "push" ]] || exit 0
repo="$GITHUB_REPOSITORY"
sha="$GITHUB_SHA"
branch="${GITHUB_REF#refs/heads/}"

# The merge commit's parents: the base as it was before the merge, then the branch head.
parents=$(gh api "repos/${repo}/commits/${sha}" --jq '[.parents[].sha] | join(" ")' 2>/dev/null) || {
  reason="could not read the commit"; exit 0; }
read -r base head extra <<< "$parents"
if [[ -z "${head:-}" || -n "${extra:-}" ]]; then reason="not a two-parent merge"; exit 0; fi

pr=$(gh api "repos/${repo}/commits/${sha}/pulls" \
  --jq "[.[] | select(.merge_commit_sha == \"${sha}\" and .head.sha == \"${head}\")][0].number // empty" 2>/dev/null)
[[ -n "$pr" ]] || { reason="not a pull request merge"; exit 0; }

# When the base branch became the commit the merge sits on.
base_since=$(gh api "repos/${repo}/activity?ref=refs/heads/${branch}&per_page=100" \
  --jq "[.[] | select(.after == \"${base}\")][0].timestamp // empty" 2>/dev/null)
[[ -n "$base_since" ]] || { reason="could not tell when ${branch} reached ${base:0:7}"; exit 0; }

# The pull request's latest passing CI run on that head, started once the base was there.
run=$(gh api "repos/${repo}/actions/workflows/ci.yml/runs?event=pull_request&head_sha=${head}&status=success&per_page=20" \
  --jq "[.workflow_runs[] | select(.created_at > \"${base_since}\")][0].html_url // empty" 2>/dev/null)
[[ -n "$run" ]] || { reason="#${pr}'s CI didn't pass on this head after ${branch} reached ${base:0:7}"; exit 0; }

tested=true
reason="#${pr} passed CI on this code: ${run}"
