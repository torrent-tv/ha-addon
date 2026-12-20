# Proposal: Every commit of a pull request adds a changeset

Issue: torrent-tv/meta#546 (ha-addon part, a port of torrent-tv/proxy#131; proxy, server and
infra have their own copy of this change, and the rule is written in `meta/AGENTS.md`).

## Why

Coordinated tasks reached `main` as several commits split by role: spec, tests, code, review
fixes, an OpenSpec archive and a separate changeset commit (meta#520, in proxy: `04763fb2` to `8ac6fe5e`
on `origin/main`, 10 commits, 7 of them without a changeset). A commit without its spec or
tests cannot be reverted alone, and a docs-only commit released a version of its own (proxy
2.108.34, the archive and changeset commits `e4cd028e` and `8ac6fe5e`). Nothing checks it:
the pull request steps of `main.yml` check that the pull request adds a changeset
(`changeset status --since=origin/main`) and that each added changeset is plain text
(`scripts/check.sh changeset-format`), not that each commit adds one.

The owner, 2026-12-20: «коммитов без чернджсета быть не должно»; «я не понимаю какого хуя у
тебя опен спек или документация не идут со связанными изменениями в коде»; «измени инструкции
по проекту так что бы проблема в будущем не возникла. добавь хук елси надо».

## What changes

1. `scripts/check.sh`, in the changeset block that is the same in proxy, server, ha-addon and
   infra: the function `commit_changesets <base> <head>` and the subcommand
   `commit-changesets [<base> [<head>]]`. It fails when a commit of `<base>..<head>` adds no
   changeset (`changeset_files`), a merge commit included, and names each
   such commit with the remedy. It also fails a commit whose changed paths are all under
   `openspec/` or a `.changeset/` folder: an archive, a spec or a changeset is never a commit of its
   own (design, fact 12).
2. `changesets_selftest` gains the cases of the check and of the hook (design, "Self-test").
3. `.github/workflows/main.yml`, job `checks`: the step `Every commit of the pull request adds a changeset and holds more than openspec/ or changeset files` (`bash scripts/check.sh commit-changesets origin/main "$HEAD_SHA"`), on a
   pull request's head leg only, beside `changeset-format`.
4. `.githooks/pre-push` (new, byte-identical in the four repositories): runs the same check
   for each pushed branch against the remote's `main`, fetched for the push. CI is the gate;
   the hook is earlier feedback. `meta/scripts/setup-agents.sh` already sets
   `core.hooksPath .githooks` in every checkout, so no setup changes.
5. `AGENTS.md`, "Release path": names `commit-changesets` and
   the pre-push hook, and stops saying that `changeset-format` checks a changeset per commit.
6. `test/check-commit-changesets.test.js` and its own step `Commit changeset check` in `main.yml`
   (this repository runs each test file in its own step): tests of the check, the hook and the
   workflow step. Differences from proxy's test: the changeset directory is
   `torrent_tv_proxy/.changeset/`, the package in the front matter is `torrent-tv-ha-addon`, the
   file sits in `test/`, and one more case: an empty changeset counts as one (here
   `CHANGESET_EMPTY_ALLOWED=yes`).

## Out of scope

Rewriting existing history (meta#545); release App pushes without a pull request
(`dependencies.yml`, install commits), which already add one changeset each and are not
checked by this step; the rule text and the folding step of the roles (`meta/AGENTS.md`);
`fixup!`, `squash!` and `amend!` commits, which `.githooks/commit-msg` and the commitlint step
already refuse (design, fact 6); whether a commit may add an empty changeset (unchanged:
`CHANGESET_EMPTY_ALLOWED=yes` here; an empty changeset counts as the one a commit adds).
