# PR screenshots

Written by `.github/workflows/pr-screenshots.yml`: one folder per open pull request, holding the
screenshots its PR comment shows. The workflow rewrites this branch as a single commit on every
run and removes a PR's folder when the PR closes. Don't commit here by hand.

`apps/website/vercel.json` turns off Vercel's Git deployments for this branch. Without it, every
push here starts a Vercel build that fails because the project's root directory doesn't exist.
