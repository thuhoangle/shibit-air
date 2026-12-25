#!/usr/bin/env bash
# Stops keys and personal traces before they enter the history.
#   guard.sh staged              what is about to be committed
#   guard.sh commits <range...>  every commit that `git log <range...>` lists
#   guard.sh text                text on standard input, such as a branch name
set -euo pipefail

cd "$(git rev-parse --show-toplevel)"

if ! command -v gitleaks >/dev/null; then
  echo "guard: chưa có gitleaks. Cài bằng: brew install gitleaks" >&2
  exit 1
fi

scan=(--config .gitleaks.toml --redact --no-banner --log-level warn --verbose)

refuse_real_addresses() {
  local real
  real=$(grep -Ev '(@users\.noreply\.github\.com|^noreply@github\.com)$' || true)
  if [[ -n "$real" ]]; then
    echo "guard: commit phải dùng địa chỉ noreply của GitHub. Xem README." >&2
    return 1
  fi
}

case "${1:-}" in
staged)
  git var GIT_AUTHOR_IDENT | sed -E 's/.*<(.*)>.*/\1/' | refuse_real_addresses
  git var GIT_COMMITTER_IDENT | sed -E 's/.*<(.*)>.*/\1/' | refuse_real_addresses
  gitleaks git --staged "${scan[@]}" .
  ;;
commits)
  shift
  # gitleaks exits 0 when git rejects the range, so git has to accept it first.
  git rev-list "$@" -- >/dev/null
  git log --format='%ae%n%ce' "$@" -- | refuse_real_addresses
  git log --format='%an%n%cn%n%B' "$@" -- | gitleaks stdin "${scan[@]}"
  gitleaks git --log-opts="$*" "${scan[@]}" .
  ;;
text)
  gitleaks stdin "${scan[@]}"
  ;;
*)
  echo "usage: guard.sh staged | guard.sh commits <range...> | guard.sh text" >&2
  exit 2
  ;;
esac
