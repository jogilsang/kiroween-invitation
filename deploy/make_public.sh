#!/usr/bin/env bash
# Build a clean copy of this project for the PUBLIC Kiroween repo.
# It only COPIES to a staging folder and scans it. It never pushes, never
# creates a remote, never touches the private monorepo. Publishing is a
# separate, human-approved step.
#
# Usage: bash deploy/make_public.sh [output_dir]
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT="${1:-$HOME/kiroween_public_staging/kiroween-invitation}"

# PUBLIC_SCAN_ONLY=1 skips the copy and the tests and only runs the checks on an
# existing folder (used by .kiro/hooks/selftest.sh to prove the checks can FAIL).
SCAN_ONLY="${PUBLIC_SCAN_ONLY:-0}"

if [ "$SCAN_ONLY" != 1 ]; then
  rm -rf "$OUT"
  mkdir -p "$OUT"

  # Copy everything except local state, deps, build output, and git metadata.
  # NOTE: .kiro/ MUST be included (Kiroween requires it at the repo root).
  #
  # Internal working documents stay in the private repo. Nothing in tests/,
  # docs/audit_submission.sh, README.md or the hooks reads these paths (checked
  # with git grep on 2026-11-13); only prose in a few dated notes mentions them.
  #   docs/drafts/          unfilled author-note drafts (normally moved out of the repo)
  #   docs/review_r3..r5/   internal review reports and screenshots
  #   docs/DEADLINE_CHECKLIST.md  personal schedule with unfilled URL placeholders
  #   docs/PRE_SUBMIT.md    internal pre-submit checklist
  rsync -a \
    --exclude '.omc/' \
    --exclude 'node_modules/' \
    --exclude 'dist/' \
    --exclude '.git/' \
    --exclude '.DS_Store' \
    --exclude '.env' --exclude '.env.*' \
    --exclude '/docs/drafts/' \
    --exclude '/docs/review_r3/' \
    --exclude '/docs/review_r4/' \
    --exclude '/docs/review_r5/' \
    --exclude '/docs/DEADLINE_CHECKLIST.md' \
    --exclude '/docs/PRE_SUBMIT.md' \
    "$ROOT/" "$OUT/"
fi

fail=0
chk() { if eval "$2"; then echo "PASS  $1"; else echo "FAIL  $1"; fail=1; fi; }
# List files under $OUT containing any fixed string. Markers are glued from two
# quoted halves below so this script and selftest.sh never contain them whole.
hits() { local a=() m; for m in "$@"; do a+=(-e "$m"); done; grep -rIlF "${a[@]}" "$OUT" 2>/dev/null || true; }
scan() { # level(FAIL|WARN) label marker...
  local level="$1" label="$2"; shift 2
  local h; h="$(hits "$@")"
  if [ -z "$h" ]; then echo "PASS  $label"
  else echo "$level  $label"; echo "$h" | sed 's/^/        /'
    if [ "$level" = FAIL ]; then fail=1; fi
  fi
}

chk ".kiro/ present at root"            "[ -d '$OUT/.kiro' ]"
chk "LICENSE present (MIT)"             "grep -q 'MIT License' '$OUT/LICENSE'"
chk ".kiro not ignored by .gitignore"   "! grep -qE '(^|/)\\.kiro(/|\$)' '$OUT/.gitignore'"
chk "no .omc directory"                 "[ ! -e '$OUT/.omc' ]"
chk "no node_modules"                   "[ ! -e '$OUT/node_modules' ]"

# Secret / account-id scan over the staged copy (patterns kept in the hook script).
SCAN_HITS=$(grep -rEIl 'AKIA[0-9A-Z]{16}|-----BEGIN [A-Z ]*PRIVATE KEY-----|ghp_[0-9A-Za-z]{30,}|xox[baprs]-[0-9A-Za-z-]+' "$OUT" 2>/dev/null \
  | grep -vE '/\.kiro/hooks/(secret_scan|selftest)\.sh$|/docs/(KIRO_EVIDENCE|RED_TEAM)\.md$' || true)
chk "no secret-like strings"            "[ -z '$SCAN_HITS' ]"

# 12-digit AWS account ids next to an aws/account word (same rule as the hook).
ACCT_HITS=$(grep -rEiIl '(account|acct|aws)[^0-9]{0,20}[0-9]{12}' "$OUT" 2>/dev/null \
  | grep -vE '/\.kiro/hooks/(secret_scan|selftest)\.sh$|/docs/(KIRO_EVIDENCE|RED_TEAM)\.md$' || true)
chk "no AWS account ids"                "[ -z '$ACCT_HITS' ]"

# Internal working documents must not be in the public copy.
chk "no docs/drafts"                    "[ ! -e '$OUT/docs/drafts' ]"
chk "no docs/review_r* folders"         "[ -z \"\$(find '$OUT/docs' -maxdepth 1 -name 'review_r*' 2>/dev/null)\" ]"
chk "no DEADLINE_CHECKLIST.md"          "[ ! -e '$OUT/docs/DEADLINE_CHECKLIST.md' ]"
chk "no PRE_SUBMIT.md"                  "[ ! -e '$OUT/docs/PRE_SUBMIT.md' ]"

# Unfilled author notes and reviewer-only sections.
scan FAIL "no unfilled author-note placeholders" "[YOUR"" NOTE"
scan FAIL "no Korean reviewer memo sections"     "사용자 검""토 메모" "제출 전 이 ""절"
scan FAIL "no 'delete before submit' markers"    "제출 전 ""삭제"
# These two URLs are filled in at submission time, so they may still be open here.
scan WARN "submission URL placeholders still open (fill before Devpost)" "[BLOG""_URL]" "[SOCIAL""_URL]"

# Tests must pass on the staged copy, not just in the monorepo.
if [ "$SCAN_ONLY" = 1 ]; then
  echo "SKIP  tests (PUBLIC_SCAN_ONLY=1)"
elif (cd "$OUT" && npm install --silent >/dev/null 2>&1 && node --test >/tmp/public_tests.log 2>&1); then
  echo "PASS  tests pass on the staged copy ($(grep -E '^ℹ tests' /tmp/public_tests.log | awk '{print $3}') tests)"
else
  echo "FAIL  tests failed on the staged copy"; fail=1
fi
rm -rf "$OUT/node_modules"

echo ""
echo "Staged at: $OUT"
if [ "$fail" -ne 0 ]; then echo "RESULT: NOT READY (fix the FAIL lines above)"; exit 1; fi
echo "RESULT: READY. Nothing was pushed. Next (human-approved): create the public repo and push this folder."
