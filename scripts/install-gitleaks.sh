#!/usr/bin/env bash
# Puts a checksum-verified gitleaks in the given folder. Used by CI on Linux.
set -euo pipefail

folder="${1:?usage: install-gitleaks.sh <folder>}"
version=8.30.1
checksum=551f6fc83ea457d62a0d98237cbad105af8d557003051f41f3e7ca7b3f2470eb
archive="gitleaks_${version}_linux_x64.tar.gz"

mkdir -p "$folder"
cd "$folder"
curl -fsSLO "https://github.com/gitleaks/gitleaks/releases/download/v${version}/${archive}"
echo "${checksum}  ${archive}" | sha256sum --check
tar -xzf "$archive" gitleaks
