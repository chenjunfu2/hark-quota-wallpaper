// Content fix, independent of the quota widget:
// - keep fenced code blocks on one line per source line (with a visible horizontal scrollbar);
// - apply the layout settings (chat column, opened card, send box, bubble/summary share) by measuring
//   the live DOM, because Hark's class names are hashes that change between releases;
// - let the user give the sidebar, message bubbles and cards their own colours.
(() => {
  const CODE_SELECTOR = 'pre, [class*="whitespace-pre"], [class*="break-all"]';
  const INTERFACE_KEY = 'hark-switch.interface';
  const UI_DEFAULTS = {
    sidebar: { color: '#f9fafb', alpha: 1, text: '#0f1115' },
    bubbleUser: { color: '#edf3fe', alpha: 1, text: '#0f1115' },
    bubbleAssistant: { color: '#ebedef', alpha: 1, text: '#0f1115' },
    card: { color: '#ebedef', alpha: 1, text: '#0f1115' },
    cardPreview: { color: '#d7d9db', alpha: 1, text: '#0f1115' },
    cardClosed: { color: '#d7d9db', alpha: 0, text: '#0f1115' },
    composer: { color: '#000000', alpha: 0.05, text: '#0f1115', border: '#edf3fe' },
  };
  // Entries whose background is painted through [data-continuous-fill] instead of the element itself.
  const BUBBLE_KEYS = new Set(['bubbleUser', 'bubbleAssistant', 'cardPreview', 'cardClosed', 'composer']);

  // Injected late (after Hark's own stylesheets) so same-specificity !important rules win.
  // Hark hides scrollbars globally, which made overflowing code look cropped.
  const injected = document.createElement('style');
  injected.textContent = `
    :root {
      /* Defaults mirror the author's own setup (light palette over a white wallpaper). */
      --hark-sidebar-bg: rgba(249, 250, 251, 1);
      --hark-sidebar-text: #0f1115;
      --hark-bubbleUser-bg: rgba(237, 243, 254, 1);
      --hark-bubbleUser-text: #0f1115;
      --hark-bubbleAssistant-bg: rgba(235, 237, 239, 1);
      --hark-bubbleAssistant-text: #0f1115;
      --hark-card-bg: rgba(235, 237, 239, 1);
      --hark-card-text: #0f1115;
      --hark-cardPreview-bg: rgba(215, 217, 219, 1);
      --hark-cardPreview-text: #0f1115;
      --hark-cardClosed-bg: rgba(215, 217, 219, 0);
      --hark-cardClosed-text: #0f1115;
      --hark-composer-bg: rgba(0, 0, 0, 0.05);
      --hark-composer-text: #0f1115;
      --hark-composer-border: #edf3fe;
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
    /* The opened card is position:fixed with top:140px / bottom:24px and a hard-coded 720px width;
       it paints its rounded surface through a sibling [data-continuous-fill] whose clip-path Hark
       re-measures by itself. Widen it here and let it run the full height, then drop the bar label
       that reserved those 140px. */
    [data-testid="summary-reader"] {
      width: min(var(--hark-card-width, 960px), 92vw) !important;
      max-width: min(var(--hark-card-width, 960px), 92vw) !important;
      min-width: 0 !important;
      top: 0 !important;
      bottom: 0 !important;
      margin-left: auto !important;
      margin-right: auto !important;
    }
    /* That bar is fixed at the top and only carries the "摘要" label; its close/action buttons sit at
       the window edges (outside a centred card) and stay usable. The label is hidden with
       visibility on purpose: display:none would drop it out of the bar's
       grid-template-columns: 1fr max-content 1fr, so the "…" button would slide into the centre
       column instead of staying at the right edge. */
    [data-testid="overlay-top-bar"] > span {
      visibility: hidden !important;
    }
    /* Composer / send box: recolour its rounded fill and 1px stroke. */
    html[data-hark-composer-bg] [data-composer-glass] [data-continuous-fill] {
      background: var(--hark-composer-bg) !important;
    }
    /* Hark fades the top and bottom of the message list with two 92px bands that blur what scrolls
       under them (4px at the top, 2px at the bottom). That reads as a grey smudge across the whole
       bottom edge and over the first message at the top, so they are switched off further down, by
       computed property rather than by class name. The send box keeps its own frost: that layer is
       exactly the pill's own box, not a full-width band. */
    /* Same treatment for the 聊天 / 项目 switcher pill in the top bar; matched by its two direct
       tab children instead of the hashed class. */
    :has(> [aria-label="聊天"]):has(> [aria-label="项目"]) {
      backdrop-filter: none !important;
      -webkit-backdrop-filter: none !important;
    }
    html[data-hark-composer-border] [data-composer-glass] [data-continuous-stroke] {
      background: var(--hark-composer-border) !important;
    }
    /* The composer wrappers are stretched to the full column width, so their empty side strips sit on
       top of the message scroller and the bottom of the scrollbar cannot be grabbed. Marked wrappers
       become transparent to the pointer while the pill stays interactive. Driven by an attribute and
       !important because React / framer-motion rewrite these nodes' whole style attribute and would
       drop an inline value on the next render. */
    [data-hark-passthrough] {
      pointer-events: none !important;
    }
    [data-hark-passthrough] [data-composer-pill] {
      pointer-events: auto !important;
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
    /* Hark caps the scrolling content stack at 768px and pads it by up to 128px per side, so the
       conversation stays narrow no matter how wide the column is. The stack is the only child of the
       list that directly holds rows; matched structurally so the hashed class does not matter. */
    [data-testid="message-list"] :has(> [data-row-slot]) {
      max-width: none !important;
      width: 100% !important;
    }
    /* Which side a bubble sits on is decided at runtime (align-self ends your side) and written as
       data-hark-role, because the hashed row classes that used to be used for this are layout
       utilities and move between releases -- that is what made user messages take the assistant
       palette. Only bubbles that already carry a role are repainted: a message that is being mounted
       keeps Hark's own colours for the frame or two before the observer tags it, instead of flashing
       the assistant palette and then animating over to yours. */
    [data-testid="message-bubble"] {
      border-radius: 18px !important;
      overflow: hidden !important;
    }
    [data-testid="message-bubble"][data-hark-role="assistant"],
    [data-testid="message-bubble"][data-hark-role="assistant"] :is(p, li, h1, h2, h3, h4, strong, em, a),
    [data-testid="message-bubble"][data-hark-role="assistant"] [data-testid="message-text"] > span {
      color: var(--hark-bubbleAssistant-text) !important;
    }
    [data-testid="message-bubble"][data-hark-role="user"],
    [data-testid="message-bubble"][data-hark-role="user"] :is(p, li, h1, h2, h3, h4, strong, em, a),
    [data-testid="message-bubble"][data-hark-role="user"] [data-testid="message-text"] > span {
      color: var(--hark-bubbleUser-text) !important;
    }
    /* Bubbles paint their own rounded surface through [data-continuous-fill]; recolour that layer
       directly. */
    html[data-hark-bubbleAssistant-bg] [data-testid="message-bubble"][data-hark-role="assistant"] [data-continuous-fill] {
      background: var(--hark-bubbleAssistant-bg) !important;
    }
    html[data-hark-bubbleUser-bg] [data-testid="message-bubble"][data-hark-role="user"] [data-continuous-fill] {
      background: var(--hark-bubbleUser-bg) !important;
    }
    /* A code block keeps Hark's own light surface (--regular-bg), which reads as a grey box floating
       on top of the bubble. Give it the bubble's own fill and text colour instead. The block is the
       element that directly wraps the <pre>; matched by structure because its class is hashed. */
    [data-testid="message-bubble"][data-hark-role="assistant"] :has(> pre),
    [data-testid="message-bubble"][data-hark-role="assistant"] pre {
      background: var(--hark-bubbleAssistant-bg) !important;
      color: var(--hark-bubbleAssistant-text) !important;
    }
    [data-testid="message-bubble"][data-hark-role="user"] :has(> pre),
    [data-testid="message-bubble"][data-hark-role="user"] pre {
      background: var(--hark-bubbleUser-bg) !important;
      color: var(--hark-bubbleUser-text) !important;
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
    /* Hark hides the message scroller's scrollbar; bring back a thin one so the position of the
       reading position is visible, in the same slate tone as the code-block scrollbars. */
    [data-testid="message-list"] {
      scrollbar-width: thin !important;
      scrollbar-color: rgba(148, 163, 184, 0.55) transparent !important;
    }
    /* Hark's virtual list keeps re-estimating the height of unmounted rows, so the scroller's
       scrollHeight swings by ±2500px while scrolling. With scroll anchoring on, the browser bumps
       scrollTop by the growth (to hold the view still), but when the rows are unmounted again the
       growth is not undone, so scrollTop ends up past the new maximum and gets clamped -- the list
       snaps to the very bottom. Hark sets overflow-anchor inline (none while pinned, auto while
       reading), so this needs !important to keep anchoring off in both states. */
    [data-testid="message-list"] {
      overflow-anchor: none !important;
    }
    /* Sidebar collapse: hide the panel and the floating home button, leaving only our toggle. */
    html[data-hark-sidebar-collapsed] [data-testid="projects-column"],
    html[data-hark-sidebar-collapsed] [aria-label="主页"] {
      display: none !important;
    }
    /* The toggle is injected into <body> so React re-renders of the sidebar cannot remove it. Its
       z-index sits above Hark's chrome (sidebar 0, composer 20, overlays 50) but below its dialogs
       (1000), so an open summary card still covers it. */
    #hark-sidebar-toggle {
      position: fixed;
      width: 28px;
      height: 28px;
      display: grid;
      place-items: center;
      padding: 0;
      border: 0;
      border-radius: 8px;
      background: var(--hark-toggle-bg, transparent);
      color: var(--hark-sidebar-text, #0f1115);
      cursor: pointer;
      z-index: 900;
      opacity: 0.6;
      transition: background-color 0.15s ease, opacity 0.15s ease;
    }
    #hark-sidebar-toggle:hover {
      opacity: 1;
      background: color-mix(in srgb, currentColor 10%, var(--hark-toggle-bg, transparent));
    }
    #hark-sidebar-toggle:focus-visible {
      outline: 2px solid color-mix(in srgb, currentColor 40%, transparent);
      outline-offset: 2px;
    }
    #hark-sidebar-toggle svg {
      width: 16px;
      height: 16px;
      display: block;
    }
    /* Collapsed: the button floats over the wallpaper instead of the sidebar, so give it a soft
       panel-coloured pill to stay readable on any background. */
    html[data-hark-sidebar-collapsed] {
      --hark-toggle-bg: color-mix(in srgb, var(--hark-sidebar-bg, #f9fafb) 88%, transparent);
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
      if (key === 'composer') result[key].border = /^#[0-9a-f]{6}$/i.test(entry.border || '') ? entry.border : fallback.border;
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

  // Hark keeps more than one chat surface in the document while switching conversations (the
  // outgoing one stays mounted for the transition, and older ones can linger hidden). A plain
  // querySelector therefore answers with whichever happens to come first in DOM order -- which is
  // how the column width used to land on a conversation that was not on screen while the visible one
  // stayed narrow. Every anchor used for layout is picked by visibility instead.
  function isShown(node) {
    if (!node || !node.isConnected) return false;
    const rect = node.getBoundingClientRect();
    if (rect.width < 2 || rect.height < 2) return false;
    const viewWidth = window.innerWidth || document.documentElement.clientWidth || 0;
    const viewHeight = window.innerHeight || document.documentElement.clientHeight || 0;
    if (rect.right <= 0 || rect.bottom <= 0 || rect.left >= viewWidth || rect.top >= viewHeight) return false;
    const style = getComputedStyle(node);
    return style.visibility !== 'hidden' && style.display !== 'none' && style.opacity !== '0';
  }

  const layoutDebug = () => {
    try { return localStorage.getItem('hark-layout-debug') === '1'; } catch { return false; }
  };

  function pick(selector) {
    let fallback = null;
    for (const node of document.querySelectorAll(selector)) {
      if (isShown(node)) return node;
      if (!fallback) fallback = node;
    }
    return fallback;
  }

  function probeRoots() {
    const sidebar = pick('[data-testid="projects-column"]');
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
    return pick('[data-composer-glass]');
  }

  function chatInput() {
    return (
      pick('[data-testid="chat-input"]') ||
      pick('textarea') ||
      pick('[contenteditable="true"]')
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

  // Sizes the send box. Everything between the box and the chat column is anchored to 100% first, so
  // the column's inner padding is respected; then the element that wraps *both* the painted pill and
  // its content is narrowed. Forcing the column width on the composer's ancestors made the pill box
  // wider than the background Hark paints, which pushed the +/mic buttons outside the pill.
  // Only ever touches the composer subtree. The wrappers above the pill are stretched to the full
  // column width (see above), so their empty side strips used to sit on top of the message scroller
  // and swallow clicks: the bottom of the scrollbar could not be grabbed. They are marked here and
  // made transparent to the pointer by a stylesheet rule; the pill keeps its own pointer events, so
  // only empty space becomes click-through. Walking stops at the tray, which is absolutely
  // positioned and already transparent. Marks left on nodes that dropped out of the chain are
  // removed again. Inline values are deliberately not used: framer-motion rewrites whole style
  // attributes here and silently dropped them.
  let composerPointerNodes = [];
  function applyComposerPointer(pill) {
    const next = [];
    if (pill) {
      let node = pill.parentElement;
      for (let depth = 0; node && node !== document.body && node !== document.documentElement && depth < 10; depth += 1) {
        const position = getComputedStyle(node).position;
        if (position === 'absolute' || position === 'fixed') break; // the composer tray itself
        next.push(node);
        node = node.parentElement;
      }
    }
    for (const node of composerPointerNodes) {
      if (!next.includes(node)) node.removeAttribute('data-hark-passthrough');
    }
    for (const node of next) node.setAttribute('data-hark-passthrough', '1');
    composerPointerNodes = next;
  }

  function applyComposerWidth(width, columnWidth) {
    const pill = pick('[data-composer-pill]');
    const anchor = composeGlass() || pill || chatInput();
    if (!anchor) return;
    const column = pick('[data-testid="chat-column"]');
    let node = anchor;
    for (let depth = 0; node && node !== column && node !== document.body && node !== document.documentElement && depth < 12; depth += 1) {
      // Stop below the row that also holds the chat column: that row is sized by applyColumnWidth,
      // and stamping width:100% on it undid the column width (the send box is a sibling of the
      // column, not a descendant, so this walk used to run all the way up the page).
      if (column && node !== column && node.contains(column)) break;
      setImportant(node, 'width', '100%');
      setImportant(node, 'max-width', 'none');
      setImportant(node, 'min-width', '0');
      node = node.parentElement;
    }
    // The wrapper of the pill holds the painted background and the pill content side by side.
    const fromPill = pill && pill.parentElement && pill.parentElement !== document.body ? pill.parentElement : null;
    const host = fromPill || composerRow(anchor) || anchor.parentElement;
    if (!host) return;
    setImportant(host, 'width', '100%');
    setImportant(host, 'max-width', 'none');
    setImportant(host, 'min-width', '0');
    host.style.removeProperty('margin-left');
    host.style.removeProperty('margin-right');
    host.style.removeProperty('flex');
    // The composer tray spans the whole column while the pill inside it is narrower, so the empty
    // strips beside the pill sat on top of the message scroller and swallowed pointer events: the
    // bottom ~90px of the scrollbar could not be grabbed. Handing the tray to the scroller (none)
    // and keeping only the pill interactive fixes that with two nodes, both restored on the next
    // pass -- this is the bounded version of the earlier attempt that walked up to the page root
    // and killed every pointer event on the page.
    applyComposerPointer(pill);
    if (!width) return;
    const available = Math.round(host.getBoundingClientRect().width);
    if (!available) return;
    const target = Math.max(240, Math.min(width, available, columnWidth || width));
    if (target >= available) return;
    setImportant(host, 'width', target + 'px');
    setImportant(host, 'margin-left', 'auto');
    setImportant(host, 'margin-right', 'auto');
    if (host.parentElement) {
      const parent = getComputedStyle(host.parentElement);
      if (parent.display.includes('flex') && (parent.flexDirection || 'row').startsWith('row')) {
        setImportant(host, 'flex', `0 0 ${target}px`);
      }
    }
  }

  // Rounded surfaces are painted by [data-continuous-fill] with clip-path: path(...). Hark measures
  // the box itself and rewrites that path whenever the size changes (verified against a saved DOM:
  // a 764x200 bubble carried a path for exactly 764x200). The path is also a *squircle*, i.e. visibly
  // less round than a circular radius of the same value, so replacing it with inset(0 round R) made
  // every bubble look like a sausage. The only thing left to clean up is inline overrides written by
  // older builds of this extension.
  function applyFillShapes() {
    for (const fill of document.querySelectorAll('[data-continuous-fill]')) {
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
  function messageBlocks(scope) {
    const list = pick('[data-testid="message-list"]');
    const sidebar = pick('[data-testid="projects-column"]');
    const input = pick('[data-testid="chat-input"]');
    const pill = pick('[data-composer-pill]');
    const blocks = [];
    (scope || document).querySelectorAll('[data-continuous-fill]').forEach((fill) => {
      const block = fill.parentElement;
      if (!block || block === list || blocks.includes(block)) return;
      // Only blocks inside the message list are messages. The send box paints its pill through the
      // same layer, and its background wrapper is a *sibling* of the pill (so it does not contain the
      // input); without this guard it was treated as a message block and its width followed the
      // bubble percentage instead of the "输入框宽度" setting.
      if (list && !list.contains(block)) return;
      if (sidebar && sidebar.contains(block)) return;
      if (pill && (block.contains(pill) || (block.parentElement && block.parentElement.contains(pill)))) return;
      if (input && block.contains(input)) return;
      // The opened card is sized by its reader container instead.
      if (block.getAttribute('data-testid') === 'summary-reader') return;
      // Keep only the outermost block: a card inside a bubble follows the bubble.
      if (blocks.some((outer) => outer.contains(block))) return;
      blocks.push(block);
    });
    return blocks;
  }

  // `scope` limits the pass to freshly mounted rows, so a row that appears while scrolling history
  // can be sized in the same task instead of at the next debounced scan. Returns false when some host
  // could not be measured yet (layout not ready), which is the signal to retry.
  function applyMessageWidth(percent, scope) {
    const share = Math.min(100, Math.max(40, percent || 100));
    const list = pick('[data-testid="message-list"]');
    if (!list) return false;
    setImportant(list, 'width', '100%');
    setImportant(list, 'max-width', 'none');
    setImportant(list, 'min-width', '0');
    const items = [];
    for (const block of messageBlocks(scope)) {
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
    if (!items.length) return true;
    // Measure every host after the stretch, then write once. The host is already 100% of its own
    // parent, so its measured width is the real usable width (column 1020 → usable 764/988).
    // Deriving the width from the column instead overhung the container and clipped the right edge.
    const hosts = new Set(items.map((item) => item.host));
    const widths = new Map();
    for (const host of hosts) widths.set(host, host.getBoundingClientRect().width);
    let measured = 0;
    for (const { block, host } of items) {
      const available = widths.get(host) || 0;
      if (!available) continue;
      measured += 1;
      const target = Math.round((available * share) / 100);
      // A flex-grow item ignores `width`; the basis is what actually decides its size.
      const parentStyle = getComputedStyle(host);
      if (parentStyle.display.includes('flex') && (parentStyle.flexDirection || 'row').startsWith('row')) {
        setImportant(block, 'flex', `0 0 ${target}px`);
      }
      setImportant(block, 'width', target + 'px');
    }
    return measured === items.length;
  }

  // Re-applies the message width until every host could be measured. Right after a conversation
  // switch the new rows are mounted before layout settles, a single pass then reads 0 and would leave
  // the whole conversation at Hark's default width -- which is exactly what used to happen. The
  // coalescing frame runs before paint, so a row mounted while scrolling history is sized in the same
  // frame instead of snapping a moment later.
  let messageWidthFrame = 0;
  let messageWidthTimer = 0;
  let messageWidthTries = 0;
  function scheduleMessageWidth(delay) {
    if (delay) {
      if (messageWidthTimer) return;
      messageWidthTimer = setTimeout(() => {
        messageWidthTimer = 0;
        scheduleMessageWidth();
      }, delay);
      return;
    }
    if (messageWidthFrame) return;
    messageWidthFrame = requestAnimationFrame(() => {
      messageWidthFrame = 0;
      if (applyMessageWidth(messageTarget)) {
        messageWidthTries = 0;
        return;
      }
      messageWidthTries += 1;
      if (messageWidthTries < 6) scheduleMessageWidth(120);
    });
  }

  function applyColumnWidth(px) {
    const viewport = document.documentElement.clientWidth || window.innerWidth || 0;
    if (!viewport) return;
    const width = Math.round(Math.min(px, viewport));
    const sidebar = pick('[data-testid="projects-column"]');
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
      const parent = topmost.parentElement;
      // Hark's sidebar is an absolutely positioned gutter that takes no flow space, so auto margins
      // centre the column over the whole viewport and leave unequal gaps around it. Centre it in the
      // area that is actually left of the sidebar instead.
      const sidebar = pick('[data-testid="projects-column"]');
      const sidebarRect = sidebar ? sidebar.getBoundingClientRect() : null;
      const parentRect = parent ? parent.getBoundingClientRect() : null;
      let offset = null;
      if (!sidebarCollapsed && sidebarRect && parentRect && sidebarRect.width >= 40 && parentRect.width > width) {
        const parentStyle = getComputedStyle(parent);
        const paddingLeft = parseFloat(parentStyle.paddingLeft) || 0;
        const paddingRight = parseFloat(parentStyle.paddingRight) || 0;
        const contentWidth = parentRect.width - paddingLeft - paddingRight;
        const sidebarEdge = Math.max(0, Math.round(sidebarRect.right - parentRect.left - paddingLeft));
        const usable = contentWidth - sidebarEdge;
        if (usable > width) offset = sidebarEdge + Math.round((usable - width) / 2);
      }
      setImportant(topmost, 'margin-left', offset === null ? 'auto' : offset + 'px');
      setImportant(topmost, 'margin-right', 'auto');
      // Never use flex-basis here: in a column flex parent it would mean 1200px of *height*.
      const parentStyle = parent ? getComputedStyle(parent) : null;
      const rowFlex = parentStyle && parentStyle.display.includes('flex') && (parentStyle.flexDirection || 'row').startsWith('row');
      if (rowFlex) setImportant(topmost, 'flex', `0 0 ${width}px`);
      else topmost.style.removeProperty('flex');
    }
    // Everything above the stack keeps its natural size, but must not cap it.
    let ancestor = topmost.parentElement;
    const ancestors = [];
    while (ancestor && ancestor !== document.body && ancestor !== document.documentElement) {
      setImportant(ancestor, 'max-width', 'none');
      setImportant(ancestor, 'width', '100%');
      ancestors.push(ancestor);
      ancestor = ancestor.parentElement;
    }
    rememberColumnNodes(targets, ancestors, topmost);
    if (layoutDebug()) {
      const list = pick('[data-testid="message-list"]');
      const stack = list ? list.firstElementChild : null;
      console.info('[布局] 应用列宽', {
        目标: width,
        根: String(topmost.className || '').slice(0, 40),
        实测: Math.round(topmost.getBoundingClientRect().width),
        可见: isShown(topmost),
        节点数: targets.size,
        列表: list ? Math.round(list.getBoundingClientRect().width) : null,
        内层: stack ? Math.round(stack.getBoundingClientRect().width) : null,
      });
    }
    applyComposerWidth(composerTarget, width);
    applyMessageWidth(messageTarget);
  }

  // Hark re-renders and reuses these nodes across conversations, so a node that was part of the
  // column chain a moment ago can end up elsewhere (or nowhere). Its inline width would then cap
  // some other branch -- which is how a conversation that was never opened could come up already
  // wide. Every node touched is remembered and stripped again as soon as it drops out.
  let columnNodes = [];
  let columnTop = null;
  function rememberColumnNodes(targets, ancestors, topmost) {
    const live = new Set([...targets, ...ancestors]);
    for (const node of columnNodes) {
      if (live.has(node)) continue;
      for (const property of ['width', 'max-width', 'min-width', 'box-sizing', 'margin-left', 'margin-right', 'flex']) {
        node.style.removeProperty(property);
      }
    }
    columnNodes = [...live];
    columnTop = topmost;
  }

  // React (and framer-motion's whole-attribute rewrites) can drop the inline widths at any time, and
  // nothing would re-apply them until the next DOM change. The check measures the message list that
  // is actually on screen -- after a conversation switch that is a different element from the one
  // remembered here, so an identity check would miss it.
  setInterval(() => {
    if (!chatTarget) return;
    const viewport = document.documentElement.clientWidth || window.innerWidth || 0;
    const want = Math.round(Math.min(chatTarget, viewport));
    const list = pick('[data-testid="message-list"]');
    if (!list) return;
    if (Math.abs(list.getBoundingClientRect().width - want) > 2) {
      if (layoutDebug()) console.info('[布局] 自检：列表宽', Math.round(list.getBoundingClientRect().width), '目标', want, '→ 重新应用');
      applyColumnWidth(chatTarget);
      return;
    }
    // The column can be right while the messages inside it are still at Hark's default width, so the
    // share is checked on a sample: a block whose width is nowhere near its host's share means the
    // last pass ran before layout settled.
    const sample = [...list.querySelectorAll('[data-testid="message-text"]')]
      .filter((block) => isShown(block))
      .slice(0, 3);
    const share = Math.min(100, Math.max(40, messageTarget || 100)) / 100;
    for (const block of sample) {
      const host = block.parentElement;
      if (!host) continue;
      const hostWidth = host.getBoundingClientRect().width;
      const blockWidth = block.getBoundingClientRect().width;
      if (!hostWidth || !blockWidth) continue;
      if (Math.abs(blockWidth - hostWidth * share) > 8) {
        if (layoutDebug()) console.info('[布局] 自检：气泡宽', Math.round(blockWidth), '应为', Math.round(hostWidth * share), '→ 重新应用');
        scheduleMessageWidth();
        break;
      }
    }
  }, 700);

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
      const card = pick('[data-testid="summary-reader"]');
      const list = pick('[data-testid="message-list"]');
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
    const chatWidth = Math.min(1600, Math.max(480, Number(source.chatWidth) || 1020));
    const cardWidth = Math.min(1600, Math.max(600, Number(source.cardWidth) || 960));
    // 0 = the send box follows the chat column width.
    const storedComposer = Number(source.composerWidth);
    const composerWidth = Number.isFinite(storedComposer) ? Math.min(1600, Math.max(0, storedComposer)) : 600;
    // Share of the chat column that bubbles and summary cards may occupy.
    const messageWidth = Math.min(100, Math.max(40, Number(source.messageWidth) || 100));
    chatTarget = chatWidth;
    composerTarget = composerWidth;
    messageTarget = messageWidth;
    const root = document.documentElement;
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

  // Sidebar collapse. Hark's sidebar is a fixed absolute panel with no toggle of its own, so the  // button is injected into <body> (React re-renders of the sidebar cannot remove it) and the state
  // lives in chrome.storage.local so it survives reloads.
  const SIDEBAR_KEY = 'hark-switch.sidebar';
  const TOGGLE_ID = 'hark-sidebar-toggle';
  const TOGGLE_SIZE = 28;
  const TOGGLE_ICON = '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 16 16" fill="none"><path fill-rule="evenodd" clip-rule="evenodd" d="M9.67272 0.522841C10.8339 0.522841 11.76 0.522714 12.4963 0.602493C13.2453 0.683657 13.8789 0.854248 14.4264 1.25197C14.7504 1.48739 15.0355 1.77247 15.2709 2.0965C15.6686 2.64394 15.8392 3.27758 15.9204 4.02655C16.0002 4.7629 16 5.68895 16 6.85014V9.14986C16 10.3111 16.0002 11.2371 15.9204 11.9735C15.8392 12.7224 15.6686 13.3561 15.2709 13.9035C15.0355 14.2275 14.7504 14.5126 14.4264 14.748C13.8789 15.1458 13.2453 15.3163 12.4963 15.3975C11.76 15.4773 10.8339 15.4772 9.67272 15.4772H6.3273C5.16611 15.4772 4.24006 15.4773 3.50371 15.3975C2.75474 15.3163 2.1211 15.1458 1.57366 14.748C1.24963 14.5126 0.964549 14.2275 0.729131 13.9035C0.331407 13.3561 0.160817 12.7224 0.0796529 11.9735C-0.000126137 11.2371 1.25338e-09 10.3111 1.25338e-09 9.14986V6.85014C1.25329e-09 5.68895 -0.000126137 4.7629 0.0796529 4.02655C0.160817 3.27758 0.331407 2.64394 0.729131 2.0965C0.964549 1.77247 1.24963 1.48739 1.57366 1.25197C2.1211 0.854248 2.75474 0.683657 3.50371 0.602493C4.24006 0.522714 5.16611 0.522841 6.3273 0.522841H9.67272ZM5.54303 1.88715V14.1118C5.78636 14.1128 6.04709 14.1169 6.3273 14.1169H9.67272C10.8639 14.1169 11.7032 14.1164 12.3493 14.0465C12.9824 13.9779 13.3497 13.8494 13.6268 13.6482C13.8354 13.4966 14.0195 13.3125 14.1711 13.1039C14.3723 12.8268 14.5007 12.4595 14.5693 11.8264C14.6393 11.1803 14.6398 10.341 14.6398 9.14986V6.85014C14.6398 5.65896 14.6393 4.81967 14.5693 4.1736C14.5007 3.54048 14.3723 3.17318 14.1711 2.89609C14.0195 2.68747 13.8354 2.50337 13.6268 2.35179C13.3497 2.1506 12.9824 2.02212 12.3493 1.95353C11.7032 1.88358 10.8639 1.88307 9.67272 1.88307H6.3273C6.04709 1.88307 5.78636 1.8862 5.54303 1.88715ZM4.1828 1.91166C3.99125 1.9216 3.8148 1.93577 3.65076 1.95353C3.01764 2.02212 2.65034 2.1506 2.37325 2.35179C2.16463 2.50337 1.98052 2.68747 1.82895 2.89609C1.62776 3.17318 1.49928 3.54048 1.43069 4.1736C1.36074 4.81967 1.36023 5.65896 1.36023 6.85014V9.14986C1.36023 10.341 1.36074 11.1803 1.43069 11.8264C1.49928 12.4595 1.62776 12.8268 1.82895 13.1039C1.98052 13.3125 2.16463 13.4966 2.37325 13.6482C2.65034 13.8494 3.01764 13.9779 3.65076 14.0465C3.81478 14.0642 3.99127 14.0774 4.1828 14.0873V1.91166Z" fill="currentColor"></path></svg>';
  let sidebarCollapsed = false;
  let toggleTop = 16;

  function ensureToggle() {
    let button = document.getElementById(TOGGLE_ID);
    if (button) return button;
    if (!document.body) return null;
    button = document.createElement('button');
    button.id = TOGGLE_ID;
    button.type = 'button';
    button.innerHTML = TOGGLE_ICON;
    button.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      sidebarCollapsed = !sidebarCollapsed;
      applySidebar();
      applyColumnWidth(chatTarget);
      chrome.storage.local.set({ [SIDEBAR_KEY]: { collapsed: sidebarCollapsed } }).catch(() => {});
    });
    document.body.appendChild(button);
    return button;
  }

  function positionToggle() {
    const button = ensureToggle();
    if (!button) return;
    // Vertically level with Hark's floating home button; keep the last known value once it is hidden.
    const home = document.querySelector('[aria-label="主页"]');
    const homeRect = home ? home.getBoundingClientRect() : null;
    if (homeRect && homeRect.height > 0) toggleTop = Math.round(homeRect.top + (homeRect.height - TOGGLE_SIZE) / 2);
    const panel = document.querySelector('[data-testid="projects-column"]');
    const panelRect = panel ? panel.getBoundingClientRect() : null;
    // Expanded: flush with the sidebar panel's right edge. Collapsed: the window's top-left corner.
    const left = !sidebarCollapsed && panelRect && panelRect.width >= 40
      ? Math.round(panelRect.right - 12 - TOGGLE_SIZE)
      : 16;
    button.style.left = left + 'px';
    button.style.top = toggleTop + 'px';
    const label = sidebarCollapsed ? '展开侧边栏' : '收起侧边栏';
    if (button.title !== label) {
      button.title = label;
      button.setAttribute('aria-label', label);
    }
    button.setAttribute('aria-expanded', String(!sidebarCollapsed));
  }

  function applySidebar() {
    document.documentElement.toggleAttribute('data-hark-sidebar-collapsed', sidebarCollapsed);
    positionToggle();
  }

  function applySidebarSettings(value) {
    sidebarCollapsed = !!(value && value.collapsed);
    applySidebar();
  }

  chrome.storage.local.get(SIDEBAR_KEY).then((stored) => applySidebarSettings(stored[SIDEBAR_KEY])).catch(() => applySidebarSettings(null));
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes[SIDEBAR_KEY]) applySidebarSettings(changes[SIDEBAR_KEY].newValue);
  });

  // Hark virtualises the history: rows that leave the viewport are replaced by a spacer whose height
  // is only an estimate, so the scroll height keeps changing and the (now visible) scrollbar thumb
  // bounces as history is loaded and unloaded. Two attempts at compensating for it (padding on the
  // container, then a padded gap plus a scrollTop shift) both fought Hark's own scroll management and
  // displaced messages, so nothing is forced here any more. The scrollbar therefore follows Hark's
  // real height; the opt-in logging below is what a later, data-driven attempt should be based on.
  // Enable it with: localStorage.setItem('hark-scroll-debug', '1')
  let scrollTimer = 0;

  function logScroll() {
    let enabled = false;
    try { enabled = localStorage.getItem('hark-scroll-debug') === '1'; } catch { enabled = false; }
    if (!enabled) return;
    const list = pick('[data-testid="message-list"]');
    if (!list) return;
    const inner = list.firstElementChild;
    const style = getComputedStyle(list);
    const spacer = list.querySelector('[data-row-spacer]');
    const pill = pick('[data-composer-pill]');
    console.info('[Hark 滚动]', {
      top: Math.round(list.scrollTop),
      height: Math.round(list.scrollHeight),
      client: Math.round(list.clientHeight),
      padTop: style.paddingTop,
      padBottom: style.paddingBottom,
      innerPadTop: inner ? getComputedStyle(inner).paddingTop : '-',
      spacer: spacer ? Math.round(spacer.getBoundingClientRect().height) : 0,
      rows: document.querySelectorAll('[data-row-slot]').length,
      composer: pill ? Math.round(pill.getBoundingClientRect().height) : 0,
    });
  }

  document.addEventListener('scroll', (event) => {
    const target = event.target;
    if (!target || typeof target.getAttribute !== 'function') return;
    if (target.getAttribute('data-testid') !== 'message-list') return;
    if (scrollTimer) return;
    scrollTimer = setTimeout(() => {
      scrollTimer = 0;
      logScroll();
    }, 250);
  }, true);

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

  function force(element, property, value) {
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

  let timer = 0;
  let currentInterface = null;

  function bubbleRole(bubble) {
    const text = bubble.querySelector('[data-testid="message-text"]') || bubble;
    // Chrome reports the computed value of `align-self: flex-end` as `flow-end` (and flex-start as
    // flow-start), so both spellings have to be accepted -- matching only flex-end silently sent
    // every bubble to the assistant palette.
    const align = getComputedStyle(text).alignSelf;
    if (align === 'flow-end' || align === 'flex-end' || align === 'end' || align === 'self-end') return 'user';
    if (align === 'flow-start' || align === 'flex-start' || align === 'start' || align === 'self-start') return 'assistant';
    const list = pick('[data-testid="message-list"]');
    if (!list) return null;
    const listRect = list.getBoundingClientRect();
    const rect = bubble.getBoundingClientRect();
    if (!rect.width || rect.width >= listRect.width - 24) return null;
    return rect.left - listRect.left > listRect.right - rect.right ? 'user' : 'assistant';
  }

  function tagBubble(bubble, force) {
    if (bubble.dataset.harkRole && !force) return;
    const role = bubbleRole(bubble);
    if (role && bubble.dataset.harkRole !== role) bubble.dataset.harkRole = role;
  }

  // Hark does not expose a role attribute, and the row classes that look like one (._1rkfhlb7 and
  // friends) are layout utilities that ended up on both sides. What it does encode is the side: the
  // user's text block is aligned to the end of its flex row. That survives class renames, and when
  // the alignment cannot be read the position inside the list decides.
  function applyTextColors() {
    // Full pass: re-derives every bubble, so a node the virtualiser recycled for a different message
    // is corrected too (the fast observer path only tags nodes that are new).
    for (const bubble of document.querySelectorAll('[data-testid="message-bubble"]')) tagBubble(bubble, true);
  }

  // Hark's own placeholder. Edited through nodeValue so React keeps owning the same text node
  // (replacing the node itself makes React throw on the next unmount).
  const PLACEHOLDER_TEXT = '请输入消息';
  function applyPlaceholder() {
    document.querySelectorAll('[data-composer-placeholder]').forEach((holder) => {
      const leaf = holder.querySelector('span') || holder;
      const text = leaf.firstChild;
      if (text && text.nodeType === 3) {
        if (text.nodeValue !== PLACEHOLDER_TEXT) text.nodeValue = PLACEHOLDER_TEXT;
        return;
      }
      if (leaf.textContent !== PLACEHOLDER_TEXT) leaf.textContent = PLACEHOLDER_TEXT;
    });
  }

  // The message list is wrapped in an overlay holding two 92px bands: the top one blurs 4px with a
  // `to bottom` mask, the bottom one 2px with a `to top` mask, so both look like a grey smudge that
  // fades out. They carry no test id and their hashed classes change between releases, so they are
  // recognised by what makes them that band -- absolutely positioned, transparent to the pointer,
  // backdrop-blurred, and masked by a gradient. The send box keeps its frost: that layer is the
  // pill's own box and carries no mask.
  let fadeNodes = [];
  function applyScrollFadeOff() {
    // Cheap path: once the bands are known, only check that they still carry the override.
    if (fadeNodes.length && fadeNodes.every((node) => node.isConnected && node.style.backdropFilter === 'none')) return;
    const found = [];
    const reader = document.querySelector('[data-testid="summary-reader"]');
    for (const node of document.querySelectorAll('div')) {
      if (reader && reader.contains(node)) continue;
      const style = getComputedStyle(node);
      const filter = style.backdropFilter || style.webkitBackdropFilter || '';
      if (!filter.includes('blur(')) continue;
      const mask = style.maskImage || style.webkitMaskImage || '';
      if (!mask.includes('linear-gradient')) continue;
      if (style.position !== 'absolute' || style.pointerEvents !== 'none') continue;
      node.style.setProperty('backdrop-filter', 'none', 'important');
      node.style.setProperty('-webkit-backdrop-filter', 'none', 'important');
      found.push(node);
    }
    if (found.length) {
      fadeNodes = found;
      console.info('[Hark 额度与壁纸] 关闭渐隐虚化带', found.length, '处');
    }
  }

  function scan() {
    document.querySelectorAll(CODE_SELECTOR).forEach((element) => {
      if (isCodeBlock(element)) fix(element);
    });
    applyTextColors();
    applyPlaceholder();
    applySidebar();
    applyColumnWidth(chatTarget);
    applyFillShapes();
    applyScrollFadeOff();
  }

  function schedule() {
    if (timer) return;
    timer = setTimeout(() => {
      timer = 0;
      scan();
    }, 400);
  }

  new MutationObserver(schedule).observe(document.documentElement, { childList: true, subtree: true });
  // Tag freshly mounted bubbles right here instead of waiting for the debounced scan. Mutation
  // callbacks run before the next paint, so a message that appears (new conversation, a row mounted
  // while dragging through history) is painted in the right palette from the first frame, rather
  // than in Hark's default and then transitioning over.
  new MutationObserver((records) => {
    for (const record of records) {
      for (const node of record.addedNodes) {
        if (node.nodeType !== 1) continue;
        if (typeof node.matches === 'function' && node.matches('[data-testid="message-bubble"]')) tagBubble(node);
        if (typeof node.querySelectorAll === 'function') {
          for (const bubble of node.querySelectorAll('[data-testid="message-bubble"]')) tagBubble(bubble);
        }
        // A row mounted while scrolling history (or a whole thread mounted after a switch) has to be
        // sized in this frame, not at the next debounced scan, or it paints at Hark's default width.
        if (typeof node.matches === 'function' &&
            (node.matches('[data-row-slot]') || node.querySelector('[data-row-slot]'))) {
          scheduleMessageWidth();
        }
      }
    }
  }).observe(document.documentElement, { childList: true, subtree: true });
  scan();
  // Hark mounts React after document_idle and rewrites whole style attributes, so a pass that runs
  // before that measures an unfinished layout. Re-run a few times once layout and fonts settle.
  for (const delay of [250, 700, 1500, 3000]) setTimeout(scan, delay);
  window.addEventListener('load', () => setTimeout(scan, 200));
  document.documentElement?.setAttribute('data-hark-content', '1');
  console.info('[Hark 额度与壁纸] content fix active');
})();
