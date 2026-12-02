// PasWidget — витрина. Данные: catalog.json (собирает scripts/build.mjs из catalog/ и GitHub Releases).
'use strict';

const app = document.getElementById('app');
const state = {data: null, q: '', cat: 'all', sort: 'fresh', os: detectOS()};

const PLAT = {
    windows: 'Windows', linux: 'Linux', macos: 'macOS', android: 'Android', web: 'Браузер', any: 'Любая система', aux: 'Служебный',
};
const STATUS = {active: 'Работает', beta: 'Бета', dev: 'В разработке', archive: 'Архив'};

// ---------- утилиты ----------
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const icon = (id, cls = '') => `<svg class="${cls}"><use href="#${id}"/></svg>`;
const plural = (n, one, few, many) => {
    const m10 = n % 10, m100 = n % 100;
    return m10 === 1 && m100 !== 11 ? one : m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14) ? few : many;
};
const num = n => new Intl.NumberFormat('ru').format(n);

function bytes(n) {
    if (!n && n !== 0)
        return '';
    const u = ['Б', 'КБ', 'МБ', 'ГБ'];
    let i = 0;
    while (n >= 1024 && i < u.length - 1) {
        n /= 1024;
        i++;
    }
    return `${new Intl.NumberFormat('ru', {maximumFractionDigits: n < 10 && i ? 1 : 0}).format(n)} ${u[i]}`;
}

function date(iso) {
    return iso ? new Intl.DateTimeFormat('ru', {day: 'numeric', month: 'long', year: 'numeric'}).format(new Date(iso)) : '';
}

function ago(iso) {
    if (!iso)
        return '';
    const rtf = new Intl.RelativeTimeFormat('ru', {numeric: 'auto'});
    const s = (new Date(iso) - Date.now()) / 1000;
    const steps = [[60, 'second'], [3600, 'minute'], [86400, 'hour'], [86400 * 7, 'day'], [86400 * 30, 'week'], [86400 * 365, 'month'], [Infinity, 'year']];
    const div = {second: 1, minute: 60, hour: 3600, day: 86400, week: 86400 * 7, month: 86400 * 30, year: 86400 * 365};
    for (const [lim, unit] of steps) {
        if (Math.abs(s) < lim)
            return rtf.format(Math.round(s / div[unit]), unit);
    }
    return '';
}

function md(text) {
    if (!text?.trim())
        return '';
    if (window.marked && window.DOMPurify) {
        const html = DOMPurify.sanitize(marked.parse(text, {gfm: true, breaks: false}));
        // Внешние ссылки — в новой вкладке.
        return html.replace(/<a href="(https?:)/g, '<a target="_blank" rel="noopener" href="$1');
    }
    return `<p>${esc(text).replace(/\n{2,}/g, '</p><p>').replace(/\n/g, '<br>')}</p>`;
}

function detectOS() {
    const p = (navigator.userAgentData?.platform || navigator.platform || navigator.userAgent || '').toLowerCase();
    const ua = navigator.userAgent.toLowerCase();
    if (/android/.test(ua))
        return 'android';
    if (/win/.test(p))
        return 'windows';
    if (/mac|iphone|ipad/.test(p))
        return 'macos';
    if (/linux|x11|cros/.test(p))
        return 'linux';
    return 'any';
}

function toast(msg) {
    const t = document.getElementById('toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(() => t.classList.remove('show'), 1800);
}

async function copy(text, what = 'Скопировано') {
    try {
        await navigator.clipboard.writeText(text);
        toast(what);
    } catch {
        toast('Не получилось скопировать');
    }
}

function pico(p, size) {
    const style = `--c:${esc(p.color)}${size ? `;--s:${size}px` : ''}`;
    if (p.icon)
        return `<span class="pico img" style="${style}"><img src="${esc(p.icon)}" alt="" loading="lazy"></span>`;
    const letters = p.name.replace(/[^\p{L}\p{N} ]/gu, '').split(/\s+/).filter(Boolean);
    const mono = (letters.length > 1 ? letters[0][0] + letters[1][0] : (letters[0] || '?').slice(0, 2)).toUpperCase();
    return `<span class="pico" style="${style}" aria-hidden="true">${esc(mono)}</span>`;
}

const plats = list => `<span class="plats" title="${list.map(x => PLAT[x] || x).join(', ')}">${list.map(x => icon(`p-${x}`)).join('')}</span>`;
const statusBadge = s => `<span class="badge s-${esc(s)}">${STATUS[s] || esc(s)}</span>`;

// Последняя стабильная версия (если есть только бета — она).
const latest = p => p.releases.find(r => !r.prerelease) || p.releases[0] || null;
const realAssets = r => (r?.assets || []).filter(a => a.platform !== 'aux');

// Лучший файл для этой системы: совпадение по ОС → «любая» → первый.
function bestAsset(r, os) {
    const files = realAssets(r);
    return files.find(a => a.platform === os) || files.find(a => a.platform === 'any') || null;
}

const project = id => state.data.projects.find(p => p.id === id);

// ---------- маршруты ----------
function route() {
    if (!state.data)
        return;
    const h = decodeURIComponent(location.hash.slice(1)) || '/';
    let m;
    document.querySelectorAll('[data-nav]').forEach(a => a.classList.toggle('on',
        (a.dataset.nav === 'updates' && h === '/updates') || (a.dataset.nav === 'home' && (h === '/' || h === ''))));
    if ((m = h.match(/^\/p\/([a-z0-9-]+)(?:\/(about|versions|verify))?(?:\/(.+))?$/)))
        renderProject(m[1], m[2] || 'about', m[3]);
    else if (h === '/updates')
        renderUpdates();
    else
        renderHome();
}

function setView(html, title) {
    app.innerHTML = `<div class="view">${html}</div>`;
    document.title = title ? `${title} — PasWidget` : 'PasWidget';
}

// ---------- главная ----------
function filtered() {
    const q = state.q.trim().toLowerCase();
    let list = state.data.projects.filter(p => state.cat === 'all' || p.category === state.cat);
    if (q) {
        list = list.filter(p => [p.name, p.tagline, p.about, ...(p.tags || []), ...(p.platforms || []).map(x => PLAT[x])]
            .join(' ').toLowerCase().includes(q));
    }
    const rank = p => (p.status === 'archive' ? 1 : 0);
    if (state.sort === 'name')
        list.sort((a, b) => a.name.localeCompare(b.name, 'ru'));
    else
        list.sort((a, b) => rank(a) - rank(b) || (b.updated || '').localeCompare(a.updated || ''));
    return list;
}

function card(p) {
    const r = latest(p);
    return `<a class="card" href="#/p/${p.id}" style="--c:${esc(p.color)}">
      <div class="card-head">${pico(p)}
        <div style="min-width:0"><h3>${esc(p.name)}</h3><div class="tag">${esc(categoryName(p.category))}</div></div>
        <span style="margin-left:auto">${statusBadge(p.status)}</span>
      </div>
      <p class="desc">${esc(p.tagline)}</p>
      <div class="card-foot">
        ${plats(p.platforms)}
        ${r ? `<span class="badge ver" style="--c:${esc(p.color)}">v${esc(r.version)}</span>` : p.demo ? '<span class="badge none">онлайн</span>' : '<span class="badge none">скоро</span>'}
        <span class="when">${p.updated ? esc(ago(p.updated)) : ''}</span>
      </div>
    </a>`;
}

const categoryName = id => state.data.site.categories.find(c => c.id === id)?.name || id;

function renderGrid() {
    const list = filtered();
    const grid = document.getElementById('grid');
    if (!grid)
        return;
    grid.innerHTML = list.length
        ? `<div class="grid">${list.map(card).join('')}</div>`
        : `<div class="empty"><b>Ничего не нашлось</b>Попробуй другое слово или раздел «Все».</div>`;
    document.querySelectorAll('.chip[data-cat]').forEach(c => c.classList.toggle('on', c.dataset.cat === state.cat));
}

function allReleases() {
    return state.data.projects.flatMap(p => p.releases.map(r => ({p, r}))).sort((a, b) => (b.r.date || '').localeCompare(a.r.date || ''));
}

function feedItem({p, r}) {
    const firstLine = (r.notes || '').replace(/[#*_`>\[\]]/g, '').split('\n').map(s => s.trim()).find(Boolean) || r.name || '';
    return `<a class="feed-item" href="#/p/${p.id}/versions/${encodeURIComponent(r.version)}" style="--c:${esc(p.color)}">
      ${pico(p)}
      <div style="min-width:0"><div class="t"><b>${esc(p.name)}</b><span class="badge ver" style="--c:${esc(p.color)}">v${esc(r.version)}</span>${r.prerelease ? '<span class="badge pre">бета</span>' : ''}</div>
      ${firstLine ? `<div class="n">${esc(firstLine)}</div>` : ''}</div>
      <span class="d">${esc(ago(r.date))}</span>
    </a>`;
}

function renderHome() {
    const {site, stats, projects} = state.data;
    const counts = Object.fromEntries(site.categories.map(c => [c.id, projects.filter(p => p.category === c.id).length]));
    const recent = allReleases().slice(0, 6);
    setView(`
      <section class="hero">
        <div>
          <span class="eyebrow"><span class="dot"></span>${esc(site.owner)}</span>
          <h1><span>${esc(site.title)}</span></h1>
          <p>${esc(site.tagline)}</p>
        </div>
        <div class="stats">
          <div class="stat"><b>${num(stats.projects)}</b><span>${plural(stats.projects, 'проект', 'проекта', 'проектов')}</span></div>
          <div class="stat"><b>${num(stats.releases)}</b><span>${plural(stats.releases, 'версия', 'версии', 'версий')}</span></div>
          <div class="stat"><b>${num(stats.downloads)}</b><span>${plural(stats.downloads, 'загрузка', 'загрузки', 'загрузок')}</span></div>
        </div>
      </section>
      <div class="toolbar">
        <label class="search">${icon('i-search')}<input id="q" type="search" placeholder="Найти программу…" value="${esc(state.q)}" autocomplete="off" aria-label="Поиск"><kbd>/</kbd></label>
        <div class="chips">
          <button class="chip" data-cat="all">Все <small>${projects.length}</small></button>
          ${site.categories.filter(c => counts[c.id]).map(c => `<button class="chip" data-cat="${esc(c.id)}">${esc(c.name)} <small>${counts[c.id]}</small></button>`).join('')}
        </div>
      </div>
      <div id="grid"></div>
      ${recent.length ? `<section class="section">
        <div class="section-h"><h2>Свежие версии</h2><a class="link" href="#/updates">Все обновления →</a></div>
        <div class="feed">${recent.map(feedItem).join('')}</div>
      </section>` : ''}
    `);
    renderGrid();
    const q = document.getElementById('q');
    q.addEventListener('input', () => {
        state.q = q.value;
        renderGrid();
    });
    app.querySelectorAll('.chip[data-cat]').forEach(c => c.addEventListener('click', () => {
        state.cat = c.dataset.cat;
        renderGrid();
    }));
}

function renderUpdates() {
    const all = allReleases();
    setView(`
      <a class="crumbs" href="#/">${icon('i-back')}Весь софт</a>
      <section class="hero" style="padding-top:28px"><div><h1 style="font-size:clamp(36px,5vw,52px)">Обновления</h1>
      <p>Все версии всех программ, новые сверху.</p></div></section>
      ${all.length ? `<div class="feed">${all.map(feedItem).join('')}</div>` : '<div class="empty"><b>Пока пусто</b>Здесь появятся новые версии.</div>'}
    `, 'Обновления');
}

// ---------- страница проекта ----------
function downloadButton(p, a, big = true) {
    return `<a class="btn primary ${big ? 'big' : 'sm'}" href="${esc(a.url)}" style="--c:${esc(p.color)}" download>
      ${icon('i-download')}<span>Скачать${a.platform !== 'any' ? ` для ${PLAT[a.platform]}` : ''}</span><span class="sub">${bytes(a.size)}</span></a>`;
}

function getbar(p) {
    const r = latest(p);
    const actions = [];
    if (p.demo)
        actions.push(`<a class="btn ${r ? 'ghost' : 'primary big'}" style="--c:${esc(p.color)}" href="${esc(p.demo)}" target="_blank" rel="noopener">${icon('i-play')}Открыть онлайн</a>`);
    if (p.source)
        actions.push(`<a class="btn ghost" href="${esc(p.source)}" target="_blank" rel="noopener">${icon('i-code')}Исходники</a>`);

    if (!r) {
        return `<div class="getbar" style="--c:${esc(p.color)}">
          ${actions.join('')}
          <div class="info">${p.demo ? 'Работает в браузере, скачивать не нужно.' : '<b>Версий пока нет.</b> Как только выйдет первая, она появится здесь.'}</div>
        </div>`;
    }
    const files = realAssets(r);
    const best = bestAsset(r, state.os);
    const others = files.filter(a => a !== best);
    const main = best
        ? downloadButton(p, best)
        : files.length === 1 ? downloadButton(p, files[0])
            : `<a class="btn primary big" style="--c:${esc(p.color)}" href="#/p/${p.id}/versions">${icon('i-download')}Выбрать файл</a>`;
    const shown = best || files.length === 1 ? (best || files[0]) : null;
    const rest = others.filter(a => a !== shown);
    return `<div class="getbar" style="--c:${esc(p.color)}">
      ${files.length ? main : ''}
      <div class="info"><b>v${esc(r.version)}</b>${r.prerelease ? ' · бета' : ''} · ${esc(date(r.date))}<br>
        ${shown?.sha256 ? `<button class="hash" data-copy="${shown.sha256}" title="Скопировать SHA-256">${icon('i-shield')}SHA-256 ${shown.sha256.slice(0, 12)}… ${icon('i-copy')}</button>` : `${num(p.downloads)} ${plural(p.downloads, 'загрузка', 'загрузки', 'загрузок')}`}
      </div>
      <span class="spacer"></span>
      ${actions.join('')}
      ${rest.length ? `<div class="other-os" style="flex-basis:100%">Другие файлы: ${rest.slice(0, 4).map(a => `<a href="${esc(a.url)}" download>${icon(`p-${a.platform}`)}${esc(a.name)}</a>`).join('')}${rest.length > 4 ? `<a href="#/p/${p.id}/versions">ещё ${rest.length - 4}</a>` : ''}</div>` : ''}
    </div>`;
}

function fileRow(p, a) {
    return `<div class="file ${a.platform === 'aux' ? 'aux' : ''}">
      <span class="fi" title="${esc(PLAT[a.platform])}">${icon(`p-${a.platform}`)}</span>
      <div style="min-width:0"><div class="fn" title="${esc(a.name)}">${esc(a.name)}</div>
        <div class="fm"><span>${esc(a.kind)}</span><span>${bytes(a.size)}</span>${a.platform !== 'aux' ? `<span>${num(a.downloads)} ${plural(a.downloads, 'загрузка', 'загрузки', 'загрузок')}</span>` : ''}
        ${a.sha256 ? `<button class="hash" data-copy="${a.sha256}" title="Скопировать SHA-256 целиком">${a.sha256.slice(0, 16)}… ${icon('i-copy')}</button>` : ''}</div>
      </div>
      <div class="acts">
        ${a.sha256 && a.platform !== 'aux' ? `<a class="icon-btn" href="https://www.virustotal.com/gui/file/${a.sha256}" target="_blank" rel="noopener" title="Отчёт VirusTotal по этому файлу">${icon('i-shield')}</a>` : ''}
        <a class="btn ${a.platform === 'aux' ? 'ghost' : 'primary'} sm" style="--c:${esc(p.color)}" href="${esc(a.url)}" download>${icon('i-download')}Скачать</a>
      </div>
    </div>`;
}

function releaseBlock(p, r, open, isLatest) {
    const real = r.assets.filter(a => a.platform !== 'aux'), aux = r.assets.filter(a => a.platform === 'aux');
    return `<details class="rel" id="v-${esc(r.version)}" ${open ? 'open' : ''}>
      <summary>
        <svg class="chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="m6 9 6 6 6-6"/></svg>
        <span class="v">v${esc(r.version)}</span>
        ${isLatest ? '<span class="badge latest">последняя</span>' : ''}${r.prerelease ? '<span class="badge pre">бета</span>' : ''}
        ${r.name && !r.name.includes(r.version) ? `<span class="nm">${esc(r.name)}</span>` : ''}
        <span class="d">${esc(date(r.date))}</span>
      </summary>
      <div class="rel-body">
        ${r.notes ? `<div class="md">${md(r.notes)}</div>` : ''}
        <div class="files">${real.map(a => fileRow(p, a)).join('') || '<span class="muted">Файлов нет.</span>'}</div>
        ${aux.length ? `<div class="aux-h">Служебные файлы</div><div class="files">${aux.map(a => fileRow(p, a)).join('')}</div>` : ''}
        <div style="margin-top:12px"><a class="link" href="${esc(r.url)}" target="_blank" rel="noopener" style="font-size:13.5px">Открыть на GitHub ↗</a></div>
      </div>
    </details>`;
}

function verifyBox(p) {
    const r = latest(p);
    const a = r && (bestAsset(r, state.os) || realAssets(r)[0]);
    const cmds = a?.sha256 ? `
      <div class="cmd"><label>Linux — в папке с файлом</label><pre>echo "${a.sha256}  ${esc(a.name)}" | sha256sum -c</pre><button class="icon-btn" data-copy-cmd title="Скопировать">${icon('i-copy')}</button></div>
      <div class="cmd"><label>Windows — PowerShell в папке с файлом</label><pre>(Get-FileHash ".\\${esc(a.name)}").Hash -eq "${a.sha256.toUpperCase()}"</pre><button class="icon-btn" data-copy-cmd title="Скопировать">${icon('i-copy')}</button></div>
      <p style="margin:0">Ответ <b>OK</b> или <b>True</b> — файл тот самый, без подмены и повреждений.</p>` : '<p>Для этой версии ещё нет отпечатков.</p>';
    return `<div class="verify-grid">
      <div class="box">
        <h3>${icon('i-shield')}Проверить прямо здесь</h3>
        <p>Перетащи скачанный файл — отпечаток посчитается в браузере, сам файл никуда не уходит.</p>
        <div class="drop" data-scope="${esc(p.id)}">${icon('i-upload')}<b>Перетащи файл сюда</b><span>или <label class="link">выбери на компьютере<input type="file" hidden></label></span></div>
        <div class="verify-out"></div>
      </div>
      <div class="box">
        <h3>${icon('i-code')}Проверить командой</h3>
        <p>${a ? `Для <b>${esc(a.name)}</b> (v${esc(r.version)}).` : 'Здесь появятся команды, когда выйдет первая версия.'}</p>
        ${a ? cmds : ''}
        ${a?.sha256 ? `<p style="margin-top:14px"><a class="link" href="https://www.virustotal.com/gui/file/${a.sha256}" target="_blank" rel="noopener">Отчёт VirusTotal по этому файлу ↗</a></p>` : ''}
      </div>
    </div>`;
}

function renderProject(id, tab, version) {
    const p = project(id);
    if (!p) {
        setView(`<a class="crumbs" href="#/">${icon('i-back')}Весь софт</a><div class="empty" style="margin-top:30px"><b>Такой программы нет</b>Возможно, её переименовали.</div>`, 'Не найдено');
        return;
    }
    const r = latest(p);
    const tabs = [['about', 'Обзор'], ['versions', 'Версии', p.releases.length], ['verify', 'Проверка']];
    let body = '';
    if (tab === 'versions') {
        body = p.releases.length
            ? `<div class="rels">${p.releases.map((x, i) => releaseBlock(p, x, version ? x.version === version : i === 0, x === r)).join('')}</div>`
            : '<div class="empty"><b>Версий пока нет</b>Первая появится здесь, как только её опубликуют.</div>';
    } else if (tab === 'verify') {
        body = verifyBox(p);
    } else {
        body = `<div class="cols">
          <div>
            <div class="md">${md(p.about) || `<p>${esc(p.tagline)}</p>`}</div>
            ${p.install ? `<div class="install"><h4>Как поставить</h4><div class="md">${md(p.install)}</div></div>` : ''}
            ${p.screens.length ? `<div class="shots">${p.screens.map(s => `<button data-shot="${esc(s)}"><img src="${esc(s)}" alt="" loading="lazy"></button>`).join('')}</div>` : ''}
          </div>
          <dl class="facts">
            <div><dt>Раздел</dt><dd>${esc(categoryName(p.category))}</dd></div>
            <div><dt>Система</dt><dd>${p.platforms.map(x => PLAT[x] || x).join(', ')}</dd></div>
            <div><dt>Состояние</dt><dd>${STATUS[p.status] || esc(p.status)}</dd></div>
            <div><dt>Версия</dt><dd class="mono">${r ? `v${esc(r.version)}` : '—'}</dd></div>
            <div><dt>Версий всего</dt><dd>${p.releases.length}</dd></div>
            <div><dt>Загрузок</dt><dd>${num(p.downloads)}</dd></div>
            ${p.updated ? `<div><dt>Обновлено</dt><dd>${esc(date(p.updated))}</dd></div>` : ''}
            ${p.license ? `<div><dt>Лицензия</dt><dd>${esc(p.license)}</dd></div>` : ''}
          </dl>
        </div>`;
    }
    setView(`
      <a class="crumbs" href="#/">${icon('i-back')}Весь софт</a>
      <section class="phead" style="--c:${esc(p.color)}">
        ${pico(p)}
        <div style="min-width:0">
          <h1>${esc(p.name)}</h1>
          <p class="tl">${esc(p.tagline)}</p>
          <div class="meta-row">
            ${statusBadge(p.status)}
            <span class="pill">${esc(categoryName(p.category))}</span>
            ${p.platforms.map(x => `<span class="pill">${icon(`p-${x}`)}${PLAT[x] || esc(x)}</span>`).join('')}
            ${(p.tags || []).map(t => `<span class="pill">${esc(t)}</span>`).join('')}
          </div>
        </div>
      </section>
      ${getbar(p)}
      <nav class="tabs" style="--c:${esc(p.color)}">${tabs.map(([k, n, c]) => `<a href="#/p/${p.id}${k === 'about' ? '' : `/${k}`}" class="${k === tab ? 'on' : ''}">${n}${c ? `<small>${c}</small>` : ''}</a>`).join('')}</nav>
      ${body}
    `, p.name);
    if (version)
        document.getElementById(`v-${version}`)?.scrollIntoView({block: 'start', behavior: 'smooth'});
    else
        window.scrollTo({top: 0});
}

// ---------- проверка файла ----------
async function sha256(file) {
    const buf = await file.arrayBuffer();
    const h = await crypto.subtle.digest('SHA-256', buf);
    return [...new Uint8Array(h)].map(b => b.toString(16).padStart(2, '0')).join('');
}

function findHash(hash, scope) {
    for (const p of state.data.projects) {
        if (scope !== 'all' && p.id !== scope)
            continue;
        for (const r of p.releases) {
            const a = r.assets.find(x => x.sha256 === hash);
            if (a)
                return {p, r, a};
        }
    }
    return null;
}

async function verifyFile(file, drop) {
    const out = drop.parentElement.querySelector('.verify-out');
    if (!crypto?.subtle) {
        out.innerHTML = `<div class="vres bad">${icon('i-alert')}<div><b>Браузер не умеет считать SHA-256</b>Открой сайт по https.</div></div>`;
        return;
    }
    out.innerHTML = `<div class="vres work"><span class="spinner"></span><div><b>Считаю отпечаток…</b>${esc(file.name)} · ${bytes(file.size)}</div></div>`;
    let hash;
    try {
        hash = await sha256(file);
    } catch {
        out.innerHTML = `<div class="vres bad">${icon('i-alert')}<div><b>Не получилось прочитать файл</b>Возможно, он слишком большой для браузера — проверь командой.</div></div>`;
        return;
    }
    const scope = drop.dataset.scope;
    const hit = findHash(hash, scope) || (scope !== 'all' ? findHash(hash, 'all') : null);
    if (hit) {
        out.innerHTML = `<div class="vres ok">${icon('i-check')}<div><b>Файл настоящий</b>Это <a class="link" href="#/p/${hit.p.id}/versions/${encodeURIComponent(hit.r.version)}">${esc(hit.p.name)} v${esc(hit.r.version)}</a> — ${esc(hit.a.name)}${hit.a.name !== file.name ? ` (у тебя он называется «${esc(file.name)}»)` : ''}.<div class="mono">${hash}</div></div></div>`;
    } else {
        out.innerHTML = `<div class="vres bad">${icon('i-alert')}<div><b>Такого файла среди опубликованных нет</b>Он изменён, повреждён при скачивании или скачан не отсюда. Не запускай его — скачай заново с этого сайта.<div class="mono">${hash}</div></div></div>`;
    }
}

function wireDrop(drop) {
    if (drop._wired)
        return;
    drop._wired = true;
    const input = drop.querySelector('input[type=file]');
    drop.addEventListener('click', e => {
        if (e.target !== input && !e.target.closest('label'))
            input.click();
    });
    input.addEventListener('change', () => input.files[0] && verifyFile(input.files[0], drop));
    drop.addEventListener('dragover', e => {
        e.preventDefault();
        drop.classList.add('over');
    });
    drop.addEventListener('dragleave', () => drop.classList.remove('over'));
    drop.addEventListener('drop', e => {
        e.preventDefault();
        drop.classList.remove('over');
        const f = e.dataTransfer.files[0];
        if (f)
            verifyFile(f, drop);
    });
}

// ---------- общие обработчики ----------
document.addEventListener('click', e => {
    const c = e.target.closest('[data-copy]');
    if (c) {
        e.preventDefault();
        copy(c.dataset.copy, 'SHA-256 скопирован');
        return;
    }
    const cmd = e.target.closest('[data-copy-cmd]');
    if (cmd) {
        copy(cmd.parentElement.querySelector('pre').textContent, 'Команда скопирована');
        return;
    }
    const shot = e.target.closest('[data-shot]');
    if (shot) {
        const lb = document.createElement('div');
        lb.className = 'lightbox';
        lb.innerHTML = `<img src="${esc(shot.dataset.shot)}" alt="">`;
        lb.addEventListener('click', () => lb.remove());
        document.body.append(lb);
    }
});

new MutationObserver(() => app.querySelectorAll('.drop').forEach(wireDrop)).observe(app, {childList: true, subtree: true});

document.addEventListener('keydown', e => {
    if (e.key === '/' && !/input|textarea/i.test(document.activeElement?.tagName || '')) {
        const q = document.getElementById('q');
        if (q) {
            e.preventDefault();
            q.focus();
        }
    }
    if (e.key === 'Escape')
        document.querySelector('.lightbox')?.remove();
});

const dlg = document.getElementById('verify');
document.getElementById('verify-open').addEventListener('click', () => {
    dlg.querySelector('.verify-out').innerHTML = '';
    wireDrop(dlg.querySelector('.drop'));
    dlg.showModal();
});
dlg.addEventListener('click', e => {
    // Клик мимо окна или по ссылке на версию — закрыть окно.
    if (e.target === dlg || e.target.closest('a[href^="#"]'))
        dlg.close();
});

document.getElementById('theme').addEventListener('click', () => {
    const root = document.documentElement;
    const dark = root.dataset.theme ? root.dataset.theme === 'dark' : !matchMedia('(prefers-color-scheme: light)').matches;
    root.dataset.theme = dark ? 'light' : 'dark';
    try {
        localStorage.setItem('pasw-theme', root.dataset.theme);
    } catch {}
});

// Файл, брошенный на страницу мимо зоны, — открыть окно проверки вместо того, чтобы браузер его открыл.
addEventListener('dragover', e => e.preventDefault());
addEventListener('drop', e => {
    if (e.target.closest?.('.drop'))
        return;
    e.preventDefault();
    const f = e.dataTransfer?.files?.[0];
    if (!f || !state.data)
        return;
    const drop = dlg.querySelector('.drop');
    wireDrop(drop);
    if (!dlg.open)
        dlg.showModal();
    verifyFile(f, drop);
});

addEventListener('hashchange', route);

fetch('catalog.json', {cache: 'no-cache'})
    .then(r => {
        if (!r.ok)
            throw new Error(r.status);
        return r.json();
    })
    .then(d => {
        state.data = d;
        document.getElementById('gh-link').href = d.site.github;
        document.getElementById('foot-gen').textContent = `Обновлено ${date(d.generatedAt)}`;
        // marked и DOMPurify грузятся с defer — к этому моменту обычно уже есть.
        route();
    })
    .catch(() => {
        app.innerHTML = '<div class="empty" style="margin-top:60px"><b>Каталог не загрузился</b>Обнови страницу через минуту.</div>';
    });
