// PasWidget — витрина. Данные: catalog.json (собирает scripts/build.mjs из catalog/ и GitHub Releases).
'use strict';

const app = document.getElementById('app');
const state = {data: null, q: '', cat: 'all', os: detectOS()};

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
const loads = n => `${num(n)} ${plural(n, 'загрузка', 'загрузки', 'загрузок')}`;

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
    const steps = [[60, 'second', 1], [3600, 'minute', 60], [86400, 'hour', 3600], [86400 * 7, 'day', 86400],
        [86400 * 30, 'week', 86400 * 7], [86400 * 365, 'month', 86400 * 30], [Infinity, 'year', 86400 * 365]];
    for (const [lim, unit, div] of steps) {
        if (Math.abs(s) < lim)
            return rtf.format(Math.round(s / div), unit);
    }
    return '';
}

function md(text) {
    if (!text?.trim())
        return '';
    if (window.marked && window.DOMPurify) {
        const html = DOMPurify.sanitize(marked.parse(text, {gfm: true, breaks: false}));
        return html.replace(/<a href="(https?:)/g, '<a target="_blank" rel="noopener" href="$1');
    }
    return `<p>${esc(text).replace(/\n{2,}/g, '</p><p>').replace(/\n/g, '<br>')}</p>`;
}

function detectOS() {
    const p = (navigator.userAgentData?.platform || navigator.platform || navigator.userAgent || '').toLowerCase();
    if (/android/.test(navigator.userAgent.toLowerCase()))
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

function monogram(name) {
    const w = name.replace(/[^\p{L}\p{N} ]/gu, '').split(/\s+/).filter(Boolean);
    return (w.length > 1 ? w[0][0] + w[1][0] : (w[0] || '?').slice(0, 2)).toUpperCase();
}

function pico(p, size) {
    const style = `--c:${esc(p.color)}${size ? `;--s:${size}px` : ''}`;
    if (p.icon)
        return `<span class="pico img" style="${style}"><img src="${esc(p.icon)}" alt="" loading="lazy"></span>`;
    return `<span class="pico" style="${style}" aria-hidden="true">${esc(monogram(p.name))}</span>`;
}

const plats = list => `<span class="plats" title="${list.map(x => PLAT[x] || x).join(', ')}">${list.map(x => icon(`p-${x}`)).join('')}</span>`;
const statusBadge = s => `<span class="badge s-${esc(s)}">${STATUS[s] || esc(s)}</span>`;
const latest = p => p.releases.find(r => !r.prerelease) || p.releases[0] || null;
const realAssets = r => (r?.assets || []).filter(a => a.platform !== 'aux');
const cover = p => p.screens[0]?.src || null;
const project = id => state.data.projects.find(p => p.id === id);
const categoryName = id => state.data.site.categories.find(c => c.id === id)?.name || id;

function bestAsset(r, os) {
    const files = realAssets(r);
    return files.find(a => a.platform === os) || files.find(a => a.platform === 'any') || null;
}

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
    document.title = title ? `${title} — PasWidget` : 'PasWidget — весь софт MrPastio';
}

// ---------- главная ----------
function filtered() {
    const q = state.q.trim().toLowerCase();
    let list = state.data.projects.filter(p => state.cat === 'all' || p.category === state.cat);
    if (q) {
        list = list.filter(p => [p.name, p.tagline, p.about, ...(p.tags || []), ...(p.platforms || []).map(x => PLAT[x])]
            .join(' ').toLowerCase().includes(q));
    }
    const rank = p => (p.status === 'archive' ? 2 : p.screens.length ? 0 : 1);
    return list.sort((a, b) => rank(a) - rank(b) || (b.updated || '').localeCompare(a.updated || ''));
}

function coverBlock(p) {
    if (cover(p)) {
        return `<div class="cover"><img src="${esc(cover(p))}" alt="${esc(p.name)}" loading="lazy">
          ${p.screens.length > 1 ? `<span class="count">${icon('i-image')}${p.screens.length}</span>` : ''}</div>`;
    }
    const mark = p.icon ? `<img src="${esc(p.icon)}" alt="">` : esc(monogram(p.name));
    return `<div class="cover gen"><span class="mono-big">${mark}</span></div>`;
}

function card(p, i) {
    const r = latest(p);
    const ver = r ? `<span class="badge ver" style="--c:${esc(p.color)}">v${esc(r.version)}</span>`
        : p.demo ? '<span class="badge online">онлайн</span>' : p.status === 'archive' ? '' : '<span class="badge none">скоро</span>';
    return `<a class="card rise" href="#/p/${p.id}" style="--c:${esc(p.color)};--i:${i}">
      ${coverBlock(p)}
      <div class="card-body">
        <div class="card-head">${pico(p)}
          <div style="min-width:0"><h3>${esc(p.name)}</h3><div class="tag">${esc(categoryName(p.category))}</div></div>
          ${statusBadge(p.status)}
        </div>
        <p class="desc">${esc(p.tagline)}</p>
        <div class="card-foot">${plats(p.platforms)}${ver}<span class="when">${p.updated ? esc(ago(p.updated)) : ''}</span></div>
      </div>
    </a>`;
}

function renderGrid() {
    const grid = document.getElementById('grid');
    if (!grid)
        return;
    const list = filtered();
    grid.innerHTML = list.length
        ? `<div class="grid">${list.map(card).join('')}</div>`
        : `<div class="empty"><b>Ничего не нашлось</b>Попробуй другое слово или раздел «Все».</div>`;
    document.querySelectorAll('.chip[data-cat]').forEach(c => c.classList.toggle('on', c.dataset.cat === state.cat));
}

function allReleases() {
    return state.data.projects.flatMap(p => p.releases.map(r => ({p, r}))).sort((a, b) => (b.r.date || '').localeCompare(a.r.date || ''));
}

function feedItem({p, r}) {
    const firstLine = (r.notes || '').replace(/[#*_`>[\]]/g, '').split('\n').map(s => s.trim()).find(Boolean) || r.name || '';
    return `<a class="feed-item" href="#/p/${p.id}/versions/${encodeURIComponent(r.version)}" style="--c:${esc(p.color)}">
      ${pico(p)}
      <div style="min-width:0"><div class="t"><b>${esc(p.name)}</b><span class="badge ver" style="--c:${esc(p.color)}">v${esc(r.version)}</span>${r.prerelease ? '<span class="badge pre">бета</span>' : ''}</div>
      ${firstLine ? `<div class="n">${esc(firstLine)}</div>` : ''}</div>
      ${cover(p) ? `<span class="thumb"><img src="${esc(cover(p))}" alt="" loading="lazy"></span>` : '<span></span>'}
      <span class="d">${esc(ago(r.date))}</span>
    </a>`;
}

function showcase() {
    // Три свежих программы со скриншотами — веером справа от заголовка.
    const pick = state.data.projects.filter(p => cover(p) && p.status !== 'archive')
        .sort((a, b) => (b.updated || '').localeCompare(a.updated || '')).slice(0, 3).reverse();
    if (!pick.length)
        return '';
    return `<div class="show" id="show" aria-label="Скриншоты программ"><div class="show-in">
      ${pick.map(p => `<a class="shot" href="#/p/${p.id}" style="--c:${esc(p.color)}" title="${esc(p.name)}">
        <div class="chrome"><i></i><i></i><i></i><span>${esc(p.name)}</span></div>
        <img src="${esc(cover(p))}" alt="${esc(p.name)}">
        <span class="shot-tag">${pico(p, 20)}${esc(p.name)}</span>
      </a>`).join('')}
    </div></div>`;
}

function renderHome() {
    const {site, stats, projects} = state.data;
    const counts = Object.fromEntries(site.categories.map(c => [c.id, projects.filter(p => p.category === c.id).length]));
    const recent = allReleases().slice(0, 6);
    setView(`
      <section class="hero">
        <div>
          <span class="eyebrow"><span class="dot">${icon('i-sparkle')}</span>${esc(site.owner)} · весь софт в одном месте</span>
          <h1><span>${esc(site.title)}</span></h1>
          <p class="lead">${esc(site.tagline)}</p>
          <div class="hero-cta">
            <a class="btn primary big" href="#catalog" data-scroll="catalog">${icon('c-apps')}Смотреть программы</a>
            <button class="btn ghost big" data-open-verify>${icon('i-shield')}Проверить файл</button>
          </div>
          <div class="stats">
            <div class="stat"><b>${num(stats.projects)}</b><span>${plural(stats.projects, 'программа', 'программы', 'программ')}</span></div>
            <div class="stat"><b>${num(stats.releases)}</b><span>${plural(stats.releases, 'версия', 'версии', 'версий')}</span></div>
            <div class="stat"><b>${num(stats.downloads)}</b><span>${plural(stats.downloads, 'загрузка', 'загрузки', 'загрузок')}</span></div>
          </div>
        </div>
        ${showcase()}
      </section>
      <div class="toolbar" id="catalog">
        <label class="search">${icon('i-search')}<input id="q" type="search" placeholder="Найти программу…" value="${esc(state.q)}" autocomplete="off" aria-label="Поиск"><kbd>/</kbd></label>
        <div class="chips">
          <button class="chip" data-cat="all">${icon('i-sparkle')}Все <small>${projects.length}</small></button>
          ${site.categories.filter(c => counts[c.id]).map(c => `<button class="chip" data-cat="${esc(c.id)}">${icon(`c-${c.id}`)}${esc(c.name)} <small>${counts[c.id]}</small></button>`).join('')}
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
    wireShowcase();
}

// Веер чуть поворачивается за курсором.
function wireShowcase() {
    const show = document.getElementById('show');
    if (!show || matchMedia('(hover: none)').matches)
        return;
    const hero = show.closest('.hero');
    hero.addEventListener('pointermove', e => {
        const r = show.getBoundingClientRect();
        const x = (e.clientX - r.left) / r.width - .5, y = (e.clientY - r.top) / r.height - .5;
        show.style.setProperty('--ry', `${(x * 10).toFixed(2)}deg`);
        show.style.setProperty('--rx', `${(-y * 8).toFixed(2)}deg`);
    });
    hero.addEventListener('pointerleave', () => {
        show.style.setProperty('--ry', '0deg');
        show.style.setProperty('--rx', '0deg');
    });
}

function renderUpdates() {
    const all = allReleases();
    setView(`
      <a class="crumbs" href="#/">${icon('i-back')}Весь софт</a>
      <h1 class="h-page">Обновления</h1>
      <p class="muted" style="margin:0 0 26px;font-size:17px">Все версии всех программ, новые сверху.</p>
      ${all.length ? `<div class="feed">${all.map(feedItem).join('')}</div>` : '<div class="empty"><b>Пока пусто</b>Здесь появятся новые версии.</div>'}
    `, 'Обновления');
}

// ---------- страница программы ----------
function downloadButton(p, a) {
    return `<a class="btn primary big" href="${esc(a.url)}" style="--c:${esc(p.color)}" download>
      ${icon('i-download')}<span>Скачать${a.platform !== 'any' ? ` для ${PLAT[a.platform]}` : ''}</span><span class="sub">${bytes(a.size)}</span></a>`;
}

function getBlock(p) {
    const r = latest(p);
    const extra = [];
    if (p.demo)
        extra.push(`<a class="btn ${r ? 'ghost big' : 'primary big'}" style="--c:${esc(p.color)}" href="${esc(p.demo)}" target="_blank" rel="noopener">${icon('i-play')}Открыть онлайн</a>`);
    if (p.source)
        extra.push(`<a class="btn ghost big" href="${esc(p.source)}" target="_blank" rel="noopener">${icon('i-code')}Исходники</a>`);
    if (!r) {
        return `<div class="get"><div class="get-row">${extra.join('')}</div>
          <div class="info">${p.demo ? 'Работает в браузере — скачивать ничего не нужно.' : p.status === 'archive' ? 'Проект в архиве, готовых файлов нет.' : 'Версий пока нет — первая появится здесь.'}</div></div>`;
    }
    const files = realAssets(r);
    const best = bestAsset(r, state.os) || (files.length === 1 ? files[0] : null);
    const main = best ? downloadButton(p, best)
        : files.length ? `<a class="btn primary big" style="--c:${esc(p.color)}" href="#/p/${p.id}/versions">${icon('i-download')}Выбрать файл</a>` : '';
    const rest = files.filter(a => a !== best);
    return `<div class="get">
      <div class="get-row">${main}${extra.join('')}</div>
      <div class="info"><span><b>v${esc(r.version)}</b>${r.prerelease ? ' · бета' : ''} · ${esc(date(r.date))}</span>
        ${best?.sha256 ? `<button class="hash" data-copy="${best.sha256}" title="Скопировать SHA-256">${icon('i-shield')}SHA-256 ${best.sha256.slice(0, 12)}… ${icon('i-copy')}</button>` : ''}
        ${p.downloads ? `<span>${loads(p.downloads)}</span>` : ''}</div>
      ${rest.length ? `<div class="other-os">Другие файлы: ${rest.slice(0, 4).map(a => `<a href="${esc(a.url)}" download>${icon(`p-${a.platform}`)}${esc(a.name)}</a>`).join('')}${rest.length > 4 ? `<a href="#/p/${p.id}/versions">ещё ${rest.length - 4}</a>` : ''}</div>` : ''}
    </div>`;
}

function fileRow(p, a) {
    return `<div class="file ${a.platform === 'aux' ? 'aux' : ''}">
      <span class="fi" title="${esc(PLAT[a.platform])}">${icon(`p-${a.platform}`)}</span>
      <div style="min-width:0"><div class="fn" title="${esc(a.name)}">${esc(a.name)}</div>
        <div class="fm"><span>${esc(a.kind)}</span><span>${bytes(a.size)}</span>${a.platform !== 'aux' ? `<span>${loads(a.downloads)}</span>` : ''}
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
        <p>${a ? `Для <b>${esc(a.name)}</b> (v${esc(r.version)}).` : p.demo ? 'Эта программа работает в браузере — проверять нечего.' : 'Здесь появятся команды, когда выйдет первая версия.'}</p>
        ${a ? cmds : ''}
        ${a?.sha256 ? `<p style="margin-top:14px"><a class="link" href="https://www.virustotal.com/gui/file/${a.sha256}" target="_blank" rel="noopener">Отчёт VirusTotal по этому файлу ↗</a></p>` : ''}
      </div>
    </div>`;
}

function gallery(p) {
    // Первый снимок уже стоит в шапке страницы — в галерее остальные.
    const rest = p.screens.slice(1);
    if (!rest.length)
        return '';
    return `<div class="gallery ${rest.length === 1 ? 'one' : ''}">${rest.map((s, j) => `<figure>
      <button data-shot="${j + 1}" data-project="${p.id}" aria-label="Открыть скриншот ${j + 2}"><img src="${esc(s.src)}" alt="${esc(s.caption || p.name)}" loading="lazy"></button>
      ${s.caption ? `<figcaption>${esc(s.caption)}</figcaption>` : ''}
    </figure>`).join('')}</div>`;
}

function renderProject(id, tab, version) {
    const p = project(id);
    if (!p) {
        setView(`<a class="crumbs" href="#/">${icon('i-back')}Весь софт</a><div class="empty" style="margin-top:30px"><b>Такой программы нет</b>Возможно, её переименовали.</div>`, 'Не найдено');
        return;
    }
    const r = latest(p);
    const tabs = [['about', 'Обзор'], ['versions', 'Версии', p.releases.length], ['verify', 'Проверка']];
    let body;
    if (tab === 'versions') {
        body = p.releases.length
            ? `<div class="rels">${p.releases.map((x, i) => releaseBlock(p, x, version ? x.version === version : i === 0, x === r)).join('')}</div>`
            : `<div class="empty"><b>Версий пока нет</b>${p.demo ? 'Эта программа работает онлайн — кнопка «Открыть онлайн» выше.' : 'Первая появится здесь, как только её опубликуют.'}</div>`;
    } else if (tab === 'verify') {
        body = verifyBox(p);
    } else {
        body = `<div class="cols">
          <div>
            ${gallery(p)}
            <div class="md">${md(p.about) || `<p>${esc(p.tagline)}</p>`}</div>
            ${p.install ? `<div class="install" style="--c:${esc(p.color)}"><h4>Как поставить</h4><div class="md">${md(p.install)}</div></div>` : ''}
          </div>
          <dl class="facts">
            <div><dt>Раздел</dt><dd>${esc(categoryName(p.category))}</dd></div>
            <div><dt>Система</dt><dd>${p.platforms.map(x => PLAT[x] || x).join(', ')}</dd></div>
            <div><dt>Состояние</dt><dd>${STATUS[p.status] || esc(p.status)}</dd></div>
            <div><dt>Версия</dt><dd class="mono">${r ? `v${esc(r.version)}` : p.demo ? 'онлайн' : '—'}</dd></div>
            <div><dt>Версий всего</dt><dd>${p.releases.length}</dd></div>
            <div><dt>Загрузок</dt><dd>${num(p.downloads)}</dd></div>
            ${p.updated ? `<div><dt>Обновлено</dt><dd>${esc(date(p.updated))}</dd></div>` : ''}
            ${p.license ? `<div><dt>Лицензия</dt><dd>${esc(p.license)}</dd></div>` : ''}
          </dl>
        </div>`;
    }
    const c = cover(p);
    setView(`
      <a class="crumbs" href="#/">${icon('i-back')}Весь софт</a>
      <section class="phero ${c ? '' : 'solo'}" style="--c:${esc(p.color)}">
        ${c ? `<div class="phero-bg" aria-hidden="true"><img src="${esc(c)}" alt=""></div>` : ''}
        <div style="min-width:0">
          ${pico(p)}
          <h1>${esc(p.name)}</h1>
          <p class="tl">${esc(p.tagline)}</p>
          <div class="meta-row">
            ${statusBadge(p.status)}
            <span class="pill">${icon(`c-${p.category}`)}${esc(categoryName(p.category))}</span>
            ${p.platforms.map(x => `<span class="pill">${icon(`p-${x}`)}${PLAT[x] || esc(x)}</span>`).join('')}
            ${(p.tags || []).map(t => `<span class="pill">${esc(t)}</span>`).join('')}
          </div>
          ${getBlock(p)}
        </div>
        ${c ? `<button class="frame" style="--c:${esc(p.color)}" data-shot="0" data-project="${p.id}" aria-label="Открыть скриншоты">
          <div class="chrome"><i></i><i></i><i></i><span>${esc(p.name)}</span></div>
          <img src="${esc(c)}" alt="${esc(p.screens[0].caption || p.name)}">
          ${p.screens.length > 1 ? `<span class="more">${icon('i-image')}${p.screens.length} ${plural(p.screens.length, 'снимок', 'снимка', 'снимков')}</span>` : ''}
        </button>` : ''}
      </section>
      <nav class="tabs" style="--c:${esc(p.color)}">${tabs.map(([k, n, cnt]) => `<a href="#/p/${p.id}${k === 'about' ? '' : `/${k}`}" class="${k === tab ? 'on' : ''}">${n}${cnt ? `<small>${cnt}</small>` : ''}</a>`).join('')}</nav>
      ${body}
    `, p.name);
    if (version)
        document.getElementById(`v-${version}`)?.scrollIntoView({block: 'start', behavior: 'smooth'});
    else
        window.scrollTo({top: 0});
}

// ---------- просмотр скриншотов ----------
function lightbox(p, start) {
    let i = start;
    const lb = document.createElement('div');
    lb.className = 'lb';
    lb.setAttribute('role', 'dialog');
    lb.setAttribute('aria-label', `Скриншоты: ${p.name}`);
    const many = p.screens.length > 1;
    const draw = () => {
        const s = p.screens[i];
        lb.innerHTML = `<div class="lb-stage"><img src="${esc(s.src)}" alt="${esc(s.caption || p.name)}">
            <button class="icon-btn close" data-lb="close" aria-label="Закрыть">${icon('i-x')}</button>
            ${many ? `<button class="icon-btn prev" data-lb="prev" aria-label="Предыдущий">${icon('i-left')}</button>
            <button class="icon-btn next" data-lb="next" aria-label="Следующий">${icon('i-right')}</button>` : ''}</div>
          <div class="lb-bar">${many ? `<span class="n">${i + 1} / ${p.screens.length}</span>` : ''}<span>${esc(s.caption || p.name)}</span></div>`;
    };
    const step = d => {
        i = (i + d + p.screens.length) % p.screens.length;
        draw();
    };
    const close = () => {
        lb.remove();
        removeEventListener('keydown', key);
    };
    const key = e => {
        if (e.key === 'Escape')
            close();
        else if (e.key === 'ArrowRight' && many)
            step(1);
        else if (e.key === 'ArrowLeft' && many)
            step(-1);
    };
    lb.addEventListener('click', e => {
        const b = e.target.closest('[data-lb]');
        if (b?.dataset.lb === 'prev')
            step(-1);
        else if (b?.dataset.lb === 'next')
            step(1);
        else if (b?.dataset.lb === 'close' || e.target === lb || e.target.classList.contains('lb-stage'))
            close();
    });
    let x0 = null;
    lb.addEventListener('touchstart', e => (x0 = e.touches[0].clientX), {passive: true});
    lb.addEventListener('touchend', e => {
        const dx = e.changedTouches[0].clientX - (x0 ?? 0);
        if (many && Math.abs(dx) > 50)
            step(dx < 0 ? 1 : -1);
        x0 = null;
    });
    addEventListener('keydown', key);
    draw();
    document.body.append(lb);
}

// ---------- проверка файла ----------
async function sha256(file) {
    const h = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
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
const dlg = document.getElementById('verify');

function openVerify() {
    dlg.querySelector('.verify-out').innerHTML = '';
    wireDrop(dlg.querySelector('.drop'));
    dlg.showModal();
}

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
        const p = project(shot.dataset.project);
        if (p)
            lightbox(p, Number(shot.dataset.shot) || 0);
        return;
    }
    if (e.target.closest('[data-open-verify]')) {
        e.preventDefault();
        openVerify();
        return;
    }
    const sc = e.target.closest('[data-scroll]');
    if (sc) {
        e.preventDefault();
        document.getElementById(sc.dataset.scroll)?.scrollIntoView({behavior: 'smooth', block: 'start'});
    }
});

// Подсветка карточки под курсором.
document.addEventListener('pointermove', e => {
    const card = e.target.closest?.('.card');
    if (!card)
        return;
    const r = card.getBoundingClientRect();
    card.style.setProperty('--mx', `${e.clientX - r.left}px`);
    card.style.setProperty('--my', `${e.clientY - r.top}px`);
});

new MutationObserver(() => app.querySelectorAll('.drop').forEach(wireDrop)).observe(app, {childList: true, subtree: true});

document.addEventListener('keydown', e => {
    if (e.key === '/' && !/input|textarea/i.test(document.activeElement?.tagName || '') && !document.querySelector('.lb')) {
        const q = document.getElementById('q');
        if (q) {
            e.preventDefault();
            q.focus();
        }
    }
});

document.getElementById('verify-open').addEventListener('click', openVerify);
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
        document.getElementById('foot-gh').href = d.site.github;
        document.getElementById('foot-gen').textContent = `Обновлено ${date(d.generatedAt)}`;
        route();
    })
    .catch(() => {
        app.innerHTML = '<div class="empty" style="margin-top:60px"><b>Каталог не загрузился</b>Обнови страницу через минуту.</div>';
    });
