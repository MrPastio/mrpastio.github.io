#!/usr/bin/env node
// Сборка сайта PasWidget: карточки из catalog/ + версии из GitHub Releases → _site/.
// Локально токен берётся у gh, в GitHub Actions — из GITHUB_TOKEN. Токен никуда не выводится.

import {readFileSync, writeFileSync, readdirSync, existsSync, mkdirSync, cpSync, rmSync, statSync} from 'node:fs';
import {join, dirname, extname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
import {parseHubTag, versionFromTag, compareVersions, toRelease} from './lib.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CATALOG = join(ROOT, 'catalog');
const OUT = process.env.PASW_OUT || join(ROOT, '_site');
const OFFLINE = process.argv.includes('--offline');

function token() {
    if (process.env.GITHUB_TOKEN)
        return process.env.GITHUB_TOKEN;
    try {
        return execFileSync('gh', ['auth', 'token'], {encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore']}).trim();
    } catch {
        return '';
    }
}

const TOKEN = OFFLINE ? '' : token();

async function gh(path) {
    const res = await fetch(`https://api.github.com/${path}`, {
        headers: {
            'Accept': 'application/vnd.github+json',
            'X-GitHub-Api-Version': '2022-11-28',
            'User-Agent': 'pasw-site-build',
            ...(TOKEN ? {Authorization: `Bearer ${TOKEN}`} : {}),
        },
    });
    if (res.status === 404)
        return null;
    if (!res.ok)
        throw new Error(`GitHub ${path}: ${res.status} ${res.statusText}`);
    return res.json();
}

async function allReleases(repo) {
    if (OFFLINE)
        return [];
    const out = [];
    for (let page = 1; page < 50; page++) {
        const batch = await gh(`repos/${repo}/releases?per_page=100&page=${page}`);
        if (!batch) {
            console.warn(`  ! ${repo}: репозитория нет или он закрыт — версий не будет`);
            return out;
        }
        out.push(...batch.filter(r => !r.draft));
        if (batch.length < 100)
            break;
    }
    return out;
}

async function repoInfo(repo) {
    if (OFFLINE)
        return null;
    const r = await gh(`repos/${repo}`);
    // Закрытый репозиторий в публичный сайт не показываем: ссылка всё равно не откроется.
    if (!r || r.private)
        return null;
    return {url: r.html_url, stars: r.stargazers_count, pushed: r.pushed_at, license: r.license?.spdx_id || null};
}

function readJson(path) {
    return JSON.parse(readFileSync(path, 'utf8'));
}

const IMG = new Set(['.png', '.jpg', '.jpeg', '.webp', '.svg', '.gif', '.avif']);

function loadProjects() {
    const ids = readdirSync(CATALOG).filter(d => statSync(join(CATALOG, d)).isDirectory()).sort();
    return ids.map(id => {
        const dir = join(CATALOG, id);
        const p = readJson(join(dir, 'project.json'));
        if (!/^[a-z0-9][a-z0-9-]*$/.test(id))
            throw new Error(`Имя папки «${id}»: только латиница в нижнем регистре, цифры и дефис`);
        const about = existsSync(join(dir, 'about.md')) ? readFileSync(join(dir, 'about.md'), 'utf8') : '';
        const icon = readdirSync(dir).find(f => /^icon\./.test(f) && IMG.has(extname(f).toLowerCase())) || null;
        const screensDir = join(dir, 'screens');
        const screens = existsSync(screensDir)
            ? readdirSync(screensDir).filter(f => IMG.has(extname(f).toLowerCase())).sort()
            : [];
        return {id, dir, meta: p, about, icon, screens};
    });
}

async function main() {
    const site = readJson(join(CATALOG, '..', 'site.json'));
    const loaded = loadProjects().filter(p => !p.meta.hidden);
    const ids = loaded.map(p => p.id);

    console.log(`Карточек: ${loaded.length}. Общее хранилище: ${site.hub}${OFFLINE ? ' (без сети)' : ''}`);
    const hub = await allReleases(site.hub);
    const byProject = new Map(ids.map(id => [id, []]));
    const orphans = [];
    for (const r of hub) {
        const parsed = parseHubTag(r.tag_name, ids);
        if (parsed)
            byProject.get(parsed.id).push(toRelease(r, parsed.version));
        else
            orphans.push(r.tag_name);
    }
    if (orphans.length)
        console.warn(`  ! В хранилище есть версии без карточки: ${orphans.join(', ')}`);

    rmSync(OUT, {recursive: true, force: true});
    mkdirSync(OUT, {recursive: true});
    cpSync(join(ROOT, 'web'), OUT, {recursive: true});
    // Веб-версии программ, которые можно открыть прямо на сайте («Открыть онлайн»).
    if (existsSync(join(ROOT, 'play')))
        cpSync(join(ROOT, 'play'), join(OUT, 'play'), {recursive: true});

    const projects = [];
    for (const p of loaded) {
        const m = p.meta;
        const releases = byProject.get(p.id);
        if (m.releasesRepo) {
            for (const r of await allReleases(m.releasesRepo))
                releases.push(toRelease(r, versionFromTag(r.tag_name)));
        }
        releases.sort((a, b) => compareVersions(b.version, a.version) || (b.date || '').localeCompare(a.date || ''));
        const repo = m.source ? await repoInfo(m.source) : null;

        const assetsBase = `p/${p.id}`;
        if (p.icon || p.screens.length) {
            mkdirSync(join(OUT, assetsBase), {recursive: true});
            if (p.icon)
                cpSync(join(p.dir, p.icon), join(OUT, assetsBase, p.icon));
            if (p.screens.length)
                cpSync(join(p.dir, 'screens'), join(OUT, assetsBase, 'screens'), {recursive: true});
        }

        const latestDate = releases.map(r => r.date).filter(Boolean).sort().pop();
        projects.push({
            id: p.id,
            name: m.name,
            tagline: m.tagline || '',
            category: m.category || 'apps',
            platforms: m.platforms || [],
            status: m.status || 'active',
            color: m.color || '#7c8cff',
            tags: m.tags || [],
            icon: p.icon ? `${assetsBase}/${p.icon}` : null,
            screens: p.screens.map(s => ({src: `${assetsBase}/screens/${s}`, caption: m.captions?.[s] || ''})),
            about: p.about,
            demo: m.demo || null,
            source: repo?.url || null,
            license: repo?.license || m.license || null,
            install: m.install || '',
            updated: [latestDate, repo?.pushed, m.updated].filter(Boolean).sort().pop() || null,
            downloads: releases.reduce((s, r) => s + r.assets.filter(a => a.platform !== 'aux').reduce((t, a) => t + a.downloads, 0), 0),
            releases,
        });
        console.log(`  ${p.id}: версий ${releases.length}${repo ? ', исходники открыты' : ''}`);
    }

    const catalog = {
        site,
        generatedAt: new Date().toISOString(),
        projects,
        stats: {
            projects: projects.length,
            releases: projects.reduce((s, p) => s + p.releases.length, 0),
            downloads: projects.reduce((s, p) => s + p.downloads, 0),
        },
    };
    writeFileSync(join(OUT, 'catalog.json'), JSON.stringify(catalog));
    // GitHub Pages: не прогонять через Jekyll, иначе папки с «_» пропадут.
    writeFileSync(join(OUT, '.nojekyll'), '');
    console.log(`Готово: ${OUT} (версий ${catalog.stats.releases}, загрузок ${catalog.stats.downloads})`);
}

main().catch(e => {
    console.error(`Сборка не удалась: ${e.message}`);
    process.exit(1);
});
