// Общая логика сборки: разбор файлов релизов и версий. Без зависимостей.

// Служебные файлы релиза (подписи, манифесты, суммы) — показываем отдельно, не как «скачать».
const AUX = /(\.(sig|asc|minisig|sha256|sha512|json|txt)$)|(^(sha256sums|checksums|sha512sums)(\.|$))/i;

export function platformOf(name) {
    const n = name.toLowerCase();
    if (AUX.test(n))
        return 'aux';
    if (/\.(exe|msi|msix|appx|msixbundle)$/.test(n) || /(^|[-_.])(win|win32|win64|windows)([-_.]|$)/.test(n))
        return 'windows';
    if (/\.(dmg|pkg)$/.test(n) || /(^|[-_.])(mac|macos|osx|darwin)([-_.]|$)/.test(n))
        return 'macos';
    if (/\.apk$/.test(n) || /(^|[-_.])android([-_.]|$)/.test(n))
        return 'android';
    if (/\.(appimage|deb|rpm|flatpak|flatpakref|snap)$/.test(n) || /(^|[-_.])linux([-_.]|$)/.test(n) ||
        /shell-extension/.test(n) || /@[a-z0-9.-]+\.(zip|tar\.gz)$/.test(n))
        return 'linux';
    return 'any';
}

// Что это за файл — подпись для человека.
export function kindOf(name) {
    const n = name.toLowerCase();
    if (AUX.test(n))
        return 'Служебный';
    if (/\.(exe|msi|msix|appx|msixbundle|dmg|pkg)$/.test(n))
        return 'Установщик';
    if (/\.(appimage|apk)$/.test(n))
        return 'Приложение';
    if (/\.(deb|rpm|flatpak|flatpakref|snap)$/.test(n))
        return 'Пакет';
    if (/\.(zip|7z|rar|tar|tar\.gz|tgz|tar\.xz|tar\.zst)$/.test(n))
        return 'Архив';
    if (/\.(iso|img|raw)$/.test(n))
        return 'Образ';
    return 'Файл';
}

// Тег релиза в общем хранилище: <id>-v<версия>. Возвращает {id, version} или null.
export function parseHubTag(tag, ids) {
    // Самый длинный подходящий id: «rain» не должен забрать тег «rain-glass-v1».
    const sorted = [...ids].sort((a, b) => b.length - a.length);
    for (const id of sorted) {
        const prefix = `${id}-v`;
        if (tag.startsWith(prefix) && tag.length > prefix.length)
            return {id, version: tag.slice(prefix.length)};
    }
    return null;
}

export function versionFromTag(tag) {
    return tag.replace(/^v(?=\d)/i, '');
}

// Сравнение версий вида 1.2.10 / 0.3.0.101 / 2.0-beta.1. Новые — больше.
export function compareVersions(a, b) {
    const pa = String(a).split(/[.+-]/), pb = String(b).split(/[.+-]/);
    for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
        const x = pa[i], y = pb[i];
        if (x === undefined)
            return /^\d+$/.test(y) ? -1 : 1; // 1.0 < 1.0.1, но 1.0 > 1.0-beta
        if (y === undefined)
            return /^\d+$/.test(x) ? 1 : -1;
        const nx = /^\d+$/.test(x), ny = /^\d+$/.test(y);
        if (nx && ny) {
            const d = Number(x) - Number(y);
            if (d)
                return Math.sign(d);
        } else if (nx !== ny) {
            return nx ? 1 : -1;
        } else if (x !== y) {
            return x < y ? -1 : 1;
        }
    }
    return 0;
}

// Следующая версия для подсказки: 1.2.3 → 1.2.4, 0.3.0.101 → 0.3.0.102, пусто → 1.0.0.
export function nextVersion(last) {
    if (!last)
        return '1.0.0';
    const m = String(last).match(/^(.*?)(\d+)([^\d]*)$/);
    if (!m)
        return `${last}.1`;
    return `${m[1]}${Number(m[2]) + 1}`;
}

export function shaFromDigest(digest) {
    const m = /^sha256:([0-9a-f]{64})$/i.exec(digest || '');
    return m ? m[1].toLowerCase() : null;
}

export function toRelease(r, version) {
    return {
        tag: r.tag_name,
        version,
        name: r.name || '',
        date: r.published_at || r.created_at,
        notes: r.body || '',
        prerelease: !!r.prerelease,
        url: r.html_url,
        assets: (r.assets || []).map(a => ({
            name: a.name,
            size: a.size,
            downloads: a.download_count || 0,
            url: a.browser_download_url,
            sha256: shaFromDigest(a.digest),
            platform: platformOf(a.name),
            kind: kindOf(a.name),
        })),
    };
}
