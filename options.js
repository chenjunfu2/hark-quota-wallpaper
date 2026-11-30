// Options page: current-account quota/projects (read-only) and wallpaper settings.
// Everything is written with DOM APIs; Hark-provided strings (project titles, plan names) are
// never inserted as HTML.

const WALLPAPER_KEY = 'hark-switch.wallpaper';
const UPLOAD_KEY = 'hark-switch.wallpaper-upload';
const BING = 'https://cn.bing.com';
const UPLOAD_MAX = 15 * 1024 * 1024;
const MODES = ['off', 'bing-daily', 'url', 'upload', 'rotate', 'color'];
const INTERVALS = ['load', 'hour', 'day'];
const INTERFACE_KEY = 'hark-switch.interface';
const SKY_KEY = 'hark-switch.sky';
const LAYOUT_KEY = 'hark-switch.layout';
const UI_DEFAULTS = {
  sidebar: { color: '#f9fafb', alpha: 1, text: '#0f1115' },
  bubbleUser: { color: '#edf3fe', alpha: 1, text: '#0f1115' },
  bubbleAssistant: { color: '#ebedef', alpha: 1, text: '#0f1115' },
  card: { color: '#ebedef', alpha: 1, text: '#0f1115' },
  cardPreview: { color: '#d7d9db', alpha: 1, text: '#0f1115' },
  cardClosed: { color: '#d7d9db', alpha: 0, text: '#0f1115' },
  composer: { color: '#000000', alpha: 0.05, text: '#0f1115', border: '#edf3fe' },
};

const $ = (id) => document.getElementById(id);

function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value == null) continue;
    if (key === 'class') node.className = value;
    else if (key === 'text') node.textContent = value;
    else node.setAttribute(key, value);
  }
  for (const child of [].concat(children)) {
    if (child == null) continue;
    node.append(typeof child === 'string' ? document.createTextNode(child) : child);
  }
  return node;
}

async function send(type, extra = {}) {
  const response = await chrome.runtime.sendMessage({ type, ...extra });
  if (!response?.ok) throw new Error(response?.error || '扩展连接中断，请重新打开本页。');
  return response.result;
}

// ---------------------------------------------------------------------------
// small formatting helpers
// ---------------------------------------------------------------------------
const numberFormat = new Intl.NumberFormat('zh-CN');
const fmt = (value) => value == null ? '—' : numberFormat.format(value);

function fmtDate(iso) {
  const time = Date.parse(iso);
  return Number.isFinite(time) ? new Date(time).toLocaleString('zh-CN', { hour12: false }) : '';
}

function resetText(iso) {
  const time = Date.parse(iso);
  if (!Number.isFinite(time)) return '';
  const absolute = fmtDate(iso);
  const diff = time - Date.now();
  if (diff <= 0) return `重置于 ${absolute}（已重置）`;
  const minutes = Math.round(diff / 60000);
  const relative = minutes < 60 ? `约 ${Math.max(1, minutes)} 分钟后` : minutes < 1440 ? `约 ${Math.round(minutes / 60)} 小时后` : `约 ${Math.round(minutes / 1440)} 天后`;
  return `重置于 ${absolute}（${relative}）`;
}

// ---------------------------------------------------------------------------
// wallpaper storage (same shape the content script reads)
// ---------------------------------------------------------------------------
const isHttps = (value) => {
  try { return new URL(value).protocol === 'https:'; } catch { return false; }
};
const isHttp = (value) => {
  try { return ['http:', 'https:'].includes(new URL(value).protocol); } catch { return false; }
};

function clampNumber(value, min, max, fallback) {
  if (!Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

function normalizeWallpaper(value) {
  const source = value && typeof value === 'object' ? value : {};
  const seen = new Set();
  const favorites = [];
  for (const item of Array.isArray(source.favorites) ? source.favorites : []) {
    if (!item || !isHttps(item.full) || !isHttps(item.thumb) || seen.has(item.full)) continue;
    seen.add(item.full);
    favorites.push({ full: String(item.full), thumb: String(item.thumb), title: String(item.title || '').slice(0, 200) });
    if (favorites.length >= 48) break;
  }
  const daily = source.daily && typeof source.daily === 'object' && typeof source.daily.day === 'string' && isHttps(source.daily.url)
    ? { day: source.daily.day, url: source.daily.url, title: String(source.daily.title || '') }
    : null;
  const mode = MODES.includes(source.mode) ? source.mode : 'color';
  const url = isHttp(source.url) ? String(source.url) : '';
  const color = /^#[0-9a-f]{6}$/i.test(String(source.color || '')) ? String(source.color).toLowerCase() : '#ffffff';
  return {
    mode: mode === 'url' && !url || mode === 'rotate' && !favorites.length || mode === 'color' && !color ? 'off' : mode,
    url,
    title: String(source.title || '').slice(0, 200),
    color,
    dim: Math.round(clampNumber(Number(source.dim), 0, 0.7, 0) * 100) / 100,
    blur: Math.round(clampNumber(Number(source.blur), 0, 20, 0)),
    interval: INTERVALS.includes(source.interval) ? source.interval : 'day',
    favorites,
    daily,
  };
}

let current = { settings: null, upload: null };

async function readWallpaper() {
  const stored = await chrome.storage.local.get([WALLPAPER_KEY, UPLOAD_KEY]);
  return {
    settings: normalizeWallpaper(stored[WALLPAPER_KEY]),
    upload: typeof stored[UPLOAD_KEY] === 'string' ? stored[UPLOAD_KEY] : null,
  };
}

async function saveWallpaper(patch) {
  const { settings } = await readWallpaper();
  const next = normalizeWallpaper({ ...settings, ...(typeof patch === 'function' ? patch(settings) : patch) });
  await chrome.storage.local.set({ [WALLPAPER_KEY]: next });
  current = { ...current, settings: next };
  renderWallpaper();
  return next;
}

function flash(message, kind = 'ok') {
  const status = $('wallpaper-status');
  status.className = `small status-${kind}`;
  status.textContent = message;
  clearTimeout(flash.timer);
  flash.timer = setTimeout(() => {
    status.textContent = '';
  }, 4000);
}

// ---------------------------------------------------------------------------
// quota rendering
// ---------------------------------------------------------------------------
function meterBlock(label, meter, unlimited) {
  const wrap = el('div', { class: 'meter' });
  if (unlimited) {
    wrap.append(el('div', { class: 'meter-head' }, [el('strong', { text: label }), el('span', { text: '不限额' })]));
    return wrap;
  }
  if (!meter || !(meter.limit > 0)) {
    wrap.append(el('div', { class: 'meter-head' }, [el('strong', { text: label }), el('span', { class: 'muted', text: '未知' })]));
    return wrap;
  }
  const remaining = meter.remaining != null ? meter.remaining : Math.max(0, meter.limit - (meter.used || 0));
  const used = meter.used != null ? meter.used : Math.max(0, meter.limit - remaining);
  const ratio = Math.max(0, Math.min(1, remaining / meter.limit));
  const bar = el('div', { class: 'bar' + (remaining <= 0 ? ' empty' : ratio < 0.15 ? ' low' : '') });
  const fill = el('i');
  fill.style.width = (ratio * 100).toFixed(1) + '%';
  bar.append(fill);
  wrap.append(
    el('div', { class: 'meter-head' }, [el('strong', { text: label }), el('span', { text: `剩余 ${fmt(remaining)} / ${fmt(meter.limit)}` })]),
    bar,
    el('div', { class: 'meter-foot', text: `已用 ${fmt(used)}${meter.resetsAt ? ' · ' + resetText(meter.resetsAt) : ''}` })
  );
  return wrap;
}

function renderQuota(view) {
  const accountLine = $('account-line');
  const body = $('quota-body');
  const meta = $('quota-meta');
  body.replaceChildren();
  meta.textContent = '';
  meta.className = 'muted small';
  if (!view) {
    accountLine.textContent = '暂无额度数据，点击“刷新额度”。';
    return;
  }
  if (view.state === 'signed-out') {
    accountLine.textContent = '未登录 Hark';
    meta.textContent = '请先在 hark.com 登录，再点击“刷新额度”。';
    return;
  }
  if (view.state === 'error') {
    accountLine.textContent = view.account?.email || '额度读取失败';
    body.append(el('p', { class: 'status-bad', text: view.error?.message || '读取失败' }));
    const last = view.lastKnown?.record?.summary;
    if (last) {
      meta.textContent = '以下为上次成功读取的数据：';
      body.append(meterBlock('每日', last.daily, last.unlimited), meterBlock('额度池', last.pool, last.unlimited));
    }
    return;
  }
  accountLine.textContent = view.account?.email || '已登录';
  const record = view.record;
  if (!record?.summary) {
    meta.textContent = '暂无额度数据';
    return;
  }
  const summary = record.summary;
  body.append(meterBlock('每日', summary.daily, summary.unlimited), meterBlock('额度池', summary.pool, summary.unlimited));
  const bits = [];
  if (summary.plan?.name) bits.push(`套餐：${summary.plan.name}`);
  if (summary.state) bits.push(`状态：${summary.state}`);
  if (record.error) bits.push(`上次刷新失败：${record.error.message}`);
  if (record.checkedAt) bits.push(`读取于 ${fmtDate(record.checkedAt)}`);
  meta.textContent = bits.join(' · ');
}

async function loadQuota(force) {
  const button = $('refresh-quota');
  button.disabled = true;
  $('account-line').textContent = '正在读取…';
  try {
    renderQuota(await send('quota-read', { force }));
  } catch (error) {
    renderQuota({ state: 'error', account: null, error: { message: error.message } });
  } finally {
    button.disabled = false;
  }
}

// ---------------------------------------------------------------------------
// projects rendering
// ---------------------------------------------------------------------------
function renderProjects(result) {
  const meta = $('projects-meta');
  const list = $('project-list');
  list.replaceChildren();
  meta.className = 'muted small';
  const account = result?.account;
  const projects = result?.projects || result?.entry?.projects || [];
  if (!account) {
    meta.textContent = '未登录 Hark。';
    return;
  }
  const bits = [`账号 ${account.email}`, `${projects.length} 个项目`];
  if (result?.entry?.checkedAt) bits.push(`读取于 ${fmtDate(result.entry.checkedAt)}`);
  if (result?.entry?.error?.message) bits.push(`上次刷新失败：${result.entry.error.message}`);
  meta.textContent = bits.join(' · ');
  if (!projects.length) {
    list.append(el('li', {}, [el('span', { text: '暂无项目' })]));
    return;
  }
  for (const project of projects) {
    list.append(el('li', {}, [
      el('span', { text: project.title || '(无标题)' }),
      el('span', { text: project.updatedAt ? fmtDate(project.updatedAt) : '' }),
    ]));
  }
}

async function loadProjects(refresh) {
  const button = $('refresh-projects');
  button.disabled = true;
  const meta = $('projects-meta');
  meta.className = 'muted small';
  if (refresh) meta.textContent = '正在刷新项目…';
  try {
    renderProjects(refresh ? await send('projects-refresh') : await send('projects-cache'));
  } catch (error) {
    meta.className = 'small status-bad';
    meta.textContent = error.message;
  } finally {
    button.disabled = false;
  }
}

// ---------------------------------------------------------------------------
// wallpaper rendering
// ---------------------------------------------------------------------------
function imageTile(item, onUse, onRemove) {
  const tile = el('figure', { class: 'tile' });
  const img = el('img', { src: item.thumb, alt: '', loading: 'lazy' });
  img.addEventListener('error', () => {
    img.replaceWith(el('div', { class: 'tile-title', style: 'padding:36px 8px;text-align:center' }, ['缩略图不可用']));
  });
  const body = el('div', { class: 'tile-body' }, [
    el('span', { class: 'tile-title', title: item.title || '', text: item.title || '未命名' }),
    el('div', { class: 'tile-actions' }, [
      el('button', { class: 'btn small', type: 'button', text: '使用', 'data-role': 'use' }),
      onRemove ? el('button', { class: 'btn small ghost', type: 'button', text: '移除', 'data-role': 'remove' }) : null,
    ]),
  ]);
  body.querySelector('[data-role="use"]').addEventListener('click', () => onUse(item));
  body.querySelector('[data-role="remove"]')?.addEventListener('click', () => onRemove(item));
  tile.append(img, body);
  return tile;
}

function renderFavorites(settings) {
  const grid = $('favorites');
  grid.replaceChildren();
  $('favorite-count').textContent = settings.favorites.length ? `共 ${settings.favorites.length} 张` : '还没有收藏';
  if (!settings.favorites.length) {
    grid.append(el('p', { class: 'muted small', text: '展开下方 Wallhaven 搜索，把喜欢的图加入收藏。' }));
    return;
  }
  for (const item of settings.favorites) {
    grid.append(imageTile(
      item,
      () => void saveWallpaper({ mode: 'url', url: item.full, title: item.title }).then(() => flash('已设为当前壁纸。')),
      () => void saveWallpaper((s) => ({ favorites: s.favorites.filter((row) => row.full !== item.full) })).then(() => flash('已从收藏移除。'))
    ));
  }
}

function renderWallpaper() {
  const settings = current.settings || normalizeWallpaper(null);
  $('mode').value = settings.mode;
  $('panel-bing').hidden = settings.mode !== 'bing-daily';
  $('panel-url').hidden = settings.mode !== 'url';
  $('panel-upload').hidden = settings.mode !== 'upload';
  $('panel-color').hidden = settings.mode !== 'color';
  $('panel-rotate').hidden = settings.mode !== 'rotate';
  $('url-input').value = document.activeElement === $('url-input') ? $('url-input').value : settings.url || '';
  $('color-input').value = settings.color || '#1a2332';
  $('color-value').textContent = settings.color || '#1a2332';
  $('interval').value = settings.interval;
  $('dim').value = String(settings.dim);
  $('blur').value = String(settings.blur);
  $('dim-value').value = settings.dim.toFixed(2);
  $('blur-value').value = String(settings.blur);
  $('bing-title').textContent = settings.daily
    ? `${settings.daily.title || '今日壁纸'}（${settings.daily.day}）`
    : '尚未获取今日壁纸，点击下方按钮获取。';
  $('upload-input').value = '';
  renderFavorites(settings);
}

// ---------------------------------------------------------------------------
// bing + wallhaven
// ---------------------------------------------------------------------------
async function fetchBingDaily() {
  const response = await fetch(`${BING}/HPImageArchive.aspx?format=js&idx=0&n=1&mkt=zh-CN`, { cache: 'no-store' });
  if (!response.ok) throw new Error(`必应壁纸读取失败（HTTP ${response.status}）`);
  const json = await response.json();
  const image = json?.images?.[0];
  const base = typeof image?.urlbase === 'string' && image.urlbase.startsWith('/') ? image.urlbase : null;
  if (!base) throw new Error('必应没有返回今日壁纸');
  return {
    day: new Date().toLocaleDateString('sv-SE'),
    url: BING + base + '_UHD.jpg',
    title: String(image.copyright || ''),
  };
}

async function searchWallhaven(query, sort) {
  const params = new URLSearchParams({
    categories: '110',
    purity: '100',
    atleast: '1920x1080',
    ratios: '16x9,16x10',
    sorting: sort,
    page: '1',
  });
  if (sort === 'toplist') params.set('topRange', '1M');
  if (query) params.set('q', query);
  const response = await fetch('https://wallhaven.cc/api/v1/search?' + params.toString(), { cache: 'no-store' });
  if (!response.ok) throw new Error(`Wallhaven 搜索失败（HTTP ${response.status}）`);
  const json = await response.json();
  return (Array.isArray(json?.data) ? json.data : []).slice(0, 24).map((wallpaper) => ({
    full: typeof wallpaper?.path === 'string' ? wallpaper.path : '',
    thumb: typeof wallpaper?.thumbs?.small === 'string' ? wallpaper.thumbs.small : typeof wallpaper?.thumbs?.original === 'string' ? wallpaper.thumbs.original : '',
    title: [wallpaper?.id, wallpaper?.resolution].filter(Boolean).join(' · '),
  })).filter((item) => isHttps(item.full) && isHttps(item.thumb));
}

// ---------------------------------------------------------------------------
// events
// ---------------------------------------------------------------------------
function bindEvents() {
  $('refresh-quota').addEventListener('click', () => void loadQuota(true));
  $('refresh-projects').addEventListener('click', () => void loadProjects(true));

  $('mode').addEventListener('change', async (event) => {
    const mode = event.target.value;
    const settings = current.settings;
    if (mode === 'rotate' && !settings.favorites.length) {
      flash('请先从 Wallhaven 添加图片到收藏。', 'warn');
      event.target.value = settings.mode;
      return;
    }
    if (mode === 'url' && !isHttp($('url-input').value.trim() || settings.url)) {
      flash('请先在下方填写图片网址。', 'warn');
    }
    // A colour mode without a colour would normalize back to "off", so seed one first.
    await saveWallpaper({ mode, ...(mode === 'color' ? { color: $('color-input').value || '#1a2332' } : {}) });
    if (mode === 'bing-daily' && !settings.daily) await refreshBing();
    flash('壁纸模式已保存。');
  });

  $('bing-refresh').addEventListener('click', () => void refreshBing());

  let colorTimer;
  $('color-input').addEventListener('input', (event) => {
    const value = event.target.value;
    $('color-value').textContent = value;
    clearTimeout(colorTimer);
    colorTimer = setTimeout(() => void saveWallpaper({ mode: 'color', color: value }), 200);
  });

  $('url-apply').addEventListener('click', async () => {
    const url = $('url-input').value.trim();
    if (!isHttp(url)) {
      flash('请输入 http(s) 图片地址。', 'bad');
      return;
    }
    await saveWallpaper({ mode: 'url', url, title: '' });
    flash('已应用自定义壁纸。');
  });

  $('upload-input').addEventListener('change', async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      flash('请选择图片文件。', 'bad');
      return;
    }
    if (file.size > UPLOAD_MAX) {
      flash('图片超过 15 MB，请压缩后再上传。', 'bad');
      return;
    }
    try {
      const dataUrl = await readAsDataUrl(file);
      await chrome.storage.local.set({ [UPLOAD_KEY]: dataUrl });
      current = { ...current, upload: dataUrl };
      await saveWallpaper({ mode: 'upload', title: file.name });
      flash('已上传并应用。');
    } catch (error) {
      flash(error.message, 'bad');
    }
  });

  $('upload-clear').addEventListener('click', async () => {
    await chrome.storage.local.remove(UPLOAD_KEY);
    current = { ...current, upload: null };
    if (current.settings.mode === 'upload') await saveWallpaper({ mode: 'off' });
    else renderWallpaper();
    flash('已清除本地上传的图片。');
  });

  $('interval').addEventListener('change', async (event) => {
    await saveWallpaper({ interval: event.target.value });
    flash('轮播间隔已保存。');
  });

  let dimTimer;
  $('dim').addEventListener('input', (event) => {
    const value = Number(event.target.value);
    $('dim-value').value = value.toFixed(2);
    clearTimeout(dimTimer);
    dimTimer = setTimeout(() => void saveWallpaper({ dim: value }), 250);
  });

  let blurTimer;
  $('blur').addEventListener('input', (event) => {
    const value = Number(event.target.value);
    $('blur-value').value = String(value);
    clearTimeout(blurTimer);
    blurTimer = setTimeout(() => void saveWallpaper({ blur: value }), 250);
  });

  $('wallhaven-search').addEventListener('click', () => void runWallhavenSearch());

  $('sky-fixed').addEventListener('change', (event) => {
    void saveSky({ fixed: event.target.checked });
  });
  $('sky-time').addEventListener('change', (event) => {
    void saveSky({ time: event.target.value });
  });

  for (const key of Object.keys(UI_DEFAULTS)) {
    $(`ui-${key}-color`).addEventListener('input', (event) => {
      void saveInterface(key, { color: event.target.value });
    });
    $(`ui-${key}-text`).addEventListener('input', (event) => {
      void saveInterface(key, { text: event.target.value });
    });
    $(`ui-${key}-alpha`).addEventListener('input', (event) => {
      const value = Number(event.target.value);
      $(`ui-${key}-alpha-value`).value = value.toFixed(2);
      void saveInterface(key, { alpha: value });
    });
  }

  $('ui-composer-border').addEventListener('input', (event) => {
    void saveInterface('composer', { border: event.target.value });
  });

  let layoutTimer = 0;
  const saveLayoutSoon = (key, event) => {
    const value = Number(event.target.value);
    if (!Number.isFinite(value)) return;
    clearTimeout(layoutTimer);
    layoutTimer = setTimeout(() => void saveLayout({ [key]: value }), 200);
  };
  $('chat-width').addEventListener('input', (event) => saveLayoutSoon('chatWidth', event));
  $('card-width').addEventListener('input', (event) => saveLayoutSoon('cardWidth', event));
  $('composer-width').addEventListener('input', (event) => saveLayoutSoon('composerWidth', event));
  $('message-width').addEventListener('input', (event) => saveLayoutSoon('messageWidth', event));

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local' || !(changes[WALLPAPER_KEY] || changes[UPLOAD_KEY])) return;
    void readWallpaper().then((next) => {
      current = next;
      renderWallpaper();
    });
  });
}

async function refreshBing() {
  const button = $('bing-refresh');
  button.disabled = true;
  try {
    const daily = await fetchBingDaily();
    await saveWallpaper({ daily });
    flash('已获取今日必应壁纸。');
  } catch (error) {
    flash(error.message, 'bad');
  } finally {
    button.disabled = false;
  }
}

async function runWallhavenSearch() {
  const button = $('wallhaven-search');
  const grid = $('wallhaven-results');
  button.disabled = true;
  grid.replaceChildren(el('p', { class: 'muted small', text: '正在搜索…' }));
  try {
    const results = await searchWallhaven($('wallhaven-query').value.trim(), $('wallhaven-sort').value);
    grid.replaceChildren();
    if (!results.length) {
      grid.append(el('p', { class: 'muted small', text: '没有找到图片。' }));
      return;
    }
    for (const item of results) {
      grid.append(imageTile(
        item,
        () => void saveWallpaper({ mode: 'url', url: item.full, title: item.title }).then(() => flash('已设为当前壁纸。')),
        () => void saveWallpaper((s) => ({ favorites: [...s.favorites, { ...item }] })).then(() => flash('已加入收藏。'))
      ));
    }
  } catch (error) {
    grid.replaceChildren(el('p', { class: 'small status-bad', text: error.message }));
  } finally {
    button.disabled = false;
  }
}

function readAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('读取图片失败。'));
    reader.readAsDataURL(file);
  });
}

// ---------------------------------------------------------------------------
// init
// ---------------------------------------------------------------------------
async function init() {
  current = await readWallpaper();
  renderWallpaper();
  bindEvents();
  await loadInterface();
  await loadSky();
  await loadLayout();
  await loadQuota(false);
  await loadProjects(false);
}

function normalizeLayout(value) {
  const source = value && typeof value === 'object' ? value : {};
  const storedComposer = Number(source.composerWidth);
  return {
    chatWidth: Math.min(1600, Math.max(480, Number(source.chatWidth) || 1020)),
    cardWidth: Math.min(1600, Math.max(600, Number(source.cardWidth) || 960)),
    composerWidth: Number.isFinite(storedComposer) ? Math.min(1600, Math.max(0, storedComposer)) : 600,
    messageWidth: Math.min(100, Math.max(40, Number(source.messageWidth) || 100)),
  };
}

async function loadLayout() {
  const stored = await chrome.storage.local.get(LAYOUT_KEY);
  const settings = normalizeLayout(stored[LAYOUT_KEY]);
  $('chat-width').value = String(settings.chatWidth);
  $('card-width').value = String(settings.cardWidth);
  $('composer-width').value = String(settings.composerWidth);
  $('message-width').value = String(settings.messageWidth);
}

async function saveLayout(patch) {
  const stored = await chrome.storage.local.get(LAYOUT_KEY);
  await chrome.storage.local.set({ [LAYOUT_KEY]: { ...normalizeLayout(stored[LAYOUT_KEY]), ...patch } });
}

function normalizeSky(value) {
  const source = value && typeof value === 'object' ? value : {};
  return {
    fixed: source.fixed !== false,
    time: /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(source.time || '') ? source.time : '12:00',
  };
}

async function loadSky() {
  const stored = await chrome.storage.local.get(SKY_KEY);
  const settings = normalizeSky(stored[SKY_KEY]);
  $('sky-fixed').checked = settings.fixed;
  $('sky-time').value = settings.time;
}

async function saveSky(patch) {
  const stored = await chrome.storage.local.get(SKY_KEY);
  await chrome.storage.local.set({ [SKY_KEY]: { ...normalizeSky(stored[SKY_KEY]), ...patch } });
}

function normalizeInterface(value) {
  const source = value && typeof value === 'object' ? value : {};
  // Older builds stored a single "bubble" entry; treat it as the assistant bubble.
  const raw = { ...source };
  if (!raw.bubbleAssistant && raw.bubble) raw.bubbleAssistant = raw.bubble;
  const result = {};
  for (const [key, fallback] of Object.entries(UI_DEFAULTS)) {
    const entry = raw[key] && typeof raw[key] === 'object' ? raw[key] : {};
    result[key] = {
      color: /^#[0-9a-f]{6}$/i.test(entry.color || '') ? entry.color : fallback.color,
      alpha: Number.isFinite(Number(entry.alpha)) ? Math.min(1, Math.max(0, Number(entry.alpha))) : fallback.alpha,
      text: /^#[0-9a-f]{6}$/i.test(entry.text || '') ? entry.text : fallback.text,
    };
    if (key === 'composer') result[key].border = /^#[0-9a-f]{6}$/i.test(entry.border || '') ? entry.border : fallback.border;
  }
  return result;
}

async function loadInterface() {
  const stored = await chrome.storage.local.get(INTERFACE_KEY);
  const settings = normalizeInterface(stored[INTERFACE_KEY]);
  for (const key of Object.keys(UI_DEFAULTS)) {
    $(`ui-${key}-color`).value = settings[key].color;
    $(`ui-${key}-text`).value = settings[key].text || UI_DEFAULTS[key].text || '#0f1115';
    if (key === 'composer') $('ui-composer-border').value = settings[key].border || UI_DEFAULTS.composer.border;
    $(`ui-${key}-alpha`).value = String(settings[key].alpha);
    $(`ui-${key}-alpha-value`).value = settings[key].alpha.toFixed(2);
  }
}

async function saveInterface(key, patch) {
  const stored = await chrome.storage.local.get(INTERFACE_KEY);
  const next = normalizeInterface(stored[INTERFACE_KEY]);
  next[key] = { ...next[key], ...patch };
  await chrome.storage.local.set({ [INTERFACE_KEY]: next });
}

void init();
