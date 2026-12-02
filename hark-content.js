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
    /* That pill sits in a bar that spans the window and centres its content, so it stayed on the
       window's centre line while the widened conversation is centred in the space right of the
       sidebar -- it read as ~150px left of the chat. Hark does size the bar with --chat-left-inset,
       but writes that inline on a React-owned node (and leaves it at 0), so the bar is marked and
       driven by a property on <html>, computed from the column that is actually on screen. */
    [data-hark-topinset] {
      left: var(--hark-top-inset, 0px) !important;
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
    /* ---- Width contract ---------------------------------------------------------------
       Hark re-renders the conversation when you switch to another one, and framer-motion rewrites
       whole style attributes while it does. Every width written inline from here was therefore
       dropped on the next render, and only the conversation that happened to be mounted when the
       last pass ran kept its width -- which is exactly the "some conversations are wide, the rest
       are back to Hark's default" behaviour.
       Widths are now one CSS variable on <html> (React never touches that element) plus a marker
       attribute on the element (React rewrites style, not attributes). A marker that a pass has not
       re-applied yet is harmless, and nothing jumps, because the rule is driven by the variable
       rather than by a measurement taken at some point in time. */
    [data-hark-fill] {
      width: 100% !important;
      max-width: none !important;
      min-width: 0 !important;
      box-sizing: border-box !important;
    }
    [data-hark-col] {
      width: var(--hark-col-w, 1020px) !important;
      max-width: var(--hark-col-w, 1020px) !important;
      min-width: 0 !important;
      box-sizing: border-box !important;
      margin-left: var(--hark-col-ml, auto) !important;
      margin-right: var(--hark-col-mr, auto) !important;
    }
    /* Only set when the column's parent is a row flexbox: a flex-basis in a column flexbox would mean
       that many px of *height*. */
    [data-hark-colflex] {
      flex: 0 0 var(--hark-col-w, 1020px) !important;
    }
    /* Bubble share: a *maximum* share of the row, which the fill markers have already stretched, so it
       follows the column without ever being re-measured. A message shrinks to its own text (one short
       answer is a small bubble, not a full-width band) and only grows up to that share; Hark's own
       cap is smaller than the setting anyway, so without this the bubble was stuck at its own width. */
    [data-hark-msg] {
      width: auto !important;
      max-width: var(--hark-msg-pct, 100%) !important;
      min-width: 0 !important;
      flex: 0 0 auto !important;
      box-sizing: border-box !important;
    }
    /* Everything that is not a message bubble -- code cards, summary cards, attachments -- keeps the
       full share: they are laid out by their own fixed grids and must not collapse into a narrow
       column just because their text is short. */
    [data-hark-msgfull] {
      width: var(--hark-msg-pct, 100%) !important;
      max-width: var(--hark-msg-pct, 100%) !important;
      flex: 0 0 auto !important;
      box-sizing: border-box !important;
    }
    /* A just-sent message is staged inside a "flight" wrapper (data-flight-holder) while Hark animates
       it out of the send box, and that wrapper is normally swapped for a plain bubble once it lands.
       When the swap does not happen the wrapper stays in the thread: it is width: fit-content and the
       text inside it resets align-self to auto, so the message fills the row and sits on the left --
       it reads as an assistant message that ignored both the bubble share and the user palette, and
       it stays that way after switching away and back. The wrapper is marked as flight instead of
       fill, the text is stretched inside it, and the clip-path the animation left on the fill layer is
       dropped so that the plain bubble's own border radius paints the surface. */
    [data-hark-flight] {
      max-width: var(--hark-msg-pct, 100%) !important;
      min-width: 0 !important;
      box-sizing: border-box !important;
    }
    [data-hark-flight] > [data-testid="message-text"] {
      width: 100% !important;
      max-width: 100% !important;
      min-width: 0 !important;
      flex: 0 0 auto !important;
    }
    /* Hark reshapes the flying copy with an inline clip-path. That path is only correct for the size
       it was measured at, so a wrapper that never got swapped keeps a stale one (it is also why the
       send animation is left alone: while the copy is still flying, its clip-path must survive). */
    [data-hark-flight-stuck] [data-continuous-fill] {
      clip-path: none !important;
    }
    [data-hark-composer] {
      width: var(--hark-composer-w, 100%) !important;
      max-width: 100% !important;
      margin-left: auto !important;
      margin-right: auto !important;
      flex: 0 0 auto !important;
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
    /* The text of a message that is still inside the send-flight wrapper hangs one level deeper
       (span inside [data-flight-text]), so the > span rule above misses it. */
    [data-testid="message-bubble"][data-hark-role="assistant"] [data-flight-text] {
      color: var(--hark-bubbleAssistant-text) !important;
    }
    [data-testid="message-bubble"][data-hark-role="user"] [data-flight-text] {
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
    /* A code block is its own card inside the message, not part of the text bubble: Hark renders it
       as [data-testid="code-card"] (its class list carries the hashed code-surface class) and paints
       it with --regular-bg, so it read as a grey box floating next to a bubble in another colour.
       Give it the assistant bubble's fill and text colour. The card paints through
       [data-continuous-fill], so the custom property is handed over as well as a plain background.
       The fill only applies when the assistant bubble itself is painted (same gate as above); the
       text colour always does. The structural fallback keeps this working if the test id goes away. */
    html[data-hark-bubbleAssistant-bg] [data-testid="code-card"],
    html[data-hark-bubbleAssistant-bg] [data-testid="message-list"] :has(> pre) {
      --continuous-fill: var(--hark-bubbleAssistant-bg) !important;
      background: var(--hark-bubbleAssistant-bg) !important;
    }
    html[data-hark-bubbleAssistant-bg] [data-testid="code-card"] [data-continuous-fill],
    html[data-hark-bubbleAssistant-bg] [data-testid="code-card"] > pre,
    html[data-hark-bubbleAssistant-bg] [data-testid="message-list"] :has(> pre) > pre {
      background: var(--hark-bubbleAssistant-bg) !important;
    }
    [data-testid="code-card"],
    [data-testid="message-list"] :has(> pre) {
      color: var(--hark-bubbleAssistant-text) !important;
    }
    [data-testid="code-card"] :is(pre, code, span),
    [data-testid="message-list"] :has(> pre) > pre :is(code, span) {
      color: var(--hark-bubbleAssistant-text) !important;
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
    /* Hark hides the message scroller's scrollbar and this extension replaces it with the rail below.
       The list never shows a native bar, not even for the frame before the rail has bound to a
       freshly mounted one: an unconditional rule cannot flash, whereas "bring the thin one back and
       hide it once bound" flashed it on every conversation switch. */
    [data-testid="message-list"] {
      scrollbar-width: none !important;
      scrollbar-color: transparent transparent !important;
    }
    [data-testid="message-list"]::-webkit-scrollbar {
      width: 0 !important;
      height: 0 !important;
    }
    /* Both the conversation and an opened card scroll inside a column that is centred in the window,
       so their own scrollbars sit in the middle of the screen. Native scrollbars cannot leave their
       element, so each of them is suppressed here and gets a rail pinned to the window's right edge
       (see the rail block further down). The list keeps its marker for good once bound: adding and
       removing it resized the scroller by the width of a scrollbar, which made the virtualised rows
       re-wrap and the conversation jump when a card opened or closed. */
    [data-hark-cardscroll],
    [data-hark-listscroll] {
      scrollbar-width: none !important;
      scrollbar-color: transparent transparent !important;
    }
    [data-hark-cardscroll]::-webkit-scrollbar,
    [data-hark-listscroll]::-webkit-scrollbar {
      width: 0 !important;
      height: 0 !important;
    }
    [data-hark-rail] {
      position: fixed;
      top: 0;
      right: 0;
      bottom: 0;
      width: 10px;
      z-index: 2147483000;
      opacity: 0;
      pointer-events: none;
      transition: opacity 0.15s ease;
    }
    [data-hark-rail][data-on] {
      opacity: 1;
      pointer-events: auto;
    }
    [data-hark-rail] > i {
      position: absolute;
      right: 3px;
      width: 5px;
      border-radius: 999px;
      background: rgba(148, 163, 184, 0.55);
    }
    [data-hark-rail]:hover > i,
    [data-hark-rail][data-drag] > i {
      background: rgba(100, 116, 139, 0.8);
    }
    /* Hark's virtual list keeps re-estimating the height of unmounted rows, so the scroller's
       scrollHeight swings by thousands of px while scrolling. Scroll anchoring is what keeps the
       text under the cursor still while that happens, so it must stay on for wheel scrolling (Hark
       writes overflow-anchor: auto itself while you are reading) -- turning it off unconditionally
       made the content slide by the full height change instead, which is the "wheel scrolling jumps
       around" report. It still has to be off while the thumb is being dragged, because there the
       browser's compensation fights the drag and the list ends up clamped to the bottom. So the
       override is gated on an interaction marker instead of being always on. */
    html[data-hark-noanchor] [data-testid="message-list"] {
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
  // Every pass rebuilds the complete set of nodes it wants marked and hands it over here; whatever is
  // left in the registry afterwards is unmarked, so a node that Hark moved to another branch cannot
  // keep forcing a width there. Two registries, because a column-chain node and a bubble can never be
  // the same element (the chain lives above the message list), and the bubble pass also runs on its
  // own when a row is mounted while scrolling.
  const colMarks = new Map();
  const msgMarks = new Map();
  function applyMarks(registry, next, sweep) {
    if (sweep !== false) {
      for (const [node, kind] of [...registry]) {
        if (next.has(node)) continue;
        node.removeAttribute('data-hark-' + kind);
        registry.delete(node);
      }
    }
    for (const [node, kind] of next) {
      const previous = registry.get(node);
      if (previous && previous !== kind) node.removeAttribute('data-hark-' + previous);
      node.setAttribute('data-hark-' + kind, '1');
      registry.set(node, kind);
    }
  }

  // Hark keeps more than one chat surface in the document while switching conversations (the
  // outgoing one stays mounted for the transition, and older ones can linger hidden). A plain
  // querySelector therefore answers with whichever happens to come first in DOM order -- which is
  // how the column width used to land on a conversation that was not on screen while the visible one
  // stayed narrow. Every anchor used for layout is picked by visibility instead.
  // Hark also keeps the previous conversations mounted *inside the same chat column* (three stacked
  // _1p406y61 surfaces on a normal switch) and marks the inactive ones with `inert`. Those surfaces
  // are still laid out, so a plain visibility test accepted them and the width landed on a
  // conversation nobody could see -- the visible one went untouched, which is exactly the "switch
  // around and some conversations are right, the rest are back to the original width" symptom.
  function isShown(node) {
    if (!node || !node.isConnected) return false;
    if (node.closest('[inert]')) return false;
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

  // The message list of the conversation that is actually on screen.
  function activeList() {
    return pick('[data-testid="message-list"]');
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
  function applyComposerPointer(pills) {
    const next = [];
    for (const pill of pills) {
      let node = pill.parentElement;
      for (let depth = 0; node && node !== document.body && node !== document.documentElement && depth < 10; depth += 1) {
        const position = getComputedStyle(node).position;
        if (position === 'absolute' || position === 'fixed') break; // the composer tray itself
        if (!next.includes(node)) next.push(node);
        node = node.parentElement;
      }
    }
    for (const node of composerPointerNodes) {
      if (!next.includes(node)) node.removeAttribute('data-hark-passthrough');
    }
    for (const node of next) node.setAttribute('data-hark-passthrough', '1');
    composerPointerNodes = next;
  }

  // `marks` is the map the column pass is building; the composer nodes are part of the same chain, so
  // they are collected into it and applied together (one sweep, no rule can outlive its node).
  // Every mounted surface has its own send box. Marking all of them (instead of only the one that a
  // querySelector happens to return) is what removes the delay after a conversation switch: the box
  // of the surface that is being mounted is already the right width in its first frame.
  function applyComposerWidth(width, columnWidth, marks) {
    const own = marks || new Map();
    const column = pick('[data-testid="chat-column"]');
    const fill = (node) => {
      if (node && own.get(node) !== 'col' && !node.hasAttribute('data-hark-col')) own.set(node, 'fill');
    };
    const chain = (anchor) => {
      let node = anchor;
      for (let depth = 0; node && node !== column && node !== document.body && node !== document.documentElement && depth < 12; depth += 1) {
        // Stop below the row that also holds the chat column: that row carries the column width, and
        // making it 100% would undo it (the send box is a sibling of the column, not a descendant, so
        // this walk used to run all the way up the page).
        if (column && node !== column && node.contains(column)) break;
        fill(node);
        node = node.parentElement;
      }
    };
    const pills = [...document.querySelectorAll('[data-composer-pill]')];
    const target = width ? Math.max(240, Math.min(width, columnWidth || width)) : 0;
    document.documentElement.style.setProperty('--hark-composer-w', target ? target + 'px' : '100%');
    for (const pill of pills) {
      chain(pill);
      // The wrapper of the pill holds the painted background and the pill content side by side.
      const host = pill.parentElement;
      if (!host) continue;
      fill(host);
      if (target && own.get(host) !== 'col' && !host.hasAttribute('data-hark-col')) own.set(host, 'composer');
    }
    const anchor = pills.length ? null : (composeGlass() || chatInput());
    if (anchor) chain(anchor);
    // The composer tray spans the whole column while the pill inside it is narrower, so the empty
    // strips beside the pill sat on top of the message scroller and swallowed pointer events: the
    // bottom ~90px of the scrollbar could not be grabbed. Handing the tray to the scroller (none)
    // and keeping only the pill interactive fixes that with a few nodes, all restored on the next
    // pass -- this is the bounded version of the earlier attempt that walked up to the page root
    // and killed every pointer event on the page.
    applyComposerPointer(pills);
    if (!marks) applyMarks(colMarks, own);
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
  function messageBlocks(list, scope) {
    const sidebar = pick('[data-testid="projects-column"]');
    const input = pick('[data-testid="chat-input"]');
    const pill = pick('[data-composer-pill]');
    const blocks = [];
    // Scoped to the list (or to the freshly mounted row) rather than to the whole document: there are
    // several surfaces mounted at once, so a document-wide scan per list would be paid three times.
    (scope || list || document).querySelectorAll('[data-continuous-fill]').forEach((fill) => {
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

  // Which of those blocks may shrink to its own text. A message's text surface does; a code card, a
  // summary card or an attachment does not -- those are laid out by their own grids and keep the full
  // share, otherwise a short code line would turn the card into a narrow strip. Recognised
  // structurally (the text surface carries the message-text test id, or lives inside a bubble) rather
  // than by the hashed card classes.
  function messageBubbleText(block) {
    if (block.getAttribute('data-testid') === 'message-text') return true;
    return !!block.closest('[data-testid="message-bubble"]');
  }

  // `scope` limits the pass to freshly mounted rows, so a row that appears while scrolling history
  // can be sized in the same task instead of at the next debounced scan. Returns false when a row
  // could not be reached from the message list (layout not ready), which is the signal to retry.
  // Every mounted list is processed, not just the one that is on screen right now: on a conversation
  // switch the incoming surface is already mounted while the outgoing one is still the first match,
  // and waiting for it to become "the" list is exactly the visible delay between the narrow first
  // frame and the widened one.
  function applyMessageWidth(percent, scope) {
    const share = Math.min(100, Math.max(40, percent || 100));
    document.documentElement.style.setProperty('--hark-msg-pct', share + '%');
    const lists = [...document.querySelectorAll('[data-testid="message-list"]')];
    if (!lists.length) return false;
    const marks = new Map();
    let complete = true;
    for (const list of lists) {
      marks.set(list, 'fill');
      // Fill every wrapper between the block and the message list. No depth cap: a single wrapper
      // left at its natural width caps the whole chain (Hark pads one of them by 128px per side).
      for (const block of messageBlocks(list, scope)) {
        // Only a message's text surface shrinks to its content; a code card, a summary card or an
        // attachment is not a bubble and keeps the full share (they are laid out by their own grids,
        // so shrinking them would leave a ragged column of half-width cards).
        marks.set(block, messageBubbleText(block) ? 'msg' : 'msgfull');
        // The wrapper of a message that Hark is still staging through its send-flight animation has
        // to keep sizing itself to the bubble share (the rule above) instead of being stretched to
        // the row like every other wrapper.
        const flight = !!block.parentElement &&
          (block.parentElement.hasAttribute('data-flight-holder') || !!block.querySelector('[data-flight-text]'));
        let node = block.parentElement;
        while (node && node !== list) {
          if (node.hasAttribute('data-hark-col')) {
            complete = false;
            break;
          }
          marks.set(node, flight && node === block.parentElement ? 'flight' : 'fill');
          node = node.parentElement;
        }
        if (node !== list) complete = false;
      }
    }
    // A scoped pass only adds marks; only a full pass clears what dropped out.
    applyMarks(msgMarks, marks, !scope);
    return complete;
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

  // The 聊天 / 项目 switcher has to follow the conversation, not the window: the bar that holds it is
  // full width with `justify-content: center`, so it centres on the window while the column is centred
  // in the space right of the sidebar. Its left edge is computed so that the pill lands on the
  // column's centre line; when the sidebar is collapsed the column is back on the window's centre
  // line and the value falls out as 0 by itself.
  let topBar = null;
  function applyTopBarInset(column) {
    const root = document.documentElement;
    if (!topBar || !topBar.isConnected) {
      const tab = [...document.querySelectorAll('[aria-label="聊天"]')]
        .find((node) => node.parentElement && node.parentElement.querySelector('[aria-label="项目"]'));
      const next = (tab && tab.parentElement && tab.parentElement.parentElement) || null;
      if (topBar && topBar !== next) topBar.removeAttribute('data-hark-topinset');
      topBar = next;
    }
    const rect = column && column.getBoundingClientRect();
    if (!topBar || !rect || rect.width < 40) {
      root.style.setProperty('--hark-top-inset', '0px');
      if (topBar) topBar.removeAttribute('data-hark-topinset');
      topBar = null;
      return;
    }
    topBar.setAttribute('data-hark-topinset', '1');
    // The bar's own box is the frame the pill is centred in; its right edge is what matters, so a
    // scrollbar makes no difference.
    const frame = topBar.parentElement ? topBar.parentElement.getBoundingClientRect() : null;
    const right = frame && frame.width ? frame.right : (document.documentElement.clientWidth || window.innerWidth || 0);
    const inset = Math.round(2 * (rect.left + rect.width / 2) - right);
    root.style.setProperty('--hark-top-inset', Math.max(0, inset) + 'px');
  }

  let columnTop = null;
  function applyColumnWidth(px) {
    const root = document.documentElement;
    const viewport = root.clientWidth || window.innerWidth || 0;
    if (!viewport) return;
    const width = Math.round(Math.min(px, viewport));
    // The value lives on <html>. React never rewrites that element, so the width cannot be lost
    // between two passes even when every marked node is replaced by a new render.
    root.style.setProperty('--hark-col-w', width + 'px');
    const sidebar = pick('[data-testid="projects-column"]');
    const marks = new Map();
    // Collects the chain from a node up to the row that also holds the sidebar, marking everything as
    // a filler. `stopAt` bounds a second walk to the top the first one already found.
    const walkUp = (base, stopAt) => {
      let highest = null;
      let element = base;
      for (let depth = 0; element && element !== document.body && element !== document.documentElement && depth < 24; depth += 1) {
        if (stopAt && element === stopAt) {
          highest = element;
          break;
        }
        // The stack stops right below the row that also holds the sidebar; never resize that row.
        if (sidebar && element !== sidebar && element.contains(sidebar)) break;
        if (element !== sidebar) {
          marks.set(element, 'fill');
          highest = element;
        }
        element = element.parentElement;
      }
      return highest;
    };
    // Walk up from the conversation that is on screen -- not from a bare querySelector, because the
    // abandoned surfaces inside the same column are still laid out and would win the race. The send
    // box is a sibling of the message column under the same stack, so its walk adds the wrappers the
    // list does not cover; it is bounded to the list's top so it can never move the fixed width above
    // the stack (which would leave the send box tray as wide as the page).
    const list = activeList();
    let topmost = list ? walkUp(list) : null;
    const glass = composeGlass();
    if (glass) topmost = walkUp(glass, topmost) || topmost;
    if (!marks.size || !topmost) return;
    // The fixed width is applied at exactly one node; everything below it, including the chat column
    // (which is shared by every mounted surface), only has to say 100%, so the two rules never fight
    // over an element.
    marks.set(topmost, 'col');
    // Only the outer node is centred; inner nodes are already as wide as their parent. Hark's sidebar
    // is an absolutely positioned gutter that takes no flow space, so auto margins centre the column
    // over the whole viewport and leave unequal gaps around it. Centre it in the area that is
    // actually left of the sidebar instead.
    const parent = topmost.parentElement;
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
    root.style.setProperty('--hark-col-ml', offset === null ? 'auto' : offset + 'px');
    root.style.setProperty('--hark-col-mr', 'auto');
    // Never a flex-basis in a column flexbox: there it would mean that many px of *height*, so the
    // marker is only set when the parent really is a row flexbox.
    const parentStyle = parent ? getComputedStyle(parent) : null;
    const rowFlex = !!(parentStyle && parentStyle.display.includes('flex') && (parentStyle.flexDirection || 'row').startsWith('row'));
    if (rowFlex) topmost.setAttribute('data-hark-colflex', '1');
    else topmost.removeAttribute('data-hark-colflex');
    if (columnTop && columnTop !== topmost) columnTop.removeAttribute('data-hark-colflex');
    columnTop = topmost;
    // Everything above the column keeps its natural size, but must not cap it.
    let ancestor = parent;
    while (ancestor && ancestor !== document.body && ancestor !== document.documentElement) {
      marks.set(ancestor, 'fill');
      ancestor = ancestor.parentElement;
    }
    applyComposerWidth(composerTarget, width, marks);
    applyMarks(colMarks, marks);
    applyTopBarInset(topmost);
    if (layoutDebug()) {
      const stack = list ? list.firstElementChild : null;
      console.info('[布局] 应用列宽', {
        目标: width,
        根: String(topmost.className || '').slice(0, 40),
        实测: Math.round(topmost.getBoundingClientRect().width),
        可见: isShown(topmost),
        标记数: marks.size,
        列表: list ? Math.round(list.getBoundingClientRect().width) : null,
        内层: stack ? Math.round(stack.getBoundingClientRect().width) : null,
        消息宽: messageTarget,
      });
    }
    applyMessageWidth(messageTarget);
  }

  // React (and framer-motion's whole-attribute rewrites) can replace a marked node at any time, and
  // nothing would re-apply it until the next DOM change. The check reads the column and the message
  // list that are actually on screen -- after a conversation switch the list is a different element
  // from the one remembered here, so an identity check would miss it -- and also verifies that the
  // list still carries its marker, which is what catches a surface that was mounted between passes.
  setInterval(() => {
    if (!chatTarget) return;
    const viewport = document.documentElement.clientWidth || window.innerWidth || 0;
    const want = Math.round(Math.min(chatTarget, viewport));
    const column = pick('[data-testid="chat-column"]');
    const list = activeList();
    if (!column || !list) return;
    const got = Math.round(column.getBoundingClientRect().width);
    const marked = column.hasAttribute('data-hark-fill') && list.hasAttribute('data-hark-fill');
    if (!marked || Math.abs(got - want) > 2) {
      if (layoutDebug()) console.info('[布局] 自检：列宽', got, '目标', want, '标记', marked, '→ 重新应用');
      applyColumnWidth(chatTarget);
      return;
    }
    // The column can be right while the messages inside it are still at Hark's default width, so the
    // share is checked on a sample. The share is a ceiling, not a target -- a bubble narrower than it
    // is the normal case, because it shrinks to its text -- so only a bubble that sticks out past the
    // share means the last pass ran before layout settled.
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
      if (blockWidth - hostWidth * share > 8) {
        if (layoutDebug()) console.info('[布局] 自检：气泡宽', Math.round(blockWidth), '超过上限', Math.round(hostWidth * share), '→ 重新应用');
        scheduleMessageWidth();
        break;
      }
    }
  }, 700);

  // A flight wrapper is normally gone within a few hundred ms (Hark swaps it for a plain bubble).
  // When it is still there a second later the swap did not happen, and only then is its inline
  // clip-path stale enough to drop -- doing that straight away would also change the shape of the
  // copy that is genuinely still flying.
  const flightSeen = new Map();
  const flightStuck = new Set();
  const FLIGHT_STUCK_AFTER = 1200;
  setInterval(() => {
    const now = performance.now();
    const holders = new Set(document.querySelectorAll('[data-hark-flight]'));
    for (const node of holders) {
      if (!flightSeen.has(node)) {
        flightSeen.set(node, now);
        continue;
      }
      if (now - flightSeen.get(node) < FLIGHT_STUCK_AFTER) continue;
      node.setAttribute('data-hark-flight-stuck', '1');
      flightStuck.add(node);
      flightSeen.delete(node);
    }
    for (const node of flightSeen.keys()) if (!holders.has(node)) flightSeen.delete(node);
    for (const node of flightStuck) {
      if (holders.has(node) && node.isConnected) continue;
      node.removeAttribute('data-hark-flight-stuck');
      flightStuck.delete(node);
    }
  }, 500);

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
    const mark = ['col', 'fill', 'msg', 'msgfull', 'flight', 'composer'].find((kind) => node.hasAttribute('data-hark-' + kind)) || '-';
    return `<${node.tagName.toLowerCase()}${testid ? `[${testid}]` : ''}${name ? '.' + name : ''} 实测${Math.round(node.getBoundingClientRect().width)} 标${mark} display:${style.display} dir:${style.flexDirection}>`;
  }

  function describeMessages() {
    const blocks = messageBlocks(activeList());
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
      const list = activeList();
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
    const list = activeList();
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

  // Scroll anchoring is switched off only while the scrollbar is being dragged (see the stylesheet
  // note); the tail keeps it off for the moment after the release, which is when the virtualiser
  // settles the rows it mounted during the drag. A pointer press anywhere in the list also counts:
  // a native scrollbar press targets the scroller itself, so there is no cheaper discriminator.
  const NO_ANCHOR_TAIL = 500;
  let noAnchorTimer = 0;
  function holdNoAnchor() {
    clearTimeout(noAnchorTimer);
    noAnchorTimer = 0;
    document.documentElement.setAttribute('data-hark-noanchor', '');
  }
  function releaseNoAnchor() {
    clearTimeout(noAnchorTimer);
    noAnchorTimer = setTimeout(() => {
      noAnchorTimer = 0;
      document.documentElement.removeAttribute('data-hark-noanchor');
    }, NO_ANCHOR_TAIL);
  }
  const insideList = (node) => !!node && typeof node.closest === 'function' && !!node.closest('[data-testid="message-list"]');
  document.addEventListener('pointerdown', (event) => {
    if (insideList(event.target)) holdNoAnchor();
  }, true);
  document.addEventListener('mousedown', (event) => {
    if (insideList(event.target)) holdNoAnchor();
  }, true);
  document.addEventListener('pointerup', releaseNoAnchor, true);
  document.addEventListener('pointercancel', releaseNoAnchor, true);
  // Safety net: a release that happens outside the window never reaches pointerup here, but the next
  // bare pointer move proves the button is gone.
  document.addEventListener('pointermove', (event) => {
    if (event.buttons === 0 && noAnchorTimer === 0 && document.documentElement.hasAttribute('data-hark-noanchor')) {
      releaseNoAnchor();
    }
  }, { capture: true, passive: true });
  window.addEventListener('blur', releaseNoAnchor);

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
    const sideOf = (element) => {
      const align = getComputedStyle(element).alignSelf;
      if (align === 'flow-end' || align === 'flex-end' || align === 'end' || align === 'self-end') return 'user';
      if (align === 'flow-start' || align === 'flex-start' || align === 'start' || align === 'self-start') return 'assistant';
      return null;
    };
    const own = sideOf(text);
    if (own) return own;
    // A message Hark is still staging through its send-flight wrapper does not answer above: the
    // wrapper's text carries a class that resets align-self to auto, and the wrapper around it is
    // width: 100% once the fill markers are applied, so the geometry test below cannot decide either
    // and the bubble kept whatever role the first frame produced -- a message that then stayed in the
    // assistant palette for good. The wrapper itself is a flex item that still names the side, so
    // take the first ancestor of the text that does.
    for (let node = text.parentElement; node && node !== bubble; node = node.parentElement) {
      const side = sideOf(node);
      if (side) return side;
    }
    const list = bubble.closest('[data-testid="message-list"]') || activeList();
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

  // ---- window-edge scrollbars --------------------------------------------------------------------
  // The conversation and an opened card both scroll inside a column that is centred in the window, so
  // their own scrollbars sit in the middle of the screen, and a native scrollbar cannot leave its
  // element. Each surface therefore gets its own rail pinned to the window's right edge, bound
  // separately -- one scroll listener each, so switching between them costs nothing and the thumb of
  // the surface on screen never lags behind a re-bind. Only one rail is visible at a time: while a
  // card is open the conversation is behind it, so the list's rail steps aside and comes back.
  //
  // The rails are not identical on purpose. The conversation is virtualised and re-measures rows
  // while it scrolls, so dragging its thumb has to switch scroll anchoring off for the drag (the
  // protection the native thumb used to get). An opened card is fully rendered, so its rail leaves
  // that alone.
  const RAIL_PAD = 8;

  function createRail(options) {
    const rail = {
      id: options.id,
      marker: options.marker,
      noAnchor: options.noAnchor === true,
      host: null,
      thumb: null,
      target: null,
      drag: null,
      hidden: false,
    };
    rail.onScroll = () => paintRail(rail);
    return rail;
  }

  function railHost(rail) {
    if (rail.host) return rail.host;
    const host = document.createElement('div');
    host.id = rail.id;
    host.setAttribute('data-hark-rail', '');
    host.setAttribute('aria-hidden', 'true');
    const thumb = document.createElement('i');
    host.append(thumb);
    host.addEventListener('pointerdown', (event) => railDown(rail, event));
    host.addEventListener('pointermove', (event) => railMove(rail, event));
    host.addEventListener('pointerup', () => railUp(rail));
    host.addEventListener('pointercancel', () => railUp(rail));
    document.documentElement.append(host);
    rail.host = host;
    rail.thumb = thumb;
    return host;
  }

  function viewportHeight() {
    return window.innerHeight || document.documentElement.clientHeight || 0;
  }

  function railThumbBox(rail) {
    const target = rail.target;
    if (!target) return null;
    const track = Math.max(0, viewportHeight() - RAIL_PAD * 2);
    const range = target.scrollHeight - target.clientHeight;
    if (!(range > 0) || !(track > 0)) return null;
    const size = Math.max(36, Math.round(track * (target.clientHeight / target.scrollHeight)));
    const room = Math.max(1, track - size);
    const offset = Math.round(room * Math.min(1, Math.max(0, target.scrollTop / range)));
    return { top: RAIL_PAD + offset, size, range };
  }

  function paintRail(rail) {
    if (!rail.host) return;
    const box = rail.hidden ? null : railThumbBox(rail);
    if (!box) {
      rail.host.removeAttribute('data-on');
      rail.host.removeAttribute('data-drag');
      rail.thumb.style.height = '0px';
      return;
    }
    rail.host.setAttribute('data-on', '');
    rail.thumb.style.top = box.top + 'px';
    rail.thumb.style.height = box.size + 'px';
  }

  function bindRail(rail, node) {
    if (node === rail.target) return;
    if (rail.target) {
      rail.target.removeEventListener('scroll', rail.onScroll);
      rail.target.removeAttribute(rail.marker);
    }
    rail.target = node;
    if (node) {
      node.addEventListener('scroll', rail.onScroll, { passive: true });
      node.setAttribute(rail.marker, '');
      railHost(rail);
    }
    paintRail(rail);
  }

  function railDown(rail, event) {
    if (event.button !== 0 || !rail.target || !rail.host) return;
    const box = railThumbBox(rail);
    if (!box) return;
    event.preventDefault();
    event.stopPropagation();
    if (rail.noAnchor) holdNoAnchor();
    // The visible thumb is 5px wide inside a 10px rail, so "was the press on the thumb" has to be
    // asked in the thumb's own band, not of the event target: a press a couple of pixels beside or
    // just above/below it is still a grab, and grabbing must not move the thumb -- it keeps the
    // offset and follows the pointer. Only a press clearly away from the thumb jumps it to the
    // pointer, the way a native track click does.
    const grab = 8;
    const onThumb = event.clientY >= box.top - grab && event.clientY <= box.top + box.size + grab;
    const room = Math.max(1, viewportHeight() - RAIL_PAD * 2 - box.size);
    if (!onThumb) {
      const ratio = Math.min(1, Math.max(0, (event.clientY - RAIL_PAD - box.size / 2) / room));
      rail.target.scrollTop = ratio * box.range;
    }
    rail.drag = { y: event.clientY, from: rail.target.scrollTop, range: box.range, room, node: rail.target };
    rail.host.setAttribute('data-drag', '');
    try { rail.host.setPointerCapture(event.pointerId); } catch {}
  }

  function railMove(rail, event) {
    if (!rail.drag) return;
    rail.drag.node.scrollTop = rail.drag.from + ((event.clientY - rail.drag.y) / rail.drag.room) * rail.drag.range;
  }

  function railUp(rail) {
    if (!rail.drag) return;
    rail.drag = null;
    rail.host?.removeAttribute('data-drag');
    if (rail.noAnchor) releaseNoAnchor();
  }

  const listRail = createRail({ id: 'hark-list-scroll', marker: 'data-hark-listscroll', noAnchor: true });
  const cardRail = createRail({ id: 'hark-card-scroll', marker: 'data-hark-cardscroll' });
  let cardScrollerCache = null;
  let railRetries = 0;

  const overflows = (node) => !!node && node.scrollHeight - node.clientHeight > 8;

  // Deepest overflow scroller inside the reader -- the card's body, not the fixed panel around it.
  // Discovered from the live tree because the classes are hashes; the result is cached, so the walk
  // only runs when a card opens or its scroller is swapped.
  function findCardScroller(reader) {
    let best = null;
    let bestRange = 24;
    const consider = (node) => {
      const range = node.scrollHeight - node.clientHeight;
      if (range <= bestRange) return;
      const style = getComputedStyle(node);
      if (!/(auto|scroll|overlay)/.test(style.overflowY)) return;
      best = node;
      bestRange = range;
    };
    consider(reader);
    for (const node of reader.querySelectorAll('*')) consider(node);
    // The panel is fixed-height, so the scroller is normally inside it; if a future layout moves it
    // into one of the wrappers around the reader, the next few ancestors still answer.
    if (!best) {
      for (let node = reader.parentElement, depth = 0; node && node !== document.body && depth < 4; node = node.parentElement, depth += 1) {
        consider(node);
      }
    }
    return best;
  }

  // Hark does not unmount the reader when a card closes: it animates the panel out first and only
  // drops the node afterwards (about half a second later). Mere presence therefore cannot answer
  // "is a card open", which is why the card's rail used to sit there while the conversation's rail
  // waited for the unmount. The card is open while it is shown (not inert, not display/visibility
  // hidden, not sized to nothing) *and* has not started fading out: the chain's opacity is compared
  // against the highest value seen since it settled, so the close is detected on the first frame of
  // the fade instead of at its end. A frame loop runs only while a reader exists.
  const READER_SELECTOR = '[data-testid="summary-reader"], [data-testid$="-reader"]';
  let cardSettled = false;
  let settledOpacity = 0;
  let cardVerdict = null;
  let cardWatch = 0;

  function readerNode() {
    for (const node of document.querySelectorAll(READER_SELECTOR)) {
      if (node.isConnected) return node;
    }
    return null;
  }

  // Lowest opacity from the reader up to <html>: the exit animation may run on any wrapper.
  function chainOpacity(node) {
    let value = 1;
    for (let current = node, depth = 0; current && current !== document.documentElement && depth < 8; current = current.parentElement, depth += 1) {
      const opacity = Number(getComputedStyle(current).opacity);
      if (Number.isFinite(opacity) && opacity < value) value = opacity;
    }
    return value;
  }

  function cardVisible(reader) {
    if (!reader) return false;
    if (!cardSettled) {
      // Opening: the panel can still be transparent or unmeasured for a frame or two. Hold the card
      // rail (it simply has no thumb yet) instead of flashing the list rail on and off.
      if (isShown(reader)) {
        cardSettled = true;
        settledOpacity = chainOpacity(reader);
      }
      return true;
    }
    if (!isShown(reader)) return false;
    const opacity = chainOpacity(reader);
    if (opacity > settledOpacity) settledOpacity = opacity;
    return opacity > settledOpacity * 0.75;
  }

  function watchCard() {
    if (cardWatch) return;
    cardWatch = requestAnimationFrame(() => {
      cardWatch = 0;
      const reader = readerNode();
      const verdict = reader ? (cardVisible(reader) ? 'open' : 'closed') : 'none';
      if (verdict !== cardVerdict) {
        cardVerdict = verdict;
        syncRails();
      }
      if (reader) watchCard();
    });
  }

  function syncRails() {
    const reader = readerNode();
    const visible = cardVisible(reader);
    let card = null;
    if (reader) {
      // Discovered even while the panel is fading out: unbinding would tear the marker off the card's
      // scroller mid-animation and flash its native bar. The rail is simply not painted while closed.
      card = cardScrollerCache;
      if (!card || !card.isConnected || !reader.contains(card) || !overflows(card)) card = findCardScroller(reader);
      cardScrollerCache = card;
    } else {
      cardScrollerCache = null;
      cardSettled = false;
      settledOpacity = 0;
    }
    bindRail(cardRail, card);
    // Bound once and kept: re-adding the marker would resize the list under the cursor and make the
    // conversation jump (closing a card used to do exactly that).
    bindRail(listRail, activeList());
    listRail.hidden = visible;
    cardRail.hidden = !visible;
    cardVerdict = reader ? (visible ? 'open' : 'closed') : 'none';
    paintRail(cardRail);
    paintRail(listRail);
    if (reader) watchCard();
    // A card can mount before its body has any height (the panel is often still animating in), so
    // there is nothing measurable to bind on that first frame. Look again on the next frames rather
    // than waiting for the debounced scan, which would leave the wrong rail on screen right after
    // the click.
    if (visible && !card && railRetries < 4) {
      railRetries += 1;
      requestAnimationFrame(() => syncRails());
    } else if (!visible || card) {
      railRetries = 0;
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
    syncRails();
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
  // A mounted or unmounted conversation list or card reader has to re-point the rails in this frame:
  // waiting for the debounced scan left the wrong rail on screen for up to 400ms after a card opened
  // or closed, and a freshly mounted list did not carry its marker yet. The selector runs only on
  // element subtrees that actually had children, so streaming text nodes stay cheap.
  const RAIL_TARGETS = '[data-testid="message-list"], [data-testid$="-reader"]';
  const touchesRail = (node) => {
    if (typeof node.matches !== 'function') return false;
    if (node.matches(RAIL_TARGETS)) return true;
    return node.childElementCount > 0 && !!node.querySelector(RAIL_TARGETS);
  };

  new MutationObserver((records) => {
    let rails = false;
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
        if (!rails && touchesRail(node)) rails = true;
      }
      for (const node of record.removedNodes) {
        if (!rails && node.nodeType === 1 && touchesRail(node)) rails = true;
      }
    }
    if (rails) syncRails();
  }).observe(document.documentElement, { childList: true, subtree: true });
  scan();
  // Hark mounts React after document_idle and rewrites whole style attributes, so a pass that runs
  // before that measures an unfinished layout. Re-run a few times once layout and fonts settle.
  for (const delay of [250, 700, 1500, 3000]) setTimeout(scan, delay);
  window.addEventListener('load', () => setTimeout(scan, 200));
  document.documentElement?.setAttribute('data-hark-content', '1');
  console.info('[Hark 额度与壁纸] content fix active');
})();
