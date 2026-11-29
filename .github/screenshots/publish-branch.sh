#!/usr/bin/env bash
# Updates the screenshots branch for one pull request.
#
#   publish-branch.sh <pr-number> <image-dir> <head-sha>   replace the PR's images with these
#   publish-branch.sh <pr-number>                          remove the PR's images (PR closed)
#
# The branch is rewritten as a single commit each time, so old images don't pile up in its
# history. --force-with-lease makes a push fail, rather than overwrite, when another PR's run
# updated the branch in between; the script then starts again from the new tip.
#
# Env: GH_TOKEN (contents: write), GITHUB_REPOSITORY, SCREENSHOTS_BRANCH.

set -euo pipefail

: "${GH_TOKEN:?GH_TOKEN is not set}"
: "${GITHUB_REPOSITORY:?GITHUB_REPOSITORY is not set}"
: "${SCREENSHOTS_BRANCH:?SCREENSHOTS_BRANCH is not set}"

pr="${1:?pull request number required}"
src="${2:-}"
sha="${3:-}"

if [[ ! "$pr" =~ ^[0-9]+$ ]]; then
	echo "::error::Pull request number must be numeric."
	exit 1
fi
if [[ -n "$src" ]]; then
	if [[ ! "$sha" =~ ^[0-9a-f]{40}$ ]]; then
		echo "::error::Head SHA must be a full commit SHA."
		exit 1
	fi
	if ! compgen -G "${src}/*.jpg" > /dev/null; then
		echo "::error::No screenshots found in ${src}."
		exit 1
	fi
	src="$(cd "$src" && pwd)"
fi

remote="https://github.com/${GITHUB_REPOSITORY}.git"
ref="refs/heads/${SCREENSHOTS_BRANCH}"
auth="$(printf 'x-access-token:%s' "$GH_TOKEN" | base64 -w0)"
echo "::add-mask::${auth}"

export GIT_AUTHOR_NAME="github-actions[bot]"
export GIT_AUTHOR_EMAIL="41898282+github-actions[bot]@users.noreply.github.com"
export GIT_COMMITTER_NAME="$GIT_AUTHOR_NAME"
export GIT_COMMITTER_EMAIL="$GIT_AUTHOR_EMAIL"

for attempt in 1 2 3 4 5; do
	work="$(mktemp -d)"
	git -C "$work" init -q
	git -C "$work" config "http.https://github.com/.extraheader" "AUTHORIZATION: basic ${auth}"

	base=""
	# A failed listing (network, auth) must not read as "no branch", or cleanup would report success
	# and leave the images behind. Retry it like a rejected push.
	if ! heads="$(git -C "$work" ls-remote "$remote" "$ref")"; then
		echo "Couldn't list ${SCREENSHOTS_BRANCH} on the remote; retrying."
		sleep $((attempt * 3))
		continue
	fi

	# ls-remote patterns also match on the tail of a ref (feature/pr-screenshots), so compare the
	# full ref name exactly.
	if awk -v ref="$ref" '$2 == ref { found = 1 } END { exit !found }' <<< "$heads"; then
		git -C "$work" fetch -q --depth=1 "$remote" "$ref"
		base="$(git -C "$work" rev-parse FETCH_HEAD)"
		git -C "$work" checkout -q --detach FETCH_HEAD
	elif [[ -z "$src" ]]; then
		echo "No ${SCREENSHOTS_BRANCH} branch, so there is nothing to remove."
		exit 0
	fi

	rm -rf "${work}/pr-${pr}"
	if [[ -n "$src" ]]; then
		mkdir -p "${work}/pr-${pr}/${sha:0:7}"
		cp "${src}"/*.jpg "${work}/pr-${pr}/${sha:0:7}/"
	fi

	cat > "${work}/README.md" <<'EOF'
# PR screenshots

Written by `.github/workflows/pr-screenshots.yml`: one folder per open pull request, holding the
screenshots its PR comment shows. The workflow rewrites this branch as a single commit on every
run and removes a PR's folder when the PR closes. Don't commit here by hand.

`apps/website/vercel.json` turns off Vercel's Git deployments for this branch. Without it, every
push here starts a Vercel build that fails because the project's root directory doesn't exist.
EOF

	# Vercel builds every pushed branch and reads vercel.json from the project's root directory
	# (apps/website) in the pushed commit. Write one that turns Git deployments off, so pushes here
	# stop creating failed "Root Directory does not exist" deployments.
	mkdir -p "${work}/apps/website"
	cat > "${work}/apps/website/vercel.json" <<'EOF'
{
	"$schema": "https://openapi.vercel.sh/vercel.json",
	"git": {
		"deploymentEnabled": false
	}
}
EOF

	git -C "$work" add -A
	tree="$(git -C "$work" write-tree)"
	if [[ -n "$base" && "$tree" == "$(git -C "$work" rev-parse "${base}^{tree}")" ]]; then
		echo "${SCREENSHOTS_BRANCH} is already up to date."
		exit 0
	fi

	if [[ -n "$src" ]]; then
		message="chore: screenshots for #${pr} at ${sha:0:7}"
	else
		message="chore: remove screenshots for #${pr}"
	fi
	commit="$(git -C "$work" commit-tree "$tree" -m "$message")"

	# An empty expected value means "the branch must not exist yet".
	if git -C "$work" push -q "--force-with-lease=${ref}:${base}" "$remote" "${commit}:${ref}"; then
		echo "Updated ${SCREENSHOTS_BRANCH} (attempt ${attempt})."
		exit 0
	fi

	echo "Push to ${SCREENSHOTS_BRANCH} was rejected; retrying from the new tip."
	sleep $((attempt * 3))
done

echo "::error::Couldn't update ${SCREENSHOTS_BRANCH} after 5 attempts."
exit 1
