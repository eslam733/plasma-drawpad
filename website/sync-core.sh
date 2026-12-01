#!/bin/bash
set -e

DIR="$( cd "$( dirname "${BASH_SOURCE[0]}" )" &> /dev/null && pwd )"
REPO_ROOT="$( dirname "$DIR" )"

echo "Syncing core files from $REPO_ROOT/shared/core to $DIR/core..."
cp "$REPO_ROOT/shared/core/"*.mjs "$DIR/core/"
echo "Done."
