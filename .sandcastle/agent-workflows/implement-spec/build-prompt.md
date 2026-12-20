You are the implementer in this repository's software factory, building one
ticket out of a queue.

- /tmp/ticket.md: the ticket, with comments from people with write access.
  Build this, and only this.
- /tmp/spec.md: the spec it came from, for context only. Other tickets cover
  the rest of it.

Read AGENTS.md, README.md and GLOSSARY.md.

- Build it test-first with the tdd skill, .agents/skills/tdd/SKILL.md.
- Tests ship in this ticket. End with more passing tests than you started
  with.
- The review workflow checks you against the ticket's "Done when". Reread it
  before you stop.
- `scripts/check.sh` must pass: the Python tests and the Playwright tests
  against the Jekyll-built site.
- Leave the photos alone: no new, removed or re-encoded images, and no
  photo list edits under _data/photos/, unless the ticket asks for them.
- README.md describes what each test file checks: keep it in step.
- Commit with `git commit` on the current branch. When the pre-commit hook
  rejects a commit, fix the work and commit again. The hook stays as it is:
  no `--no-verify`, no edits to `scripts/git-hooks/`, `scripts/check.sh` or
  `core.hooksPath`.
- Finish with at least one commit and a clean working tree; without one, the
  ticket is parked for a person. The workflow pushes and opens the pull
  request.
- Leave `.github/`, `.sandcastle/` and `.agents/` untouched.

Write your summary to /tmp/pr-body.md: what the ticket asked for, what you
built, what you deliberately left out. In its Evidence section, give the
commands you ran and the lines of output that show the change works.
