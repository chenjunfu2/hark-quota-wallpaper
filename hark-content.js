// Content fix, independent of the quota widget:
// - keep fenced code blocks on one line per source line (with a visible horizontal scrollbar);
// - widen the summary card: 840px on lists, 960px on a project page;
// - let the user give the sidebar, message bubbles and cards their own background colour.
// Width changes are scoped to the card classes only. Matching layout ancestors (e.g. via
// :has(pre)) pushes Hark's sidebar and message column out of place.
(() => {
  const CODE_SELECTOR = 'pre, [class*="whitespace-pre"], [class*="break-all"]';
  const INTERFACE_KEY = 'hark-switch.interface';
  const touched = new Map();
  const UI_DEFAULTS = {
    sidebar: { color: '#0f172a', alpha: 0.55, text: '' },
    // Bubbles are transparent on Hark by default; only paint them when the user raises alpha.
    bubbleUser: { color: '#334155', alpha: 0, text: '' },
    bubbleAssistant: { color: '#334155', alpha: 0, text: '' },
    card: { color: '#1e293b', alpha: 0.75, text: '' },
    cardPreview: { color: '#1e293b', alpha: 0, text: '' },
    cardClosed: { color: '#1e293b', alpha: 0, text: '' },
    composer: { color: '#1e293b', alpha: 0, text: '', border: '' },
  };
  // Hark marks the user's own message rows with this class; assistant rows lack it.
  const USER_ROW_SELECTOR = '._1rkfhlb7';
  const BUBBLE_KEYS = new Set(['bubbleUser', 'bubbleAssistant', 'cardPreview', 'cardClosed', 'composer']);

  // Injected late (after Hark's own stylesheets) so same-specificity !important rules win.
  // Hark hides scrollbars globally, which made overflowing code look cropped.
  const injected = document.createElement('style');
  injected.textContent = `
    :root {
      --hark-sidebar-bg: rgba(15, 23, 42, 0.55);
      --hark-sidebar-text: inherit;
      --hark-bubbleUser-bg: rgba(51, 65, 85, 0);
      --hark-bubbleUser-text: inherit;
      --hark-bubbleAssistant-bg: rgba(51, 65, 85, 0);
      --hark-bubbleAssistant-text: inherit;
      --hark-card-bg: rgba(30, 41, 59, 0.75);
      --hark-card-text: inherit;
      --hark-cardPreview-bg: rgba(30, 41, 59, 0);
      --hark-cardPreview-text: inherit;
      --hark-cardClosed-bg: rgba(30, 41, 59, 0);
      --hark-cardClosed-text: inherit;
      --hark-composer-bg: rgba(30, 41, 59, 0);
      --hark-composer-text: inherit;
      --hark-composer-border: inherit;
    }
    pre, [class*="whitespace-pre"] {
      overflow-x: auto !important;
      scrollbar-width: thin !important;
      scrollbar-color: rgba(148, 163, 184, 0.55) transparent !important;
    }
    pre::-webkit-scrollbar, [class*="whitespace-pre"]::-webkit-scrollbar {
      height: 8px !important;
      display: block !important;
    }
    pre::-webkit-scrollbar-thumb, [class*="whitespace-pre"]::-webkit-scrollbar-thumb {
      background: rgba(148, 163, 184, 0.55) !important;
      border-radius: 4px !important;
    }
    pre::-webkit-scrollbar-track, [class*="whitespace-pre"]::-webkit-scrollbar-track {
      background: transparent !important;
    }
    /* Card width only; never the layout wrappers. Always centred. */
    :is(._1v8i1ba8, ._1v8i1baa) {
      max-width: min(840px, 92vw) !important;
      margin-left: auto !important;
      margin-right: auto !important;
      background: var(--hark-card-bg) !important;
      color: var(--hark-card-text) !important;
    }
    html[data-hark-project] :is(._1v8i1ba8, ._1v8i1baa) {
      max-width: min(var(--hark-card-width, 960px), 92vw) !important;
    }
    /* Chat column: Hark wraps it in a fixed-width stack, so max-width on the column alone has no
       effect (100% still means the narrow wrapper). Release the whole stack to the viewport, then
       size the column and let its parent centre it. */
    div:has([data-testid="chat-column"]) {
      width: 100vw !important;
      max-width: none !important;
    }
    [data-testid="chat-column"] {
      flex: 0 0 auto !important;
      width: min(var(--hark-chat-width, 960px), 100vw) !important;
      max-width: none !important;
      margin-left: auto !important;
      margin-right: auto !important;
    }
    .jpeo2sh {
      width: min(var(--hark-chat-width, 960px), 100vw) !important;
    }
    /* Composer / send box: recolour its rounded fill and 1px stroke. */
    html[data-hark-composer-bg] [data-composer-glass] [data-continuous-fill] {
      background: var(--hark-composer-bg) !important;
    }
    html[data-hark-composer-border] [data-composer-glass] [data-continuous-stroke] {
      background: var(--hark-composer-border) !important;
    }
    [data-testid="chat-input"] {
      color: var(--hark-composer-text) !important;
    }
    [data-composer-placeholder] [class] {
      color: var(--hark-composer-text) !important;
      opacity: 0.6 !important;
    }
    [data-testid="projects-column"] {
      background: var(--hark-sidebar-bg) !important;
      color: var(--hark-sidebar-text) !important;
    }
    [data-testid="projects-column"] :is(div, span, button, p, a) {
      color: var(--hark-sidebar-text) !important;
    }
    [data-testid="message-bubble"] {
      color: var(--hark-bubbleAssistant-text) !important;
      border-radius: 18px !important;
      overflow: hidden !important;
    }
    [data-testid="message-bubble"] :is(p, li, h1, h2, h3, h4, strong, em, a) {
      color: var(--hark-bubbleAssistant-text) !important;
    }
    [data-testid="message-bubble"] [data-testid="message-text"] > span {
      color: var(--hark-bubbleAssistant-text) !important;
    }
    ._1rkfhlb7 [data-testid="message-bubble"],
    ._1rkfhlb7 [data-testid="message-bubble"] :is(p, li, h1, h2, h3, h4, strong, em, a),
    ._1rkfhlb7 [data-testid="message-bubble"] [data-testid="message-text"] > span {
      color: var(--hark-bubbleUser-text) !important;
    }
    /* Bubbles paint their own rounded surface through [data-continuous-fill]; recolour that layer
       directly. Assistant rule excludes the user's own row so the two palettes stay independent. */
    html[data-hark-bubbleAssistant-bg] [data-testid="message-bubble"]:not(._1rkfhlb7 *) [data-continuous-fill] {
      background: var(--hark-bubbleAssistant-bg) !important;
    }
    html[data-hark-bubbleUser-bg] ._1rkfhlb7 [data-testid="message-bubble"] [data-continuous-fill] {
      background: var(--hark-bubbleUser-bg) !important;
    }
    /* Closed summary cards ("打开摘要" preview) are separate from the opened detail card. */
    html[data-hark-cardPreview-bg] [data-testid="summary-card"] [data-continuous-fill] {
      background: var(--hark-cardPreview-bg) !important;
    }
    [data-testid="summary-card"] {
      color: var(--hark-cardPreview-text) !important;
    }
    [data-testid="summary-card"] :is(p, span, h1, h2, h3, h4, strong, em, a) {
      color: var(--hark-cardPreview-text) !important;
    }
    /* "Closed" cards (project list entries). */
    html[data-hark-cardClosed-bg] [data-project-id] {
      background: var(--hark-cardClosed-bg) !important;
      border-radius: 10px !important;
    }
    [data-project-id] {
      color: var(--hark-cardClosed-text) !important;
    }
    [data-project-id] :is(button, span, div) {
      color: var(--hark-cardClosed-text) !important;
    }
    /* Compact sidebar, matching the reference DeepSeek layout. */
    [data-testid="projects-column"] {
      font-size: 13px !important;
    }
    [data-testid="projects-column"] :is(button, span, div) {
      font-size: 13px !important;
    }
    [data-project-id] {
      min-height: 30px !important;
      padding-top: 0 !important;
      padding-bottom: 0 !important;
    }
    [data-project-id] button {
      display: flex !important;
      align-items: center !important;
      min-height: 30px !important;
      padding-top: 0 !important;
      padding-bottom: 0 !important;
      line-height: 1.4 !important;
    }
    [data-project-id] span {
      line-height: 1.4 !important;
    }
    :is(._1v8i1ba8, ._1v8i1baa) :is(p, span, li, h1, h2, h3, h4, strong, em, a) {
      color: var(--hark-card-text) !important;
    }
  `;
  (document.head || document.documentElement).append(injected);

  function hexToRgba(hex, alpha) {
    const value = String(hex).replace('#', '');
    if (!/^[0-9a-f]{6}$/i.test(value)) return `rgba(15, 23, 42, ${alpha})`;
    const r = parseInt(value.slice(0, 2), 16);
    const g = parseInt(value.slice(2, 4), 16);
    const b = parseInt(value.slice(4, 6), 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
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
      if (key === 'composer') result[key].border = /^#[0-9a-f]{6}$/i.test(entry.border || '') ? entry.border : '';
    }
    return result;
  }

  function applyInterface(value) {
    const settings = normalizeInterface(value);
    currentInterface = settings;
    const root = document.documentElement;
    for (const key of Object.keys(settings)) {
      if (BUBBLE_KEYS.has(key) && settings[key].alpha <= 0) {
        root.removeAttribute(`data-hark-${key}-bg`);
        root.style.removeProperty(`--hark-${key}-bg`);
      } else {
        root.style.setProperty(`--hark-${key}-bg`, hexToRgba(settings[key].color, settings[key].alpha));
        if (BUBBLE_KEYS.has(key)) root.setAttribute(`data-hark-${key}-bg`, '');
      }
      if (settings[key].text) root.style.setProperty(`--hark-${key}-text`, settings[key].text);
      else root.style.removeProperty(`--hark-${key}-text`);
    }
    const composerBorder = settings.composer.border;
    if (composerBorder) {
      root.style.setProperty('--hark-composer-border', composerBorder);
      root.setAttribute('data-hark-composer-border', '');
    } else {
      root.style.removeProperty('--hark-composer-border');
      root.removeAttribute('data-hark-composer-border');
    }
    scan();
  }

  chrome.storage.local.get(INTERFACE_KEY).then((stored) => applyInterface(stored[INTERFACE_KEY])).catch(() => applyInterface(undefined));
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes[INTERFACE_KEY]) applyInterface(changes[INTERFACE_KEY].newValue);
  });

  const LAYOUT_KEY = 'hark-switch.layout';
  function applyLayout(value) {
    const source = value && typeof value === 'object' ? value : {};
    const chatWidth = Math.min(1600, Math.max(480, Number(source.chatWidth) || 960));
    const cardWidth = Math.min(1600, Math.max(600, Number(source.cardWidth) || 960));
    const root = document.documentElement;
    root.style.setProperty('--hark-chat-width', chatWidth + 'px');
    root.style.setProperty('--hark-card-width', cardWidth + 'px');
  }
  chrome.storage.local.get(LAYOUT_KEY).then((stored) => applyLayout(stored[LAYOUT_KEY])).catch(() => applyLayout(undefined));
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes[LAYOUT_KEY]) applyLayout(changes[LAYOUT_KEY].newValue);
  });

  // Hark animates its sky/background with the real clock. The MAIN-world observer hooks window.hark
  // and keeps the scene at a fixed hour when this is enabled.
  const SKY_KEY = 'hark-switch.sky';
  function applySky(value) {
    const settings = value && typeof value === 'object' ? value : {};
    const fixed = settings.fixed !== false;
    const time = /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(settings.time || '') ? settings.time : '12:00';
    document.dispatchEvent(new CustomEvent('hark-sky-settings', { detail: JSON.stringify({ fixed, time }) }));
  }
  chrome.storage.local.get(SKY_KEY).then((stored) => applySky(stored[SKY_KEY])).catch(() => applySky(undefined));
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes[SKY_KEY]) applySky(changes[SKY_KEY].newValue);
  });

  function remember(element, property) {
    let record = touched.get(element);
    if (!record) {
      record = {};
      touched.set(element, record);
    }
    if (!(property in record)) record[property] = element.style.getPropertyValue(property);
  }

  function force(element, property, value) {
    remember(element, property);
    element.style.setProperty(property, value, 'important');
  }

  function isCodeBlock(element) {
    if (element.tagName === 'PRE') return true;
    const className = typeof element.className === 'string' ? element.className : '';
    if (/whitespace-pre|break-all/.test(className)) return true;
    const style = getComputedStyle(element);
    return style.whiteSpace.includes('pre') && (element.textContent || '').includes('\n');
  }

  function fix(element) {
    force(element, 'white-space', 'pre');
    force(element, 'overflow-wrap', 'normal');
    force(element, 'word-break', 'normal');
    force(element, 'overflow-x', 'auto');
    element.querySelectorAll('code, span').forEach((node) => {
      force(node, 'white-space', 'pre');
      force(node, 'word-break', 'normal');
    });
  }

  function syncRoute() {
    const project = typeof location !== 'undefined' && location.pathname.startsWith('/project/');
    document.documentElement?.toggleAttribute('data-hark-project', project);
  }

  let timer = 0;
  let currentInterface = null;

  function applyTextColors() {
    if (!currentInterface) return;
    const assistant = currentInterface.bubbleAssistant.text;
    const user = currentInterface.bubbleUser.text;
    document.querySelectorAll('[data-testid="message-bubble"] :is(p, li, h1, h2, h3, h4, strong, em, a), [data-testid="message-bubble"] [data-testid="message-text"] > span').forEach((element) => {
      const color = element.closest('._1rkfhlb7') ? user : assistant;
      if (color) element.style.setProperty('color', color, 'important');
      else element.style.removeProperty('color');
    });
  }

  function scan() {
    syncRoute();
    document.querySelectorAll(CODE_SELECTOR).forEach((element) => {
      if (isCodeBlock(element)) fix(element);
    });
    applyTextColors();
  }

  function schedule() {
    if (timer) return;
    timer = setTimeout(() => {
      timer = 0;
      scan();
    }, 400);
  }

  new MutationObserver(schedule).observe(document.documentElement, { childList: true, subtree: true });
  scan();
  document.documentElement?.setAttribute('data-hark-content', '1');
  console.info('[Hark 额度与壁纸] content fix active');
})();
