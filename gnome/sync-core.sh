#!/usr/bin/env bash
set -euo pipefail

script_dir=$(cd "$(dirname "$0")" && pwd)
repo_dir=$(cd "$script_dir/.." && pwd)
target="$script_dir/drawpad@eslam733.github.io/core"

mkdir -p "$target"
cp "$repo_dir/shared/core/"*.mjs "$target/"
