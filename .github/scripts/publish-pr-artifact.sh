#!/usr/bin/env bash
# Publishes one Markdown or HTML file as a pull request artifact (the PR's Artifacts tab, a GitHub
# public preview). Publishing under the same name saves a new version of the workflow's own
# artifact, so each push updates it in place. The version is tied to the commit that was checked.
#
# Usage: publish-pr-artifact.sh <name> <file> [generic|embedded_html]
# Env:
#   GH_TOKEN           token with pull-requests: write
#   GITHUB_REPOSITORY  owner/name
#   PR_NUMBER          pull request number
#   HEAD_SHA           full commit SHA the report describes
#
# Markdown with image attachments needs the gh-pr-artifact extension instead (see
# pr-screenshots.yml); this script sends text only.
#
# The preview can change or be switched off, so a failure here is reported as a warning and the
# script exits 0. Every report also stays in the run's workflow artifacts and job summary.
set -euo pipefail

name="${1:?name required}"
file="${2:?file required}"
type="${3:-generic}"

if [[ ! "$name" =~ ^[A-Za-z0-9]([A-Za-z0-9\ ._-]*[A-Za-z0-9])?$ ]]; then
  echo "::error::Artifact name \"${name}\" must start and end with a letter or number."
  exit 1
fi
if [[ "$type" != "generic" && "$type" != "embedded_html" ]]; then
  echo "::error::Unknown artifact type \"${type}\"."
  exit 1
fi
if [[ ! "${PR_NUMBER:-}" =~ ^[0-9]+$ || ! "${HEAD_SHA:-}" =~ ^[0-9a-f]{40}$ ]]; then
  echo "::error::PR_NUMBER and HEAD_SHA must be set."
  exit 1
fi
if [[ ! -s "$file" ]]; then
  echo "::error::${file} is missing or empty."
  exit 1
fi

encoded_name="${name// /%20}"

if gh api --method PUT "repos/${GITHUB_REPOSITORY}/pulls/${PR_NUMBER}/artifacts/${encoded_name}" \
  -f "type=${type}" -f "commit_oid=${HEAD_SHA}" -F "body=@${file}" > /dev/null; then
  echo "Published \"${name}\" to the Artifacts tab of #${PR_NUMBER} for ${HEAD_SHA:0:7}."
else
  echo "::warning title=PR artifact not published::Could not publish \"${name}\" as a pull request artifact. The preview may be off or changed; the report is still in this run's artifacts and summary."
fi
