// Paints the chosen wallpaper behind hark.com (see src/shared/wallpaper.js; settings come from the manager page).
// Plain script, copied as-is into the extension: it only reads chrome.storage.local, never sends messages.
(() => {
  const KEY = 'hark-switch.wallpaper';
  const UPLOAD = 'hark-switch.wallpaper-upload';
  const LAYER = 'hark-switch-wallpaper';
  const SLIDE = 'hark-switch-wallpaper-slide';
  const FADE_MS = 400;
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
  // 'load' rotation keeps one pick for the life of this page, even when other settings change.
  const pageRandom = Math.random();
  let shown = { url: null, color: null, dim: 0, blur: 0 };
  let token = 0;
  let timer = 0;

  // Same rules as rotationIndex / wallpaperImage in src/shared/wallpaper.js.
  function rotationIndex(count, interval, now) {
    if (!(count > 0)) return -1;
    if (interval === 'load') return Math.min(count - 1, Math.floor(pageRandom * count));
    const offset = new Date(now).getTimezoneOffset() * 60000;
    const bucket = interval === 'hour' ? Math.floor(now / 3600000) : Math.floor((now - offset) / 86400000);
    return ((bucket % count) + count) % count;
  }

  function colorOf(settings) {
    const s = settings && typeof settings === 'object' ? settings : {};
    return s.mode === 'color' && /^#[0-9a-f]{6}$/i.test(s.color || '') ? s.color : null;
  }

  function image(settings, upload, now) {
    const s = settings && typeof settings === 'object' ? settings : {};
    if (s.mode === 'bing-daily') return s.daily && typeof s.daily.url === 'string' ? s.daily.url : null;
    if (s.mode === 'url') return /^https?:\/\//.test(s.url || '') ? s.url : null;
    if (s.mode === 'upload') return typeof upload === 'string' && upload.startsWith('data:image/') ? upload : null;
    if (s.mode === 'rotate') {
      const list = Array.isArray(s.favorites) ? s.favorites.filter((item) => item && /^https:\/\//.test(item.full || '')) : [];
      const pick = list[rotationIndex(list.length, s.interval || 'day', now)];
      return pick ? pick.full : null;
    }
    return null;
  }

  // Next moment an hourly or daily rotation changes picture.
  function nextTurn(settings, now) {
    if (settings?.mode !== 'rotate') return 0;
    if (settings.interval === 'hour') return 3600000 - (now % 3600000) + 500;
    if (settings.interval === 'load') return 0;
    const midnight = new Date(now);
    midnight.setHours(24, 0, 0, 500);
    return midnight.getTime() - now;
  }

  function styleSlide(slide) {
    const blur = shown.blur;
    slide.style.filter = blur ? `blur(${blur}px)` : '';
    // Blur pulls in transparent edges; overscan by twice the radius so the borders stay filled.
    slide.style.inset = blur ? `-${blur * 2}px` : '0';
  }

  function paint() {
    if (!document.body) return;
    let layer = document.getElementById(LAYER);
    if (!shown.url && !shown.color) {
      layer?.remove();
      document.querySelectorAll('canvas[data-hark-switch-wallpaper-hide]').forEach((canvas) => canvas.removeAttribute('data-hark-switch-wallpaper-hide'));
      document.documentElement.removeAttribute('data-hark-switch-wallpaper');
      return;
    }
    if (!layer) {
      layer = document.createElement('div');
      layer.id = LAYER;
      layer.setAttribute('aria-hidden', 'true');
      document.body.prepend(layer);
    }
    document.documentElement.setAttribute('data-hark-switch-wallpaper', '');
    layer.style.setProperty('--hark-switch-wallpaper-dim', String(shown.dim));
    const key = shown.color ? 'color:' + shown.color : shown.url.length + ':' + shown.url.slice(-64);
    const top = layer.lastElementChild;
    if (top?.dataset.key === key) {
      layer.querySelectorAll('.' + SLIDE).forEach(styleSlide);
    } else {
      // New picture (or colour): fade it in over the old one, then drop the old one.
      const slide = document.createElement('div');
      slide.className = SLIDE;
      slide.dataset.key = key;
      if (shown.color) {
        slide.style.backgroundImage = 'none';
        slide.style.backgroundColor = shown.color;
      } else {
        slide.style.backgroundImage = `url(${JSON.stringify(shown.url)})`;
        slide.style.backgroundColor = '';
      }
      styleSlide(slide);
      const old = [...layer.children];
      if (!old.length || reduceMotion.matches) {
        old.forEach((node) => node.remove());
        layer.append(slide);
      } else {
        slide.style.opacity = '0';
        layer.append(slide);
        requestAnimationFrame(() => requestAnimationFrame(() => { slide.style.opacity = '1'; }));
        setTimeout(() => old.forEach((node) => node.remove()), FADE_MS + 50);
      }
    }
    // Hark draws its backdrop on a full-window canvas; hide it so the wallpaper shows through.
    const width = innerWidth, height = innerHeight;
    document.querySelectorAll('canvas:not([data-hark-switch-wallpaper-hide])').forEach((canvas) => {
      const box = canvas.getBoundingClientRect();
      if (box.width >= width * 0.8 && box.height >= height * 0.8) canvas.setAttribute('data-hark-switch-wallpaper-hide', '');
    });
  }

  let queued = false;
  const schedule = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; paint(); });
  };

  async function load() {
    const mine = ++token;
    clearTimeout(timer);
    let stored = {};
    try { stored = await chrome.storage.local.get([KEY, UPLOAD]); } catch { return; }
    const settings = { mode: 'color', color: '#ffffff', ...(stored[KEY] || {}) };
    const now = Date.now();
    const url = image(settings, stored[UPLOAD], now);
    const look = {
      url,
      color: colorOf(settings),
      dim: Math.min(0.7, Math.max(0, Number(settings.dim) || 0)),
      blur: Math.min(20, Math.max(0, Math.round(Number(settings.blur) || 0))),
    };
    const wait = nextTurn(settings, now);
    if (wait) timer = setTimeout(load, wait);
    const apply = (loaded) => {
      if (mine !== token) return;
      if (!loaded) {
        // A picture that will not load keeps what is on screen (or Hark's own background) instead of going blank.
        document.documentElement.setAttribute('data-hark-switch-wallpaper-error', '');
        if (shown.url || shown.color) { shown = { ...look, url: shown.url, color: shown.color }; schedule(); }
        return;
      }
      document.documentElement.removeAttribute('data-hark-switch-wallpaper-error');
      shown = look;
      schedule();
    };
    if (!url) return apply(true);
    // Preload (data: URLs too, which can be large) so the swap is one clean fade instead of a blank flash.
    const probe = new Image();
    probe.onload = () => apply(true);
    probe.onerror = () => apply(false);
    probe.src = url;
  }

  new MutationObserver(() => { if (shown.url || shown.color) schedule(); }).observe(document.documentElement, { childList: true, subtree: true });
  addEventListener('resize', () => { if (shown.url || shown.color) schedule(); });
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && (changes[KEY] || changes[UPLOAD])) void load();
  });
  void load();
})();
