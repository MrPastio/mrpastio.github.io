#!/usr/bin/env bash
# Ставит команду pasw и пункт Nautilus «Опубликовать в PasWidget». Убрать: ./install.sh --remove
set -euo pipefail
ROOT="$(cd "$(dirname "$(readlink -f "$0")")" && pwd)"
BIN="$HOME/.local/bin/pasw"
NAUT="$HOME/.local/share/nautilus/scripts/Опубликовать в PasWidget"

if [[ "${1:-}" == "--remove" ]]; then
    rm -f "$BIN" "$NAUT"
    echo "Убрал pasw и пункт Nautilus."
    exit 0
fi
chmod +x "$ROOT/tools/pasw" "$ROOT/tools/nautilus-publish.sh"
mkdir -p "$(dirname "$BIN")" "$(dirname "$NAUT")"
ln -sfn "$ROOT/tools/pasw" "$BIN"
ln -sfn "$ROOT/tools/nautilus-publish.sh" "$NAUT"
echo "Готово: команда pasw и пункт Nautilus «Сценарии → Опубликовать в PasWidget»."
