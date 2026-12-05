#!/usr/bin/env bash
# Usage: scripts/build.sh [version]  -> dist/storage-cookie-editor-v<version>.zip
set -euo pipefail
cd "$(dirname "$0")/.."
VERSION="${1:-$(node -p "require('./manifest.json').version")}"
rm -rf dist build && mkdir -p dist build
cp -r manifest.json src icons README.md build/
rm -f build/icons/*.py
node -e "
const fs = require('fs');
const m = JSON.parse(fs.readFileSync('build/manifest.json', 'utf8'));
m.version = process.argv[1];
fs.writeFileSync('build/manifest.json', JSON.stringify(m, null, 2) + '\n');
" "$VERSION"
(cd build && zip -qr "../dist/storage-cookie-editor-v${VERSION}.zip" .)
echo "dist/storage-cookie-editor-v${VERSION}.zip"
