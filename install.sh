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
# Внутри distrobox пункт Nautilus с хоста будет звать pasw через этот контейнер
if [[ -n "${CONTAINER_ID:-}" ]]; then
    mkdir -p "$HOME/.config/pasw" && printf '%s\n' "$CONTAINER_ID" > "$HOME/.config/pasw/box"
fi
echo "Готово: команда pasw и пункт Nautilus «Сценарии → Опубликовать в PasWidget»."
