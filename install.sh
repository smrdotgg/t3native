#!/bin/sh
# Installs t3native on macOS and Linux, which is t3tui for the terminal, and T3 Desk among your apps:
#   curl -fsSL https://t3native.smr.gg/install.sh | sh
# Installing it again updates both, and "t3tui uninstall" removes both.
#
# T3TUI_VERSION         a version to install, such as 0.9.0 (default: the newest)
# T3TUI_INSTALL         the folder for t3tui (default: ~/.local/bin)
# T3TUI_NO_MODIFY_PATH  set to 1 to leave your shell's startup file alone
# T3TUI_NO_APP          set to 1 to leave out T3 Desk
# T3TUI_AUTO            set to 1 by a t3tui that updates by itself: only over an older one
set -eu

fancy=0
off= esc= yes= good= dim=
bar=
loads=
work=
lock=
fresh=
# Where the new T3 Desk is put together, and where the one before waits meanwhile.
stage=
spare=

fail() {
  still
  echo "t3tui: $1" >&2
  exit 1
}

leave() {
  still
  # shellcheck disable=SC2086
  [ -z "$loads" ] || kill $loads 2>/dev/null || true
  clear_stage
  [ -z "$work" ] || rm -rf "$work"
  [ -z "$fresh" ] || rm -f "$fresh"
  [ -z "$lock" ] || rmdir "$lock" 2>/dev/null || true
}

has() {
  command -v "$1" >/dev/null 2>&1
}

# Downloads $1 to $2, and leaves the headers in $2.head and what went wrong in $2.log.
fetch() {
  if has curl; then
    curl -fsSL --retry 3 -D "$2.head" -o "$2" "$1" 2>"$2.log"
  elif has wget; then
    if wget --help 2>&1 | grep -q -e '-S'; then
      wget -S -O "$2" "$1" 2>"$2.head" || { tail -n 1 "$2.head" >"$2.log"; return 1; }
    else
      wget -qO "$2" "$1" 2>"$2.log"
    fi
  else
    echo "curl or wget is needed." >"$2.log"
    return 1
  fi
}

# Whether this is a terminal that a bar can be drawn in, and with what.
look() {
  if [ ! -t 1 ] || [ "${TERM:-dumb}" = dumb ]; then
    return 0
  fi
  size="$(stty size 2>/dev/null </dev/tty || true)"
  columns="${size#* }"
  case "$columns" in '' | 0 | *[!0-9]*) columns=80 ;; esac
  if [ "$columns" -lt 50 ]; then
    return 0
  fi
  fancy=1
  cells=$((columns - 44))
  if [ "$cells" -gt 32 ]; then cells=32; fi
  esc="$(printf '\033')"
  case "${LC_ALL:-${LC_CTYPE:-${LANG:-}}}" in
    *[Uu][Tt][Ff]*) full=━ half=╸ rest=━ yes=✓ spin='⠋ ⠙ ⠹ ⠸ ⠼ ⠴ ⠦ ⠧ ⠇ ⠏' ;;
    *) full='#' half='-' rest='-' yes='*' spin='| / - \' ;;
  esac
  off= bold= dim= good= shades='0 0 0 0'
  if [ -n "${NO_COLOR:-}" ]; then
    # Nothing else tells them apart then.
    if [ "$rest" = ━ ]; then rest=─; fi
  else
    off="$esc[0m" bold="$esc[1m" dim="$esc[2m" good="$esc[32m"
    # From blue to the pink of the icon.
    case "$TERM${COLORTERM:-}" in
      *256* | *truecolor* | *24bit* | *ghostty* | *kitty*) shades='38;5;75 38;5;111 38;5;141 38;5;176' ;;
      *) shades='34 34 35 35' ;;
    esac
  fi
}

megabytes() {
  tenths=$(($1 * 10 / 1048576))
  echo "$((tenths / 10)).$((tenths % 10))"
}

# The size of a file so far.
size_of() {
  if [ -f "$1" ]; then echo $(($(wc -c <"$1"))); else echo 0; fi
}

# The size that a download will have, or 0 while that is not known.
size_said() {
  # Of the last answer: the ones before it only say where the file is.
  if [ -s "$1.head" ]; then
    tr -d '\r' <"$1.head" | awk '/HTTP\// { size = 0 } tolower($1) == "content-length:" { size = $2 } END { print size + 0 }'
  else
    echo 0
  fi
}

# Draws how much is there of $1, and of $2 where there is one, until it is stopped. A process of its
# own: the downloads neither wait for it nor know of it.
draw() {
  one="$1"
  two="$2"
  tick=0
  total=0
  pause=0.08
  sleep 0.01 2>/dev/null || pause=1
  while :; do
    have="$(size_of "$one")"
    if [ -n "$two" ]; then have=$((have + $(size_of "$two"))); fi
    if [ "$total" = 0 ]; then
      total="$(size_said "$one")"
      if [ -n "$two" ]; then
        more="$(size_said "$two")"
        if [ "$total" = 0 ] || [ "$more" = 0 ]; then total=0; else total=$((total + more)); fi
      fi
    fi
    if [ "$total" -gt 0 ]; then
      if [ "$have" -gt "$total" ]; then have=$total; fi
      from=0
      to=$((have * cells * 2 / total))
      said="$(printf '%3d%%  %s / %s MB' $((have * 100 / total)) "$(megabytes "$have")" "$(megabytes "$total")")"
    else
      # Its size is not known, so a piece goes along instead.
      from=$(((tick % (cells + 8) - 8) * 2))
      to=$((from + 16))
      said=
      if [ "$have" -gt 0 ]; then said="$(megabytes "$have") MB"; fi
    fi
    # Of each cell, in halves.
    line=
    at=0
    # shellcheck disable=SC2086
    set -- $shades
    while [ "$at" -lt $((cells * 2)) ]; do
      case $((at * 2 / cells)) in 0) shade="$1" ;; 1) shade="$2" ;; 2) shade="$3" ;; *) shade="$4" ;; esac
      if [ "$at" -lt "$from" ] || [ "$at" -ge "$to" ]; then
        line="$line$dim$rest$off"
      elif [ $((at + 1)) -lt "$to" ]; then
        line="$line${off:+$esc[${shade}m}$full$off"
      else
        line="$line${off:+$esc[${shade}m}$half$off"
      fi
      at=$((at + 2))
    done
    # shellcheck disable=SC2086
    set -- $spin
    shift $((tick % $#))
    printf '\r  %s Downloading  %s  %s%s' "${off:+$esc[35m}$1$off" "$line" "$said" "$esc[K"
    tick=$((tick + 1))
    sleep "$pause"
  done
}

# Ends the bar, and leaves its line empty.
still() {
  if [ -n "$bar" ]; then
    kill "$bar" 2>/dev/null || true
    wait "$bar" 2>/dev/null || true
    bar=
    printf '\r%s' "$esc[K$esc[?25h"
  fi
}

# Says what was left out, and why.
skip() {
  if [ "$fancy" = 1 ]; then
    printf '  %s!%s %-11s %s\n' "${off:+$esc[33m}" "$off" "$1" "$dim$2$off"
  else
    echo "$1: $2"
  fi
}

# Says what is done: $1 and $2 in a terminal, and else $3.
step() {
  if [ "$fancy" = 1 ]; then
    printf '  %s%s%s %-11s %s\n' "$good" "$yes" "$off" "$1" "$dim$2$off"
  elif [ -n "$3" ]; then
    echo "$3"
  fi
}

# A path as a person writes it.
short() {
  case "$1" in
    "$HOME"/*) echo "~${1#"$HOME"}" ;;
    *) echo "$1" ;;
  esac
}

sum() {
  if has sha256sum; then
    sha256sum "$1" | cut -d ' ' -f 1
  elif has shasum; then
    shasum -a 256 "$1" | cut -d ' ' -f 1
  else
    fail "sha256sum or shasum is needed to check the download."
  fi
}

# Has the folder to itself from here on, among all that install to it at the same time. Everything is
# downloaded by then, so this never waits for a network. A lock that a crash left behind counts for a
# minute or two. Even two at once would do no harm: each file is moved into place whole.
take_turn() {
  tries=0
  until mkdir "$dir/.t3tui.lock" 2>/dev/null; do
    if [ -n "$(find "$dir/.t3tui.lock" -prune -mmin +1 2>/dev/null)" ]; then
      # By another name first: only one of those that wait can do that.
      if mv "$dir/.t3tui.lock" "$dir/.t3tui.lock.$$" 2>/dev/null; then rm -rf "$dir/.t3tui.lock.$$"; fi
      continue
    fi
    tries=$((tries + 1))
    [ "$tries" -lt 180 ] || fail "$dir is in use by another installation."
    sleep 1
  done
  lock="$dir/.t3tui.lock"
}

# Whether version $1 came before $2. Something that does not say its version did too.
older() {
  echo "$1 $2" | awk 'NF < 2 { exit 0 } { split($1, a, "."); split($2, b, "."); for (i = 1; i <= 3; i++) if (a[i] + 0 != b[i] + 0) exit !(a[i] + 0 < b[i] + 0); exit 1 }'
}

add_to_path() {
  case ":$PATH:" in
    *":$dir:"*) return ;;
  esac
  if [ "${T3TUI_NO_MODIFY_PATH:-}" = 1 ]; then
    skip "Not on PATH" "$(short "$dir")"
    return
  fi
  line="export PATH=\"$dir:\$PATH\""
  case "$(basename "${SHELL:-sh}")" in
    zsh) profile="${ZDOTDIR:-$HOME}/.zshrc" ;;
    bash) if [ "$os" = macos ]; then profile="$HOME/.bash_profile"; else profile="$HOME/.bashrc"; fi ;;
    fish)
      profile="${XDG_CONFIG_HOME:-$HOME/.config}/fish/conf.d/t3tui.fish"
      line="set -gx PATH \"$dir\" \$PATH"
      ;;
    *) profile="$HOME/.profile" ;;
  esac
  if ! grep -qsF "$line" "$profile"; then
    mkdir -p "$(dirname "$profile")"
    printf '\n# t3tui\n%s\n' "$line" >>"$profile"
  fi
  step "On PATH" "in new terminals, by $(short "$profile")" "Added $dir to your PATH in $profile. New terminals will find t3tui."
}

# Whether what is at $place is a T3 Desk, and not something else by that name.
ours() {
  if [ "$os" = macos ]; then [ -x "$place/Contents/MacOS/t3desk" ]; else [ -x "$place/t3desk" ] && [ -f "$place/t3-desk.desktop" ]; fi
}

# Whether T3 Desk is for this computer. On a server there is no screen to open it on.
wants_desk() {
  [ "${T3TUI_NO_APP:-}" != 1 ] || return 1
  [ "$os" = macos ] || [ -n "${DISPLAY:-}${WAYLAND_DISPLAY:-}" ] || ours && return
  skip "No T3 Desk" "there is no screen here"
  return 1
}

# Removes what the new T3 Desk was put together in. Where it did not get to its place, the one before
# comes back first.
clear_stage() {
  if [ -n "$spare" ] && [ -e "$spare" ] && [ ! -e "$place" ] && ! mv "$spare" "$place"; then
    echo "t3tui: the T3 Desk that you had is in $spare" >&2
    stage=
  fi
  spare=
  [ -z "$stage" ] || rm -rf "$stage"
  stage=
}

# Puts T3 Desk in its place: all of it or, where it returns 1, nothing. $why is then the reason.
put_desk() {
  why="$place is something else"
  if [ -e "$place" ] || [ -L "$place" ]; then ours || return 1; fi
  into="$(dirname "$place")"
  for each in "$into" "$entries" "$icons"; do
    why="$each is not yours to write to"
    mkdir -p "$each" 2>/dev/null && [ -w "$each" ] || return 1
  done
  # Beside its place, so that it only has to be moved there, and it can run where a folder for temporary
  # files does not let anything run.
  stage="$(mktemp -d "$into/.t3desk-new-XXXXXX")" || return 1
  why="it could not be unpacked to $into"
  tar -xzf "$work/$desk" -C "$stage" || return 1
  new="$stage/${place##*/}"
  if [ "$os" = macos ]; then program="$new/Contents/MacOS/t3desk"; else program="$new/t3desk"; fi
  if ! "$program" --version >"$work/desk.version" 2>"$work/desk.why"; then
    # What is missing, in the words of the system itself.
    why="it does not run here. $(head -n 1 "$work/desk.why")"
    return 1
  fi
  why="it could not be moved to $into"
  # A T3 Desk that is open keeps the one it was started from.
  spare="$stage/before"
  if [ -e "$place" ]; then mv "$place" "$spare" || return 1; fi
  mv "$new" "$place" || return 1
  [ "$os" = macos ] || show_desk
}

# The Exec line of a desktop entry for the program at $1: in quotes, with what means something there
# escaped twice, once for the quotes and once for the line.
exec_line() {
  # GNOME looks for the program by its name as it is written here, and does not find one with a %.
  case "$1" in *%*) through="env " ;; *) through= ;; esac
  printf 'Exec=%s"%s"\n' "$through" "$(printf %s "$1" | sed -e 's/[\\"`$]/\\&/g' -e 's/\\/\\\\/g' -e 's/%/%%/g')"
}

# Puts T3 Desk among the apps of a Linux desktop, and beside t3tui as "t3desk".
show_desk() {
  if [ -L "$dir/t3desk" ] || [ ! -e "$dir/t3desk" ]; then ln -sf "$place/t3desk" "$dir/t3desk"; fi
  while IFS= read -r line; do
    case "$line" in
      Exec=*) exec_line "$place/t3desk" ;;
      *) printf '%s\n' "$line" ;;
    esac
  done <"$place/t3-desk.desktop" >"$entries/t3-desk.desktop"
  for each in "$place"/icons/*.png; do
    size="${each##*-}"
    size="${size%.png}"
    mkdir -p "$icons/${size}x$size/apps"
    cp "$each" "$icons/${size}x$size/apps/t3-desk.png"
  done
  mkdir -p "$icons/scalable/apps"
  cp "$place/icons/t3desk.svg" "$icons/scalable/apps/t3-desk.svg"
  # Tells the desktop that its icons are others now. A cache that was not there would hide what comes
  # to this folder later.
  if [ -e "$icons/icon-theme.cache" ] && has gtk-update-icon-cache; then gtk-update-icon-cache -q -t -f "$icons" 2>/dev/null || true; fi
  touch "$icons" 2>/dev/null || true
}

main() {
  case "$(uname -s)" in
    Darwin) os=macos ;;
    Linux) os=linux ;;
    *) fail "there is no build for $(uname -s). On Windows, use install.ps1." ;;
  esac
  case "$(uname -m)" in
    arm64 | aarch64) arch=arm64 ;;
    x86_64 | amd64) arch=x64 ;;
    *) fail "there is no build for $(uname -m)." ;;
  esac
  if [ "$os" = macos ]; then
    # A shell under Rosetta says x86_64 on an Apple silicon Mac.
    if [ "$(sysctl -n sysctl.proc_translated 2>/dev/null || true)" = 1 ]; then
      arch=arm64
    fi
    release="$(sw_vers -productVersion)"
    if [ "${release%%.*}" -lt 14 ]; then
      fail "macOS 14 or newer is needed. This Mac has $release."
    fi
  fi

  repo=https://github.com/smrdotgg/t3tui/releases
  if [ -n "${T3TUI_VERSION:-}" ]; then
    base="$repo/download/v${T3TUI_VERSION#v}"
  else
    base="$repo/latest/download"
  fi
  # For trying out a release before it is published.
  base="${T3TUI_BASE_URL:-$base}"

  name="t3tui-$os-$arch.tar.gz"
  desk="t3desk-$os-$arch.tar.gz"
  dir="${T3TUI_INSTALL:-$HOME/.local/bin}"
  case "$dir" in /*) ;; *) dir="$PWD/$dir" ;; esac
  data="${XDG_DATA_HOME:-$HOME/.local/share}"
  if [ "$os" = macos ]; then
    place="$HOME/Applications/T3 Desk.app"
    # A Mac finds both in the app itself.
    entries="$HOME/Applications"
    icons="$HOME/Applications"
  else
    place="$data/t3desk"
    entries="$data/applications"
    icons="$data/icons/hicolor"
  fi
  if [ "${T3TUI_AUTO:-}" = 1 ]; then
    # Before it downloads anything. One that was uninstalled in the meantime stays so.
    [ -f "$dir/t3tui" ] && [ -w "$dir" ] || fail "there is no t3tui in $dir that can be updated."
  fi
  work="$(mktemp -d)"
  trap leave EXIT
  trap 'exit 1' HUP INT TERM

  look
  file="$work/$name"
  if [ "$fancy" = 1 ]; then
    verb=Installing
    if [ -x "$dir/t3tui" ]; then verb=Updating; fi
    printf '\n  %s%s%s\n\n' "$bold" "$verb t3native" "$off"
  else
    echo "Downloading t3native for $os $arch"
  fi
  app=
  if wants_desk; then app="$work/$desk"; fi
  # All at once.
  fetch "$base/SHA256SUMS" "$work/SHA256SUMS" &
  sums=$!
  loads=$sums
  if [ -n "$app" ]; then
    fetch "$base/$desk" "$app" &
    other=$!
    loads="$sums $other"
  fi
  if [ "$fancy" = 1 ]; then
    printf %s "$esc[?25l"
    draw "$file" "$app" 2>/dev/null &
    bar=$!
  fi
  fetch "$base/$name" "$file" || fail "could not download $base/$name
$(cat "$file.log")"
  wait "$sums" || fail "could not download $base/SHA256SUMS
$(cat "$work/SHA256SUMS.log")"
  if [ -n "$app" ] && ! wait "$other"; then
    # Versions before 0.9.0 do not have it.
    if grep -qF "  $desk" "$work/SHA256SUMS"; then
      fail "could not download $base/$desk
$(cat "$app.log")"
    fi
    app=
  fi
  loads=
  still
  step Downloaded "$(megabytes $(($(size_of "$file") + $(size_of "$app")))) MB for $os $arch" ""
  for each in "$name" ${app:+"$desk"}; do
    want="$(awk -v name="$each" '$2 == name { print $1 }' "$work/SHA256SUMS")"
    [ -n "$want" ] || fail "$each is missing from SHA256SUMS."
    [ "$(sum "$work/$each")" = "$want" ] || fail "$each does not match its checksum. Nothing was installed."
  done
  step Checked "it matches its checksum" ""

  tar -xzf "$file" -C "$work"
  mkdir -p "$dir"
  [ -w "$dir" ] || fail "$dir is not yours to write to."
  take_turn
  before=
  if [ "$fancy" = 1 ] && [ -x "$dir/t3tui" ]; then before="$("$dir/t3tui" --version 2>/dev/null || true)"; fi
  # Moved into place, so a t3tui that is running keeps its own file.
  fresh="$dir/.t3tui.$$.new"
  cp "$work/t3tui" "$fresh"
  chmod 755 "$fresh"
  if [ "${T3TUI_AUTO:-}" = 1 ]; then
    version="$("$fresh" --version)" || fail "the new version does not run here."
    # Another one may have done all this while this one downloaded.
    older "$("$dir/t3tui" --version 2>/dev/null || true)" "$version" || exit 0
  fi
  # T3 Desk first: the version of t3tui says that all of it is done.
  why=
  if [ -n "$app" ] && ! put_desk; then app=; else why=; fi
  clear_stage
  mv -f "$fresh" "$dir/t3tui"
  fresh=
  version="$("$dir/t3tui" --version)" || fail "installed to $dir/t3tui, but it does not run here."
  # Versions 0.5.0 to 0.9.1 were among the apps themselves, as T3TUI, which opened a terminal.
  "$dir/t3tui" app remove >/dev/null 2>&1 </dev/null || true
  if [ -n "$before" ] && [ "$before" != "$version" ]; then
    step Updated "$before to $version" ""
  else
    step Installed "$version" ""
  fi
  step t3tui "in $(short "$dir")" "Installed t3tui $version to $dir/t3tui"
  if [ -n "$app" ]; then
    step "T3 Desk" "among your apps" "Installed T3 Desk $(cat "$work/desk.version") to $place"
  elif [ -n "$why" ]; then
    skip "No T3 Desk" "$why"
  fi
  [ "${T3TUI_AUTO:-}" != 1 ] || exit 0
  add_to_path
  if [ "$fancy" = 1 ]; then
    if [ -n "$before" ]; then
      printf '\n  %s\n\n' "What is open goes on as it was until you start it again."
    elif [ -n "$app" ]; then
      printf '\n  %s\n\n' "Open ${bold}T3 Desk$off from your apps, or run ${bold}t3tui$off in a terminal."
    else
      printf '\n  %s\n\n' "Run ${bold}t3tui$off to start."
    fi
  fi
}

main
