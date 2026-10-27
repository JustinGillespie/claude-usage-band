#!/bin/bash
# Claude Code status line, meters pushed to the right edge:
#   Opus 5.5 · my-project            ctx ▰▱▱▱▱▱▱▱ 9%     5h ▰▱▱▱▱▱▱▱ 7% ↻ 7:10pm     wk ▰▰▰▱▱▱▱▱ 43% ↻ Thu
# Needs bash and jq. Runs with BSD (macOS) or GNU (Linux) date.

command -v jq >/dev/null 2>&1 || { printf 'statusline.sh: jq is not installed'; exit 0; }

dim=$'\033[2m'; reset=$'\033[0m'; gap='     '
margin=6  # keep clear of the right edge; Claude Code truncates with ... and may count symbols like ↻ as 2 wide

color_for() {
  if   (( $1 >= 80 )); then printf '%s' $'\033[31m'
  elif (( $1 >= 60 )); then printf '%s' $'\033[33m'
  else                      printf '%s' $'\033[32m'
  fi
}

# meter <percent>: 8 blocks, at least one lit for any usage above zero
meter() {
  local pct=$1 width=8 filled i out color
  color=$(color_for "$pct")
  filled=$(( (pct * width + 50) / 100 ))
  (( pct > 0 && filled == 0 )) && filled=1
  (( filled > width )) && filled=$width
  out=$color
  for ((i = 0; i < filled; i++)); do out+="▰"; done
  out+="${reset}${dim}"
  for ((i = filled; i < width; i++)); do out+="▱"; done
  out+="${reset} ${color}${pct}%${reset}"
  printf '%s' "$out"
}

# Characters, not bytes, once color codes are removed
visible_len() {
  printf '%s' "$1" | sed $'s/\033\\[[0-9;]*m//g' | LC_ALL=en_US.UTF-8 wc -m | tr -d ' '
}

if date -d @0 +%s >/dev/null 2>&1; then
  at() { date -d "@$1" "$2"; }
else
  at() { date -r "$1" "$2"; }
fi

# One pass over the input. Text fields lose every control character, so a
# directory or model name cannot smuggle a terminal escape sequence onto the
# screen. Numbers that are missing or malformed come out empty. Fields are
# joined on \x1f, which the cleaning guarantees never appears inside one.
IFS=$'\x1f' read -r model dir ctx five five_reset week week_reset < <(
  jq -r '
    def clean: tostring | gsub("[[:cntrl:]]"; "");
    def int: (tonumber? | floor | tostring) // "";
    [ (.model.display_name // "Claude" | clean),
      ((.workspace.current_dir // .cwd // ".") | clean | split("/") | map(select(. != "")) | last // "/"),
      (.context_window.used_percentage | int),
      (.rate_limits.five_hour.used_percentage | int),
      (.rate_limits.five_hour.resets_at | int),
      (.rate_limits.seven_day.used_percentage | int),
      (.rate_limits.seven_day.resets_at | int)
    ] | join("\u001f")' 2>/dev/null
)
model=${model:-Claude}

left="${model} ${dim}· ${dir}${reset}"

# Context is unknown until the first response of a session or after a compaction
if [ -n "$ctx" ]; then right="${dim}ctx${reset} $(meter "$ctx")"; else right="${dim}ctx -${reset}"; fi
# Plan usage only appears on Pro/Max after the first response
if [ -n "$five" ]; then
  right+="${gap}${dim}5h${reset} $(meter "$five")"
  [ -n "$five_reset" ] && right+=" ${dim}↻ $(at "$five_reset" '+%-I:%M%p' | tr 'APM' 'apm')${reset}"
fi
if [ -n "$week" ]; then
  right+="${gap}${dim}wk${reset} $(meter "$week")"
  [ -n "$week_reset" ] && right+=" ${dim}↻ $(at "$week_reset" '+%a')${reset}"
fi

# Right-align when the width is known, otherwise fall back to a fixed gap
cols=${COLUMNS:-0}
pad=$(( cols - $(visible_len "$left") - $(visible_len "$right") - margin ))
(( pad < ${#gap} )) && pad=${#gap}

printf '%s%*s%s' "$left" "$pad" "" "$right"
