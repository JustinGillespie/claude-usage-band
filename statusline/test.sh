#!/bin/bash
# Runs statusline.sh against hostile and broken input: bash statusline/test.sh
# shellcheck disable=SC2329  # the predicates below are called through check "$@"
S="$(dirname "$0")/statusline.sh"
ERR=$(mktemp)
trap 'rm -f "$ERR"' EXIT
fail=0

run() { printf '%s' "$1" | COLUMNS=120 bash "$S" 2>"$ERR"; }

check() {
  local name=$1; shift
  if "$@"; then echo "PASS $name"; else echo "FAIL $name"; fail=1; fi
}

# True when anything but a color code (ESC [ ... m) carries a control byte
has_control() { printf '%s' "$1" | perl -0777 -ne 's/\x1b\[[0-9;]*m//g; exit(/[\x00-\x1f\x7f]/ ? 0 : 1)'; }
clean()       { ! has_control "$1"; }
contains()    { [[ $1 == *"$2"* ]]; }
lacks()       { [[ $1 != *"$2"* ]]; }
quiet()       { [ ! -s "$ERR" ]; }
count_is()    { [ "$(grep -o "$2" <<<"$1" | wc -l | tr -d ' ')" -eq "$3" ]; }

out=$(run '{"model":{"display_name":"Opus"},"workspace":{"current_dir":"/tmp/x\\033]52;c;SGVsbG8=\\007evil"},"context_window":{"used_percentage":5}}')
check "an escape sequence written into a directory name stays text" clean "$out"

out=$(run '{"model":{"display_name":"Op\u001b[2Jus"},"workspace":{"current_dir":"/a/b\u0007c"}}')
check "raw ESC and BEL in the JSON are stripped" clean "$out"
check "a missing context reads as a dash" contains "$out" "ctx -"

out=$(run '')
check "empty input: nothing on stderr" quiet
check "empty input: still renders" contains "$out" "Claude"

out=$(run '{"context_window":{"used_percentage":"abc"},"rate_limits":{"five_hour":{"used_percentage":"x","resets_at":"2026-01-01T00:00:00Z"}}}')
check "malformed numbers: nothing on stderr" quiet
check "malformed numbers: no stray reset arrow" lacks "$out" "↻"

out=$(run '{"context_window":{"used_percentage":9.7},"rate_limits":{"five_hour":{"used_percentage":71,"resets_at":1793000000},"seven_day":{"used_percentage":43,"resets_at":1793000000}}}')
check "happy path: nothing on stderr" quiet
check "happy path: context meter" contains "$out" "9%"
check "happy path: 5h meter" contains "$out" "71%"
check "happy path: weekly meter" contains "$out" "43%"
check "happy path: both reset times" count_is "$out" "↻" 2

out=$(run '{"workspace":{"current_dir":"/home/me/my-project/"}}')
check "the directory shows as its last segment" contains "$out" "my-project"

exit $fail
