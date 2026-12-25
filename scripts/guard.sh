#!/usr/bin/env bash
# Stops keys and personal traces before they enter the history.
#   guard.sh staged              what is about to be committed
#   guard.sh commits <range...>  every commit that `git log <range...>` lists
#   guard.sh tag <object>        an annotated tag: its tagger and message
#   guard.sh text                text on standard input, such as a branch name
set -euo pipefail

cd "$(git rev-parse --show-toplevel)"

if ! command -v gitleaks >/dev/null; then
  echo "guard: chưa có gitleaks. Cài bằng: brew install gitleaks" >&2
  exit 1
fi

configs=(.gitleaks.toml .gitleaks-private.toml)
options=(--redact --no-banner --log-level warn --verbose --ignore-gitleaks-allow)
private_files='(^|/)(\.env(\.[^/]+)?|\.dev\.vars(\.[^/]+)?|(\.data|\.wrangler|exports|screenshots?)/.+|[^/]+\.(sqlite3?(-[a-z]+)?|db|ics|csv|tsv|xlsx?|numbers|json|xml|zip|gz|tgz|fit|tcx|gpx|pem|key|p12))$'
allowed_files='(^|/)\.(env|dev\.vars)\.example$|^(packages/[^/]+/)?(package(-lock)?|tsconfig(\.[a-z]+)?|\.ox(fmt|lint)rc)\.json$'

scan_text() {
  local text config
  text=$(cat)
  for config in "${configs[@]}"; do
    gitleaks stdin --config "$config" "${options[@]}" <<<"$text"
  done
}

scan_git() {
  local config
  for config in "${configs[@]}"; do
    gitleaks git --config "$config" "${options[@]}" "$@" .
  done
}

refuse_real_addresses() {
  local real
  real=$(grep -Ev '(@users\.noreply\.github\.com|^noreply@github\.com)$' || true)
  if [[ -n "$real" ]]; then
    echo "guard: commit phải dùng địa chỉ noreply của GitHub. Xem README." >&2
    return 1
  fi
}

# gitleaks never sees the path of a binary or a renamed file, so paths are read from git.
refuse_private_files() {
  local paths private
  paths=$(tr '\0' '\n')
  private=$(grep -Ei "$private_files" <<<"$paths" | grep -Eiv "$allowed_files" || true)
  if [[ -n "$private" ]]; then
    echo "guard: loại file này không được commit (private-file):" >&2
    echo "$private" >&2
    return 1
  fi
  scan_text <<<"$paths"
}

case "${1:-}" in
staged)
  git var GIT_AUTHOR_IDENT | sed -E 's/.*<(.*)>.*/\1/' | refuse_real_addresses
  git var GIT_COMMITTER_IDENT | sed -E 's/.*<(.*)>.*/\1/' | refuse_real_addresses
  git diff --cached --name-only -z --no-renames --diff-filter=d | refuse_private_files
  scan_git --staged
  ;;
commits)
  shift
  # gitleaks exits 0 when git rejects the range, so git has to accept it first.
  git rev-list "$@" -- >/dev/null
  git log --format='%ae%n%ce' "$@" -- | refuse_real_addresses
  git log --format='%an%n%cn%n%B' "$@" -- | scan_text
  # Without -m, git shows nothing for a merge, which hides what was typed while resolving it.
  git log -m --name-only -z --no-renames --diff-filter=d --format= "$@" -- | refuse_private_files
  scan_git --log-opts="-m $*"
  ;;
tag)
  git cat-file tag "$2" | sed -nE 's/^tagger .*<(.*)>.*/\1/p' | refuse_real_addresses
  git cat-file tag "$2" | scan_text
  ;;
text)
  scan_text
  ;;
*)
  echo "usage: guard.sh staged | commits <range...> | tag <object> | text" >&2
  exit 2
  ;;
esac
