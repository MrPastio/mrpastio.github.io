#!/usr/bin/env bash
# Сценарий Nautilus «Опубликовать в PasWidget»: выделенные файлы → новая версия на сайте.
# Работает на хосте (окна — zenity). Если gh на хосте нет, pasw запускается в контейнере distrobox,
# куда его поставили (имя контейнера install.sh записывает в ~/.config/pasw/box; можно задать PASW_BOX).
set -uo pipefail

TITLE="Опубликовать в PasWidget"
LOG="$HOME/.local/state/pasw-publish.log"
mkdir -p "$(dirname "$LOG")"

in_box() {
    if command -v gh >/dev/null; then
        "$HOME/.local/bin/pasw" "$@"
    else
        local box="${PASW_BOX:-$(cat "$HOME/.config/pasw/box" 2>/dev/null)}"
        [[ -n "$box" ]] || { echo "gh не найден, а контейнер для pasw не задан (PASW_BOX)" >&2; return 1; }
        distrobox-enter -n "$box" -- "$HOME/.local/bin/pasw" "$@"
    fi
}

fail() { zenity --error --title="$TITLE" --width=420 --text="$1" 2>/dev/null; exit 1; }

mapfile -t FILES < <(printf '%s' "${NAUTILUS_SCRIPT_SELECTED_FILE_PATHS:-}" | sed '/^$/d')
((${#FILES[@]})) || fail "Выдели в Nautilus файлы новой версии и запусти сценарий снова."
for f in "${FILES[@]}"; do
    [[ -f "$f" ]] || fail "«$(basename "$f")» — это не файл. Папку сначала сожми в архив (правая кнопка → «Сжать…»)."
done

# 1. Какая программа
rows=()
while IFS=$'\t' read -r id name; do rows+=("$id" "$name"); done < <(in_box cards 2>>"$LOG")
((${#rows[@]})) || fail "Не получилось прочитать каталог. Подробности — в $LOG"
rows+=("+new" "＋ Новая программа…")

id="$(zenity --list --title="$TITLE" --width=440 --height=460 \
    --text="Файлов: ${#FILES[@]}. Для какой программы эта версия?" \
    --column=id --column="Программа" --hide-column=1 --print-column=1 "${rows[@]}" 2>/dev/null)" || exit 0
[[ -n "$id" ]] || exit 0

if [[ "$id" == "+new" ]]; then
    name="$(zenity --entry --title="$TITLE" --text="Как называется программа?" 2>/dev/null)" || exit 0
    [[ -n "$name" ]] || exit 0
    id="$(zenity --entry --title="$TITLE" --text="Короткое имя для адреса — латиницей, через дефис (например, my-tool):" 2>/dev/null)" || exit 0
    out="$(in_box new "$id" "$name" 2>&1)" || fail "$out"
    zenity --info --title="$TITLE" --width=420 --text="Карточка «$name» создана. Описание и значок можно добавить в папке catalog/$id." 2>/dev/null
fi

# 2. Номер версии
suggest="$(in_box next "$id" 2>>"$LOG" || echo 1.0.0)"
ver="$(zenity --entry --title="$TITLE" --text="Номер версии:" --entry-text="$suggest" 2>/dev/null)" || exit 0
[[ -n "$ver" ]] || exit 0

# 3. Что нового
notes="$(zenity --text-info --editable --title="$TITLE — что нового в $ver" --width=560 --height=380 \
    --ok-label="Дальше" --cancel-label="Отмена" 2>/dev/null)" || exit 0

# 4. Бета или обычная
beta=()
zenity --question --title="$TITLE" --text="Это обычная версия или бета?" \
    --ok-label="Обычная" --cancel-label="Бета" 2>/dev/null || beta=(--beta)

# 5. Публикация
args=(publish "$id" "$ver" "${FILES[@]}" "${beta[@]}")
[[ -n "${notes//[[:space:]]/}" ]] && args+=(-n "$notes")
out_file="$(mktemp)"
trap 'rm -f "$out_file"' EXIT
rc=0
# Окно «загружаю» крутится, пока идёт публикация, и закрывается само.
{ in_box "${args[@]}" >"$out_file" 2>&1 || echo "$?" >"$out_file.rc"; } \
    | zenity --progress --pulsate --auto-close --no-cancel --title="$TITLE" \
        --text="Загружаю ${#FILES[@]} файл(ов) на GitHub…" 2>/dev/null
[[ -f "$out_file.rc" ]] && { rc="$(cat "$out_file.rc")"; rm -f "$out_file.rc"; }
{ echo "--- $(date -Is) $id $ver rc=$rc"; cat "$out_file"; } >>"$LOG"
out="$(cat "$out_file")"
if [[ "$rc" == 0 ]]; then
    url="$(grep -o 'https://[^ ]*' <<<"$out" | tail -1)"
    zenity --info --title="$TITLE" --width=440 \
        --text="Версия $ver опубликована.\nНа сайте появится через пару минут:\n$url" 2>/dev/null
else
    fail "Не получилось опубликовать:\n\n$(tail -n 6 <<<"$out")\n\nПолный лог — $LOG"
fi
