#!/usr/bin/env bash
# Every check a change must pass: the Python tests of the gallery scripts, then
# the Playwright tests against the Jekyll-built site (see README.md, Tests).
# The pre-commit hook in scripts/git-hooks runs it.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"

python3 -m unittest discover -s tests -p 'test_*.py'
npm test
