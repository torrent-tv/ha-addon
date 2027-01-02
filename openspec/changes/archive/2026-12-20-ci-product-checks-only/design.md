# Design: CI checks the product; the process is checked where the work is done

Issue: torrent-tv/meta#553. Facts first, each with its anchor (line numbers of this branch's base,
`1515014`), then the decisions. The words of the owner are quoted from the issue.

## Facts

1. `.github/workflows/main.yml`, job `checks` (207-321): the process steps are at 243-312, the
   product steps `config.yaml states the package.json version` (285), `Native Docker health check`
   (287), `The locked proxy tree is self-contained` (289) and `Pull request adds a changeset` (291,
   `working-directory: torrent_tv_proxy`) among them. Job `plan` (177-205) adds a `Checks of <sha>`
   leg for each commit that adds a changeset; `lint` (323), `build` (358) and `required` (382, names
   no step) are product. The job has `permissions: pull-requests: read` and the job `env`
   `HEAD_SHA`, which only the dropped steps read.
2. `scripts/check.sh:1427`: `all) tools && pins && workflow_pins && workflow_tokens &&
   workflow_refs && commit_msg_bot && config && closure && image`.
   `.github/workflows/dependencies.yml` runs `all` on every commit the App prepares (around 364),
   after `yq-install` (79-80) and `.githooks/commit-msg` (351).
3. `yq` has one kind of user in this repository: `workflow_tokens` (863), `workflow_refs` (1029),
   `commit_msg_bot` (1070) call `yq_pinned`. `git grep -n -w yq -- .github scripts` finds no other
   use. `test/check-yq-install.test.js` is run by the step `Yq install checks` (273).
4. `.githooks/commit-msg` is run by `sh "$GITHUB_WORKSPACE/.githooks/commit-msg"`
   (`dependencies.yml:351`); `commitlint.config.mjs` is read only by the `commitlint` step
   (243-262).
5. Package directories (every tracked `package.json`): `torrent_tv_proxy/` only; the root has none.
   `.npmrc` there: `save-exact=true` and `install-strategy=shallow`. Missing: none.
6. No test of `.githooks/commit-msg` exists. Each test file runs in its own step of `checks`.

## Steps of job `checks`

K = kept, D = dropped. "Words" are the owner's, 2026-12-20.

| Step (`main.yml`) | | Decided by | Check goes to |
|---|---|---|---|
| Commit messages follow Conventional Commits (243) | D | «тогда именование веток и комитов иди и задай в рулсетах» | rulesets: commit header, line length 100 |
| Branch name names a task (263) | D | same | rulesets: branch name |
| Dependencies are pinned exactly (266) | D | «при установке зависимости проверяй а не каждый раз в пайплайне» | agent hook H3 and `.npmrc` `save-exact=true` |
| yq is the pinned version (271) | D | no user left (fact 3); issue item 3, "a step with no remaining user is deleted" | nowhere |
| Yq install checks (273) | D | its subject `yq-install` has no user left | nowhere |
| Workflow tools are pinned exactly (275) | D | «все проверки должны быть в хуках клода и кодекса» | agent hook H4 (on edit of a workflow) |
| The dependency job gives no token to package code ... (277) | D | issue item 3 ("every `The dependency job ...` step") | nowhere |
| The dependency job starts from the tip of main (279) | D | same | nowhere |
| The dependency job refuses a commit message the hook refuses (281) | D | same; the App's own check stays in `dependencies.yml` (item 2) | nowhere (see "The App's commit message") |
| Workflow checks fail on bad input (283) | D | self-test of the three above | nowhere |
| config.yaml states the package.json version (285) | K | product | |
| Native Docker health check (287) | K | product | |
| The locked proxy tree is self-contained (289) | K | product | |
| Pull request adds a changeset (291) | K | issue item 2 | |
| Changeset checks fail on bad input (295) | D | self-test of the three changeset checks | nowhere |
| Commit changeset check (297) | D | runs `test/check-commit-changesets.test.js`; its subject is dropped (name not in the issue) | agent hook H2 |
| Pull request carries no copy of a commit on main (299) | D | «какой нахер смотрит на майн?!» | nowhere |
| Changesets of the pull request are plain text without markers (306) | D | issue item 3 | agent hook H5 (context on edit, no refusal) |
| Every commit of the pull request adds a changeset and holds more than openspec/ or changeset files (309) | D | «мы должны проверять рабочие подходы определенные на уровне проекта а не эту херь!!!»; «одна задача - один комит»; «убери ка нахуй прекомит и препуш хук. все проверки должны быть в хуках клода и кодекса» | agent hook H2 |
| Commits do not change an existing changeset (312) | D | issue item 3 | nowhere (H2 has no such case) |
| Node and npm are the pinned versions, Install the release tools (238-242), job `lint`, `build`, `required` | K | product / "Required checks" kept | |

## Functions of `check.sh` and their users

Users are found with `git grep -n -w <name> -- scripts .github test`.

| Name (`check.sh`) | Used by | Decision |
|---|---|---|
| `pins` (56) | step, `all` | delete |
| `copies` (170) | step | delete |
| `changeset_format` (233) | step | delete |
| `changeset_files` (194) | `changeset_format`, `commit_changesets` | delete |
| `changeset_problem` (200) | `changeset_format`, `changesets_selftest` | delete |
| `revisions_readable` (158) | `copies`, `changeset_format`, `commit_changesets` | delete |
| `commit_changesets` (257) | step, `.githooks/pre-push`, `test/check-commit-changesets.test.js` | delete |
| `changesets_selftest` (296) | step | delete |
| `yq_install` (609), `YQ_*` constants | steps of `main.yml` and `dependencies.yml`, `check-yq-install.test.js` | delete (fact 3) |
| `yq_pinned` (640) | `workflow_tokens`, `workflow_refs`, `commit_msg_bot` | delete |
| `workflow_pins` (652) | step, `all`, `workflow_selftest` | delete; meta's hook H4 holds its definition of a pin |
| `workflow_tokens` (863), `WORKFLOW_PUSHES`, `DEPENDENCY_TOKEN_STEPS`, `DEPENDENCY_WORKDIR` | step, `all`, `workflow_selftest` | delete |
| `workflow_refs` (1029) | step, `all`, `workflow_selftest` | delete |
| `commit_msg_bot` (1070) | step, `all`, `workflow_selftest` | delete |
| `workflow_selftest` (1148) | step | delete |
| `isolate_git` (132), `expect` (139) | only the self-tests above | delete |
| `CHANGESET_DIR`, `CHANGESET_EMPTY_ALLOWED` | only the changeset functions | delete |
| `tools`, `config` (79), `closure` (92), `image` (99), `ADDON` | `all`, steps, `test/native-healthcheck.test.js` | keep |

The usage lines in the header and in `*)`, and the dispatcher lines, lose the deleted names;
`all)` becomes `tools && config && closure && image`.

Files to delete: `.githooks/commit-msg` (moved), `.githooks/pre-push`, `commitlint.config.mjs`,
`test/check-commit-changesets.test.js`, `test/check-yq-install.test.js`. Files to edit:
`.github/workflows/main.yml`, `.github/workflows/dependencies.yml`, `scripts/check.sh`,
`AGENTS.md` (70-81), `README.md` (77: "The checks CI runs: tools, pins, config, closure, image").
Archived OpenSpec changes and the CHANGELOG (`torrent_tv_proxy/CHANGELOG.md`) are history.

## Decisions

### The App's commit message

`dependencies.yml`, step "Test every commit, oldest first", checks the message of each commit
the App prepares, because the App bypasses the rulesets (issue item 2). The line
`sh "$GITHUB_WORKSPACE/.githooks/commit-msg" "$RUNNER_TEMP/commit-msg"` becomes
`sh "$GITHUB_WORKSPACE/scripts/commit-msg.sh" "$RUNNER_TEMP/commit-msg"`; the file is
`.githooks/commit-msg` moved with `git mv`, rules unchanged. Its header comment drops the
sentence about `core.hooksPath` and the mention of the commitlint step, and says it is run by
`dependencies.yml`. The step `yq-install` before the loop is deleted: after the change `all`
reads no workflow. `commit_msg_bot`, which checked that the loop calls the hook, is deleted; the
new `test/commit-msg.test.js`, run by its own step of `checks`, is the check of the script's
rules (the one named in the issue's AC1).

### `.npmrc`

`torrent_tv_proxy/.npmrc` has `save-exact=true` (fact 5). The hook H3 relies on it; no change
here. The changesets stay in `torrent_tv_proxy/.changeset/`.

## Unknowns

None that the design rests on. Whether H4 keeps the definition of a pin of `workflow_pins` is
meta's: this repository keeps no copy.
