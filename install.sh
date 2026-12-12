#!/bin/sh
set -eu

fail() {
  printf 'blip: %s\n' "$*" >&2
  exit 1
}

download() {
  curl -qfsSL --proto '=https' --proto-redir '=https' --connect-timeout 15 \
    --max-time 600 --retry 2 -o "$2" "$1" || fail "could not download $1"
}

main() {
  skill=no
  current=
  case "$#" in
    0) ;;
    1) case "$1" in
      --skill) skill=yes ;;
      --help|-h) echo 'Usage: sh install.sh [--skill]'; return ;;
      *) fail "unknown option: $1" ;;
    esac ;;
    2) [ "$1" = --update ] || fail 'expected --update'; current=$2 ;;
    *) fail 'Usage: sh install.sh [--skill]' ;;
  esac

  case "${HOME:-}" in /*) ;; *) fail 'HOME must be an absolute path' ;; esac
  case "$(uname -s):$(uname -m)" in
    Linux:x86_64|Linux:amd64) asset=blip-linux-x64 ;;
    *) fail 'prebuilt Blip requires Linux x64 (glibc)' ;;
  esac
  for tool in curl sha256sum mktemp sort tail grep getconf; do
    command -v "$tool" >/dev/null || fail "required tool not found: $tool"
  done
  getconf GNU_LIBC_VERSION >/dev/null 2>&1 || fail 'prebuilt Blip requires glibc'
  bindir="$HOME/.local/bin"
  mkdir -p "$bindir"
  tmp=$(mktemp -d "$bindir/.blip-install.XXXXXXXX")
  trap 'rm -rf "$tmp"' EXIT
  trap 'exit 1' HUP INT TERM
  CDPATH= cd "$tmp"
  releases=https://github.com/idanfath/blip/releases
  download "$releases/latest/download/VERSION" VERSION
  version=$(cat VERSION)
  printf '%s\n' "$version" | grep -Eq '^[0-9]+\.[0-9]+\.[0-9]+$' || fail 'invalid release version'
  case "$version" in *[!0-9.]*) fail 'invalid release version' ;; esac
  if [ -n "$current" ]; then
    newest=$(printf '%s\n' "$current" "$version" | sort -V | tail -n 1)
    if [ "$current" = "$newest" ]; then
      echo "blip $current is up to date"
      return
    fi
  fi

  base="$releases/download/v$version"
  download "$base/$asset.sha256" checksum
  expected=$(cat checksum)
  case "$expected" in *[!a-f0-9]*) fail 'invalid SHA-256 checksum' ;; esac
  [ "${#expected}" = 64 ] || fail 'invalid SHA-256 checksum'
  download "$base/$asset" "$asset"
  actual=$(sha256sum "$asset")
  [ "${actual%% *}" = "$expected" ] || fail 'SHA-256 verification failed'
  chmod 755 "$asset"
  [ "$("./$asset" --version)" = "blip $version" ] || fail 'release version mismatch'
  "./$asset" --install-user
  echo "Installed blip $version in $bindir"
  case ":${PATH:-}:" in
    *":$bindir:"*) ;;
    *) echo 'Add to your shell profile: export PATH="$HOME/.local/bin:$PATH"' ;;
  esac
  if [ "$skill" = yes ]; then
    mkdir -p "$HOME/.agents"
    "$bindir/blip" skill install --target agents
  fi
  if [ -z "$current" ]; then
    for tool in ffmpeg ffprobe yt-dlp pdfcpu; do
      command -v "$tool" >/dev/null || echo "Optional tool missing: $tool"
    done
    echo 'Run blip doctor for full diagnostics.'
  fi
}

main "$@"
