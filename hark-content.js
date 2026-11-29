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
      --hark-shape-radius: 36.688px;
    }
    /* Rounded surfaces are painted by [data-continuous-fill] with a clip-path: path(...) written for
       the size at generation time. Hark rewrites whole style attributes on mount, which drops an
       inline override and brings that stale path back (way-too-round corners, slivers at the card
       corners). A stylesheet rule with !important survives that, and stays size-relative. */
    [data-testid="summary-reader"] [data-continuous-fill],
    [data-testid="message-list"] [data-continuous-fill],
    [data-testid="message-bubble"] [data-continuous-fill],
    [data-testid="summary-card"] [data-continuous-fill] {
      clip-path: inset(0 round var(--hark-shape-radius, 36.688px)) !important;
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
      max-width: none !important;
      width: 100% !important;
      margin-left: auto !important;
      margin-right: auto !important;
      background: var(--hark-card-bg) !important;
      color: var(--hark-card-text) !important;
    }
    /* The opened card is clipped by its reader container: Hark sizes [data-testid="summary-reader"]
       to ~720px and paints the rounded surface through a sibling [data-continuous-fill] whose
       clip-path is a fixed path for that 720px box. Resizing only the inner content div therefore
       left the old 720px surface behind (the white margins). Widen the reader here; applyFillShapes()
       rebuilds the surface with a size-relative inset. */
    [data-testid="summary-reader"] {
      width: min(var(--hark-card-width, 960px), 92vw) !important;
      max-width: min(var(--hark-card-width, 960px), 92vw) !important;
      min-width: 0 !important;
      margin-left: auto !important;
      margin-right: auto !important;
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

  // Hark pins the message column inside a fixed-width layout stack, and the wrapper class names are
  // hashed (they change between Hark releases), so a stylesheet selector is unreliable. Instead the
  // stack is discovered at runtime: from a message bubble and from the composer, walk up until the
  // ancestor that also contains the sidebar, and give that shared stack the requested width.
  function setImportant(element, property, value) {
    if (element.style.getPropertyValue(property) === value && element.style.getPropertyPriority(property) === 'important') return;
    element.style.setProperty(property, value, 'important');
  }

  function probeRoots() {
    const sidebar = document.querySelector('[data-testid="projects-column"]');
    const outside = (node) => node && (!sidebar || !sidebar.contains(node));
    // The send box is the one anchor that always exists; its chain already covers the whole column.
    // Probing a message instead would make its row part of the "column stack" and stop it from being
    // stretched later on (that is what kept the message blocks at their old width).
    const input = chatInput();
    const glass = composeGlass();
    const start = glass ? glass.parentElement : input && (composerRow(input) || input.parentElement);
    return outside(start) ? [start] : [];
  }

  function composeGlass() {
    return document.querySelector('[data-composer-glass]');
  }

  function chatInput() {
    return (
      document.querySelector('[data-testid="chat-input"]') ||
      document.querySelector('textarea') ||
      document.querySelector('[contenteditable="true"]')
    );
  }

  // The row that carries the send box: it holds the buttons and no message list.
  function composerRow(anchor) {
    let element = anchor.parentElement;
    for (let depth = 0; element && depth < 5; depth += 1) {
      if (element.querySelector('button, [role="button"]') && !element.querySelector('[data-testid="message-list"]')) return element;
      element = element.parentElement;
    }
    return null;
  }

  // Sizes the send box. The pill ring ([data-composer-glass]) may be absent, in which case the input
  // itself anchors the row; the row is the first ancestor that holds the buttons and no message.
  // 0 means "follow the chat column width".
  function applyComposerWidth(width, columnWidth) {
    const glass = composeGlass();
    const input = chatInput();
    const anchor = glass || input;
    if (!anchor) return;
    const target = Math.round(width > 0 ? Math.min(width, columnWidth) : columnWidth);
    const row = composerRow(anchor);
    const host = row || anchor;
    setImportant(host, 'width', target + 'px');
    setImportant(host, 'max-width', '100%');
    setImportant(host, 'margin-left', 'auto');
    setImportant(host, 'margin-right', 'auto');
    // A flex-grow row would ignore `width`; the basis is what decides its size.
    const parent = host.parentElement ? getComputedStyle(host.parentElement) : null;
    if (parent && parent.display.includes('flex') && (parent.flexDirection || 'row').startsWith('row')) {
      setImportant(host, 'flex', `0 0 ${target}px`);
    }
    if (!glass || !row) return;
    // The ring now follows the row instead of dictating it.
    setImportant(glass, 'width', '100%');
    glass.style.removeProperty('margin-left');
    glass.style.removeProperty('margin-right');
  }

  // Every rounded surface is painted by [data-continuous-fill] with clip-path: path("M 36.688 0 …"),
  // i.e. a path drawn for the box size at generation time. Hark does not always regenerate it when
  // the width changes through CSS, so the paint stays at the old size while the text reflows to the
  // new one (the "text wider than its bubble" look). The path's first coordinate is the corner
  // radius, so it is read once and reused to build a size-relative inset instead.
  let shapeRadius = 0;
  function fillRadius(fill) {
    const style = fill.getAttribute('style') || '';
    const match = /path\(\s*"?M\s+([\d.]+)/i.exec(style);
    const parsed = match ? Number(match[1]) : NaN;
    return Number.isFinite(parsed) && parsed > 0 && parsed <= 120 ? parsed : 0;
  }

  function applyFillShapes() {
    const fills = [];
    const reader = document.querySelector('[data-testid="summary-reader"] [data-continuous-fill]');
    if (reader) fills.push(reader);
    for (const block of messageBlocks()) {
      for (const child of block.children) {
        if (child.getAttribute('data-continuous-fill') !== null) {
          fills.push(child);
          break;
        }
      }
    }
    if (!fills.length) return;
    if (!shapeRadius) {
      for (const fill of fills) {
        const radius = fillRadius(fill);
        if (radius) {
          shapeRadius = radius;
          break;
        }
      }
    }
    if (shapeRadius) document.documentElement.style.setProperty('--hark-shape-radius', shapeRadius + 'px');
    // Drop inline overrides written by older builds; the stylesheet rule replaces them.
    for (const fill of fills) {
      if (fill.style.getPropertyValue('clip-path').startsWith('inset(')) fill.style.removeProperty('clip-path');
    }
  }

  // Bubbles and summary cards shrink to their content in Hark. A plain percentage on them would
  // resolve against that shrunken row, and a fixed px width would overhang a row that stayed narrow
  // (that overflowed the page and clipped the text). So the rows around each message are stretched to
  // 100% of the (already widened) message list first, and only then does the bubble take its share.
  // Hark does not expose test ids for bubbles or summary cards ("message-bubble" / "summary-card"
  // are gone), but every rounded surface is painted by a [data-continuous-fill] span whose parent is
  // the block itself. That is the structure-independent anchor used here.
  function messageBlocks() {
    const list = document.querySelector('[data-testid="message-list"]');
    const sidebar = document.querySelector('[data-testid="projects-column"]');
    const input = document.querySelector('[data-testid="chat-input"]');
    const blocks = [];
    document.querySelectorAll('[data-continuous-fill]').forEach((fill) => {
      const block = fill.parentElement;
      if (!block || block === list || blocks.includes(block)) return;
      if (sidebar && sidebar.contains(block)) return;
      // The send box paints through the same layer; it has its own width setting.
      if (input && block.contains(input)) return;
      // The opened card is sized by its reader container instead.
      if (block.getAttribute('data-testid') === 'summary-reader') return;
      // Keep only the outermost block: a card inside a bubble follows the bubble.
      if (blocks.some((outer) => outer.contains(block))) return;
      blocks.push(block);
    });
    return blocks;
  }

  function applyMessageWidth(percent) {
    const share = Math.min(100, Math.max(40, percent || 100));
    const list = document.querySelector('[data-testid="message-list"]');
    if (list) {
      setImportant(list, 'width', '100%');
      setImportant(list, 'max-width', 'none');
      setImportant(list, 'min-width', '0');
    }
    const items = [];
    for (const block of messageBlocks()) {
      setImportant(block, 'max-width', 'none');
      setImportant(block, 'box-sizing', 'border-box');
      // Fill every wrapper between the block and the message list. No depth cap: a single wrapper
      // left at its natural width caps the whole chain (Hark pads one of them by 128px per side).
      let node = block.parentElement;
      while (node && node !== list) {
        setImportant(node, 'width', '100%');
        setImportant(node, 'max-width', 'none');
        setImportant(node, 'min-width', '0');
        node = node.parentElement;
      }
      if (block.parentElement) items.push({ block, host: block.parentElement });
    }
    if (!items.length) return;
    // Measure every host after the stretch, then write once. The host is already 100% of its own
    // parent, so its measured width is the real usable width (column 1020 → usable 764/988).
    // Deriving the width from the column instead overhung the container and clipped the right edge.
    const hosts = new Set(items.map((item) => item.host));
    const widths = new Map();
    for (const host of hosts) widths.set(host, host.getBoundingClientRect().width);
    for (const { block, host } of items) {
      const available = widths.get(host) || 0;
      if (!available) continue;
      const target = Math.round((available * share) / 100);
      // A flex-grow item ignores `width`; the basis is what actually decides its size.
      const parentStyle = getComputedStyle(host);
      if (parentStyle.display.includes('flex') && (parentStyle.flexDirection || 'row').startsWith('row')) {
        setImportant(block, 'flex', `0 0 ${target}px`);
      }
      setImportant(block, 'width', target + 'px');
    }
  }

  function applyColumnWidth(px) {
    const viewport = document.documentElement.clientWidth || window.innerWidth || 0;
    if (!viewport) return;
    const width = Math.round(Math.min(px, viewport));
    const sidebar = document.querySelector('[data-testid="projects-column"]');
    const targets = new Set();
    let topmost = null;
    for (const root of probeRoots()) {
      let element = root;
      for (let depth = 0; element && element !== document.body && element !== document.documentElement && depth < 24; depth += 1) {
        // The stack stops right below the row that also holds the sidebar; never resize that row.
        if (sidebar && element !== sidebar && element.contains(sidebar)) break;
        if (element !== sidebar) {
          targets.add(element);
          topmost = element;
        }
        element = element.parentElement;
      }
    }
    if (!targets.size || !topmost) return;
    for (const element of targets) {
      setImportant(element, 'width', width + 'px');
      setImportant(element, 'max-width', 'none');
      setImportant(element, 'min-width', '0');
      setImportant(element, 'box-sizing', 'border-box');
    }
    // Only the outer node is centred; inner nodes are already as wide as their parent.
    if (topmost !== document.body) {
      setImportant(topmost, 'margin-left', 'auto');
      setImportant(topmost, 'margin-right', 'auto');
      // Never use flex-basis here: in a column flex parent it would mean 1200px of *height*.
      const parentStyle = topmost.parentElement ? getComputedStyle(topmost.parentElement) : null;
      const rowFlex = parentStyle && parentStyle.display.includes('flex') && (parentStyle.flexDirection || 'row').startsWith('row');
      if (rowFlex) setImportant(topmost, 'flex', `0 0 ${width}px`);
      else topmost.style.removeProperty('flex');
    }
    // Everything above the stack keeps its natural size, but must not cap it.
    let ancestor = topmost.parentElement;
    while (ancestor && ancestor !== document.body && ancestor !== document.documentElement) {
      setImportant(ancestor, 'max-width', 'none');
      setImportant(ancestor, 'width', '100%');
      ancestor = ancestor.parentElement;
    }
    applyComposerWidth(composerTarget, width);
    applyMessageWidth(messageTarget);
  }

  const LAYOUT_KEY = 'hark-switch.layout';
  let chatTarget = 960;
  let composerTarget = 0;
  let messageTarget = 100;
  let lastChatWidth = 0;
  let lastComposerWidth = 0;
  let lastMessageWidth = 0;
  function describeNode(node) {
    if (!node) return '无';
    const testid = node.getAttribute('data-testid');
    const name = typeof node.className === 'string' ? node.className.trim().split(/\s+/).filter(Boolean).slice(0, 2).join('.') : '';
    const style = getComputedStyle(node);
    return `<${node.tagName.toLowerCase()}${testid ? `[${testid}]` : ''}${name ? '.' + name : ''} 实测${Math.round(node.getBoundingClientRect().width)} 设${node.style.getPropertyValue('width') || '-'} display:${style.display} dir:${style.flexDirection}>`;
  }

  function describeMessages() {
    const blocks = messageBlocks();
    if (!blocks.length) return '';
    const block = blocks[0];
    const parts = [describeNode(block)];
    let parent = block.parentElement;
    for (let depth = 0; parent && depth < 2; depth += 1) {
      parts.push(describeNode(parent));
      parent = parent.parentElement;
    }
    return `共 ${blocks.length} 块；${parts.join(' ← ')}`;
  }

  // One compact line per width change so a failure is diagnosable from the console.
  function reportColumn(px) {
    setTimeout(() => {
      const root = probeRoots()[0];
      const chain = [];
      let element = root;
      for (let depth = 0; element && element !== document.body && depth < 10; depth += 1) {
        const name = typeof element.className === 'string' ? element.className.trim().split(/\s+/).filter(Boolean).join('.') : '';
        chain.push(`${element.tagName.toLowerCase()}${name ? '.' + name : ''}=${Math.round(element.getBoundingClientRect().width)}`);
        element = element.parentElement;
      }
      const glass = chatInput();
      const card = document.querySelector('[data-testid="summary-reader"]');
      const list = document.querySelector('[data-testid="message-list"]');
      const measured = [
        list ? `消息区 ${Math.round(list.getBoundingClientRect().width)}px` : '',
        glass ? `输入框 ${Math.round(glass.getBoundingClientRect().width)}px` : '',
        card ? `卡片 ${Math.round(card.getBoundingClientRect().width)}px` : '',
      ].filter(Boolean).join('，');
      console.info(`[Hark 额度与壁纸] 目标 ${px}px，实际容器链：${chain.join(' < ')}${measured ? `；${measured}` : ''}`);
      const bubbles = describeMessages();
      if (bubbles) console.info(`[Hark 额度与壁纸] 气泡链：${bubbles}`);
      const ids = [...new Set([...document.querySelectorAll('[data-testid]')].map((node) => node.getAttribute('data-testid')))];
      console.info(`[Hark 额度与壁纸] 页面 testid（${ids.length}）：${ids.slice(0, 40).join(' ')}`);
    }, 800);
  }
  function applyLayout(value) {
    const source = value && typeof value === 'object' ? value : {};
    const chatWidth = Math.min(1600, Math.max(480, Number(source.chatWidth) || 960));
    const cardWidth = Math.min(1600, Math.max(600, Number(source.cardWidth) || 960));
    // 0 = the send box follows the chat column width.
    const composerWidth = Math.min(1600, Math.max(0, Number(source.composerWidth) || 0));
    // Share of the chat column that bubbles and summary cards may occupy.
    const messageWidth = Math.min(100, Math.max(40, Number(source.messageWidth) || 100));
    chatTarget = chatWidth;
    composerTarget = composerWidth;
    messageTarget = messageWidth;
    const root = document.documentElement;
    root.style.setProperty('--hark-chat-width', chatWidth + 'px');
    root.style.setProperty('--hark-card-width', cardWidth + 'px');
    applyColumnWidth(chatWidth);
    if (chatWidth !== lastChatWidth || composerWidth !== lastComposerWidth || messageWidth !== lastMessageWidth) {
      lastChatWidth = chatWidth;
      lastComposerWidth = composerWidth;
      lastMessageWidth = messageWidth;
      reportColumn(chatWidth);
    }
  }
  // Hark re-renders the stack on route changes and window resizes; re-apply whenever it may move.
  window.addEventListener('resize', () => scan());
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
    if (element.style.getPropertyValue(property) === value && element.style.getPropertyPriority(property) === 'important') return;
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
    applyColumnWidth(chatTarget);
    applyFillShapes();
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
  // Hark mounts React after document_idle and rewrites whole style attributes (which drops our
  // inline !important clip-path, so its own path — generated for the mount-time size — takes over and
  // the corners come out far too round). Re-assert a few times once layout and fonts have settled.
  for (const delay of [250, 700, 1500, 3000]) setTimeout(scan, delay);
  window.addEventListener('load', () => setTimeout(scan, 200));
  document.documentElement?.setAttribute('data-hark-content', '1');
  console.info('[Hark 额度与壁纸] content fix active');
})();
