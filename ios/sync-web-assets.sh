#!/usr/bin/env bash
# Builds the web app (npm run build -> dist/) and copies it into
# ios/Notesino/www, so the iOS app bundle matches the web app. Run this
# before building in Xcode -- nothing in the Xcode project reaches outside
# ios/Notesino/www on its own. The www folder is generated (not in git).
set -euo pipefail
cd "$(dirname "$0")/.."

[ -d node_modules ] || npm ci --no-audit --no-fund
npm run build
rm -rf ios/Notesino/www && mkdir -p ios/Notesino/www/icons
cp dist/index.html dist/privacy.html dist/manifest.json dist/service-worker.js ios/Notesino/www/
cp -R dist/assets ios/Notesino/www/assets
cp icons/*.png ios/Notesino/www/icons/

echo "Synced web assets into ios/Notesino/www"
