# Tasks: Every commit of a pull request adds a changeset

Parent: torrent-tv/meta#546, ha-addon part (port of torrent-tv/proxy#131). Branch `ci/ttv-546-atomic-commits`. The changeset
block of `scripts/check.sh` and `.githooks/pre-push` are the same in proxy, server and infra
(their own pull requests and copies of this change). The pull request is one atomic commit with
one changeset (design, "Where folding happens").

## Acceptance criteria

The ids are those of the issue. AC-1 (the rule in `meta/AGENTS.md`) is meta's.

- AC-2: `bash scripts/check.sh commit-changesets <base> <head>` fails, naming the commit, when a
  commit of the range adds no changeset or is a merge commit, and when a spec-only commit precedes
  a commit with a changeset, and when a commit changes only paths under `openspec/` or a
  `.changeset/` folder (an archive and a changeset, a spec and a changeset, a changeset alone); it passes a range of commits that each add at least one (a commit
  with two passes), also after that range is rebased onto a `main` the version job rewrote. Check: the test file of
  task 1.6 and `bash scripts/check.sh changesets-selftest`.
- AC-3: `bash scripts/check.sh changesets-selftest` passes and holds every case of design,
  "Self-test". Check: its output lists each case with `ok:`.
- AC-4: job `checks` of `main.yml` has the step `Every commit of the pull request adds a changeset and holds more than openspec/ or changeset files`, `if: github.event_name == 'pull_request' && matrix.head`, running
  `bash scripts/check.sh commit-changesets origin/main "$HEAD_SHA"`. Check: the test file of task
  1.6 reads the workflow text; the scratch-repository run of the check on bad input is listed in
  the pull request.
- AC-5: `.githooks/pre-push` (mode 100755) refuses a push of a branch with a commit that adds no
  changeset and the remote branch stays absent; it passes an atomic branch, a branch deletion and
  a tag push; it refuses when the remote's `main` cannot be fetched. Check: the test file of task
  1.6 and `changesets-selftest`, both in a scratch repository with a bare origin.
- AC-6: the changeset block of `scripts/check.sh` equals the other three repositories' apart from
  `CHANGESET_DIR` and `CHANGESET_EMPTY_ALLOWED`, and `.githooks/pre-push` is byte-identical in the
  four. Check: `diff` of the block and `git hash-object .githooks/pre-push` in each repository,
  once all four are merged.
- AC-7: `AGENTS.md` names `commit-changesets` and the pre-push hook in "Release path", and
  no longer says that `changeset-format` checks a changeset per commit.
  Check: `grep -n 'commit-changesets\|pre-push\|adds a changeset each' AGENTS.md`.

## 1. Code

- [x] 1.1 `scripts/check.sh`: `commit_changesets` in the changeset block after `changeset_format`
      (design, "The check"); dispatcher line and both usage lines name `commit-changesets`.
- [x] 1.2 `changesets_selftest`: the cases of design, "Self-test".
- [x] 1.3 `.github/workflows/main.yml`: the step of design, "The workflow step".
- [x] 1.4 `.githooks/pre-push`: the file of design, "The hook", mode 100755.
- [x] 1.5 `AGENTS.md`: AC-7.
- [x] 1.6 `test/check-commit-changesets.test.js` (proxy's test with the changeset directory
      `torrent_tv_proxy/.changeset/`, the package `torrent-tv-ha-addon` and one more case, an empty
      changeset counts as one): copies `scripts/check.sh` and `.githooks/pre-push` into scratch
      repositories; no network, no torrent. `main.yml` runs it in the step `Commit changeset check`.
- [x] 1.7 A changeset for `"torrent-tv-ha-addon"` (`torrent_tv_proxy/.changeset/`), plain text.
- [x] 1.8 Archive this change in the same commit (it completes it), then run
      `node --test test/check-commit-changesets.test.js` and `bash scripts/check.sh changesets-selftest`; fold into one commit before the first push.

- [x] 1.9 `commit_changesets`: the refusal of a commit that holds only `openspec/` and changeset
      paths (design, fact 12 and "The check"), five cases in `changesets_selftest` and in
      `test/check-commit-changesets.test.js` (archive and changeset, spec and changeset, a
      changeset alone, a non-ASCII spec path: refused; code, spec, archive and changeset, `README.md` and changeset:
      passed); `AGENTS.md`: one clause.

## 2. Test plan

Ported from proxy's test plan (torrent-tv/proxy#131); the cases are the same, plus the empty changeset.

### Scope and risk

1. In scope: the `commit_changesets` function and its dispatcher line in `scripts/check.sh`
   (AC-2), the step in `.github/workflows/main.yml` (AC-4), `.githooks/pre-push` (AC-5), all in
   `test/check-commit-changesets.test.js`. Risk area: release scripts, high: a wrong
   pass lets a role-split history reach `main`, a wrong refusal blocks every push.
2. Out of scope: the cases of `changesets_selftest` (task 1.2 is the implementer's code, written
   from design, "Self-test"; AC-3 is checked by running it); the text of `AGENTS.md` (AC-7, a
   `grep`); the byte equality across four repositories (AC-6, a `diff` once all are merged);
   `fixup!`, `squash!` and `amend!` subjects (refused by `.githooks/commit-msg` and the commitlint
   step, design fact 6); `changeset-format` and `copies`, unchanged.

### Types and levels

One level, integration: the real `scripts/check.sh` and `.githooks/pre-push` copied into a scratch
git repository under the temp directory, with a bare repository beside it as `origin`. Only git and
bash run: no network, no torrent. The workflow case reads `main.yml` as text. Command:
`node --test test/check-commit-changesets.test.js` (this repository has no torrent code; `main.yml` runs each test file in its own step).

### Cases

AC-2, `commit-changesets <base> <head>`:

1. Refused and named by its short hash: a commit with no changeset; a merge commit; a spec-only
   commit before a commit with code and changeset (only the spec commit is named); several
   commits with no changeset in one run are all named, and a commit with two changesets between
   them is not; a commit that adds only `README.md` and
   `config.json` of `torrent_tv_proxy/.changeset/`; a commit that edits a changeset already on the branch;
   an archive-only commit with a changeset; a spec-only commit with a changeset; a commit that
   changes only a changeset under `torrent_tv_proxy/.changeset/`.
2. Passed: a commit that adds two changesets; two commits that each add one (the success line is
   `every commit of the pull request adds a changeset`); the same after a rebase onto a `main` that the version
   job rewrote; an empty range (boundary); a commit with code, spec, archive and a changeset; a
   docs-only commit (`README.md`) with a changeset.
3. Without arguments the range is `origin/main..HEAD` (a local `main` that would hide the commit
   is set).
4. A range git cannot read fails closed, with no success line: a base that does not resolve
   (`origin/nonexistent`) and a head that does not resolve (`deadbeef`).

AC-4: the step exists with its `if:` and `run:` lines and comes after the changeset format step.

AC-5, `.githooks/pre-push`: executable; refuses the role-split branch and the remote branch stays absent;
passes a branch with a commit of two changesets, an atomic branch and the hook runs the
check (its output line is on stderr); passes a branch deletion without running the check; passes a
tag push; refuses when the remote's `main` cannot be fetched (a bare remote without `main`);
checks against the remote's current `main`, not a stale `origin/main`.

Not covered: a push to `main` itself (checked like any branch, design); a remote that does not
exist (same code path as the missing `main`).

### Rules and exit

Tests use no timers; each has a 60 s bound as a backstop. Result of the port (2026-12-20):
`node --test test/check-commit-changesets.test.js` passes 23 of 23 and
`bash scripts/check.sh changesets-selftest` exits 0. After the refusal of a commit of only
`openspec/` and changeset paths (task 1.9) the test file passes 29 of 29 and the self-test lists 58 `ok:` lines and exits 0;
on the function without the refusal the three refused cases fail (test file: 25 pass, 3 fail; self-test: three
`expected fail, exit status 0`). Proxy's review found that git quotes a non-ASCII path unless `-z` is
given, so a spec-only commit with a non-ASCII name passed; both copies read the paths with `-z` and
have a case for a non-ASCII path under `openspec/` (refused) and outside it (passed). The ported cases are those of proxy's test, whose
mutation check (proxy#131) is not repeated here; the one new case, an empty changeset counts as one, is
not mutation-tested.
