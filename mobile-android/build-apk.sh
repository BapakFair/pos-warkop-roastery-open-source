#!/bin/bash
set -e

cd "$(dirname "$0")"

# Muat variabel dari .env lokal jika tersedia
if [ -f ".env" ]; then
  set -a
  source .env
  set +a
fi

if [ -z "${SUPABASE_URL}" ] || [ -z "${SUPABASE_ANON_KEY}" ]; then
  echo "ERROR: SUPABASE_URL dan SUPABASE_ANON_KEY belum diset."
  echo "Salin .env.example menjadi .env lalu isi kredensial Supabase proyek Anda."
  exit 1
fi

APP_VERSION=$(grep '^version:' pubspec.yaml | awk '{print $2}' | cut -d'+' -f1)
FLUTTER_BIN="${FLUTTER_BIN:-flutter}"

echo "Building POS Warkop & Roastery Android APK v${APP_VERSION}..."
"$FLUTTER_BIN" build apk --release \
  --android-skip-build-dependency-validation \
  --dart-define=SUPABASE_URL="${SUPABASE_URL}" \
  --dart-define=SUPABASE_ANON_KEY="${SUPABASE_ANON_KEY}"

OUTPUT_DIR="build/app/outputs/flutter-apk"
VERSIONED_APK="${OUTPUT_DIR}/POS-Warkop-Roastery-v${APP_VERSION}.apk"
cp "${OUTPUT_DIR}/app-release.apk" "${VERSIONED_APK}"

echo "Selesai! File APK siap install: ${VERSIONED_APK}"
ls -lh "${VERSIONED_APK}"
