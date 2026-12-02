// In-page quota widget (isolated world). Replaces the 491 KB React bundle with a small native
// implementation that speaks the same message protocol as quota-observer.js and background.js.
// Only DOM APIs and text nodes are used; Hark data is never inserted as HTML.
(() => {
  if (globalThis.__harkQuotaWidgetLoaded) return;
  globalThis.__harkQuotaWidgetLoaded = true;
  if (document.getElementById('hark-quota-widget')) return;

  const format = globalThis.HarkQuotaFormat;
  if (!format) return;
  const { meterView, timeOnly } = format;

  const POSITION_KEY = 'hark-quota-widget-position';
  // Collapsed flag plus the "a read was skipped while collapsed" flag; both have to survive a reload.
  const STATE_KEY = 'hark-quota-widget-state';
  const CSS = `
    .panel {
      position: relative;
      width: 260px;
      box-sizing: border-box;
      color: #182135;
      background: rgba(255, 255, 255, 0.97);
      border: 1px solid #dfe5ef;
      border-radius: 12px;
      box-shadow: 0 8px 24px rgba(15, 23, 42, 0.16);
      backdrop-filter: blur(10px);
      font: 12px/1.5 "Segoe UI", "Microsoft YaHei", system-ui, sans-serif;
      overflow: hidden;
      user-select: none;
    }
    .head { display: flex; align-items: center; gap: 6px; padding: 8px 10px; cursor: move; }
    .dot { width: 6px; height: 6px; border-radius: 50%; background: #94a3b8; flex: none; }
    .panel[data-state="ready"] .dot { background: #16a34a; }
    .panel[data-state="signed-out"] .dot { background: #f59e0b; }
    .panel[data-state="error"] .dot { background: #dc2626; }
    .email { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 600; }
    .icon {
      flex: none; width: 18px; height: 18px; padding: 0; border: 0; border-radius: 4px;
      background: transparent; color: inherit; font: inherit; line-height: 18px; cursor: pointer;
    }
    .icon:hover { background: rgba(100, 116, 139, 0.14); }
    .body { display: grid; gap: 6px; padding: 0 10px 6px; }
    .meter { display: grid; gap: 2px; }
    .label { display: flex; justify-content: space-between; gap: 8px; }
    .label b { font-weight: 600; }
    .label span { color: #475569; font-variant-numeric: tabular-nums; }
    .bar { height: 5px; border-radius: 999px; background: #e8efff; overflow: hidden; }
    .bar i { display: block; height: 100%; background: #2c63e4; border-radius: 999px; }
    .bar.low i { background: #d97706; }
    .bar.empty i { background: #dc2626; }
    .sub { color: #64748b; font-size: 11px; }
    .message { margin: 0; color: #64748b; font-size: 11px; overflow-wrap: anywhere; }
    .message.bad { color: #dc2626; }
    .foot { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 6px 10px 8px; }
    .stamp { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: #64748b; font-size: 10px; }
    .action {
      flex: none; border: 0; border-radius: 6px; background: #eef3ff; color: #1d4ed8;
      padding: 2px 8px; font: inherit; font-size: 11px; cursor: pointer;
    }
    .action:disabled { opacity: 0.55; cursor: default; }
    .panel.collapsed { width: fit-content; }
    .panel.collapsed .head { width: max-content; }
    .panel.collapsed .email { flex: 0 0 auto; }
    .panel.collapsed .body, .panel.collapsed .foot { display: none; }
    @media (prefers-color-scheme: dark) {
      .panel { color: #e6ecf7; background: rgba(17, 26, 39, 0.97); border-color: #263349; }
      .label span { color: #a9b8cd; }
      .bar { background: #1d2b45; }
      .sub, .message, .stamp { color: #93a3ba; }
      .action { background: #1d2b45; color: #9db8ff; }
      .icon:hover { background: rgba(148, 163, 184, 0.18); }
    }
  `;

  const state = {
    account: null,
    view: null,
    notice: '',
    pending: false,
    reading: false,
    collapsed: false,
    hidden: false,
    // A read that the normal rules called for was skipped because the panel is collapsed; the next
    // expansion performs it once.
    dirty: false,
  };

  const node = (tag, className, text) => {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (text != null) element.textContent = text;
    return element;
  };

  const host = document.createElement('div');
  host.id = 'hark-quota-widget';
  host.style.cssText = 'all:initial;position:fixed;right:16px;bottom:16px;z-index:2147483647;display:block;';
  const shadow = host.attachShadow({ mode: 'open' });
  const style = document.createElement('style');
  style.textContent = CSS;
  shadow.append(style);

  const panel = node('section', 'panel');
  panel.dataset.state = 'loading';
  const head = node('header', 'head');
  const dot = node('span', 'dot');
  const email = node('span', 'email', '正在读取…');
  const collapse = node('button', 'icon', '−');
  collapse.type = 'button';
  collapse.setAttribute('aria-label', '折叠额度悬浮窗');
  collapse.title = '折叠';
  head.append(dot, email, collapse);

  const body = node('div', 'body');
  const meters = node('div', 'meters');
  const message = node('p', 'message');
  message.style.display = 'none';
  body.append(meters, message);

  const foot = node('footer', 'foot');
  const stamp = node('span', 'stamp');
  const refresh = node('button', 'action', '刷新');
  refresh.type = 'button';
  foot.append(stamp, refresh);
  panel.append(head, body, foot);
  shadow.append(panel);

  function render() {
    const view = state.view;
    const summary = view?.record?.summary || view?.lastKnown?.record?.summary || null;
    const signedOut = view?.state === 'signed-out';
    const errored = view?.state === 'error' || (!summary && !!state.notice);
    panel.dataset.state = signedOut ? 'signed-out' : errored ? 'error' : summary ? 'ready' : 'loading';
    email.textContent = '额度';
    email.title = state.account?.email || (signedOut ? '未登录 Hark' : '');
    panel.classList.toggle('collapsed', state.collapsed);
    collapse.textContent = state.collapsed ? '+' : '−';
    collapse.setAttribute('aria-label', state.collapsed ? '展开额度悬浮窗' : '折叠额度悬浮窗');
    collapse.title = state.collapsed ? '展开' : '折叠';

    meters.replaceChildren();
    if (summary) {
      meters.append(meterNode(meterView('每日', summary.daily, summary.unlimited)));
      meters.append(meterNode(meterView('额度池', summary.pool, summary.unlimited)));
    }
    const errorText = state.notice || view?.error?.message || (signedOut ? '请先在 hark.com 登录' : '');
    message.textContent = errorText;
    message.className = 'message' + (errorText ? ' bad' : '');
    message.style.display = errorText ? '' : 'none';
    stamp.textContent = summary && view?.record?.checkedAt ? '读取于 ' + timeOnly(view.record.checkedAt) : '';
    refresh.disabled = state.reading;
    refresh.textContent = state.reading ? '读取中…' : '刷新';
    host.style.display = state.hidden ? 'none' : 'block';
  }

  function meterNode(meter) {
    const wrap = node('div', 'meter');
    const label = node('div', 'label');
    label.append(node('b', null, meter.label), node('span', null, meter.remainingText));
    wrap.append(label);
    if (!meter.unlimited) {
      const bar = node('div', 'bar' + (meter.barClass ? ' ' + meter.barClass : ''));
      const fill = document.createElement('i');
      fill.style.width = (meter.ratio * 100).toFixed(1) + '%';
      bar.append(fill);
      wrap.append(bar);
    }
    if (meter.foot) wrap.append(node('div', 'sub', meter.foot));
    return wrap;
  }

  async function send(message) {
    if (!chrome.runtime?.id) throw new Error('扩展已更新，请刷新页面');
    const response = await chrome.runtime.sendMessage(message);
    if (!response?.ok) throw new Error(response?.error || '扩展连接中断');
    return response.result;
  }

  // mode: 'cache'  -- show whatever the background already has (tab switched back, widget re-shown)
  //       'open'   -- first paint of this page: the background reads once if the stored value is old
  //       'defer'  -- same question, answered without reading (used while the panel is collapsed)
  //       'manual' -- the 刷新 button
  // Only a mode that can actually hit the network touches the button, so switching tabs no longer
  // makes the widget look like it is reloading. Returns the background's answer, if any.
  async function query(mode) {
    if (state.hidden || state.pending || !chrome.runtime?.id) return null;
    const reading = mode === 'open' || mode === 'manual';
    state.pending = true;
    if (reading) {
      state.reading = true;
      render();
    }
    let result = null;
    try {
      result = await send({
        type: 'page-quota',
        force: mode === 'manual',
        opened: mode === 'open' || mode === 'defer',
        defer: mode === 'defer',
      });
      if (result?.active === false) state.hidden = true;
      else if (result?.busy) state.notice = '正在读取…';
      else if (result?.view) applyView(result.view);
      else state.notice = '暂无额度数据';
    } catch (error) {
      state.notice = error.message;
    } finally {
      state.pending = false;
      state.reading = false;
      render();
    }
    return result;
  }

  function applyView(view) {
    if (!view || typeof view !== 'object') return;
    state.view = view;
    if (view.account && typeof view.account.email === 'string') state.account = view.account;
    if (view.state === 'signed-out') state.account = null;
    state.notice = '';
    render();
  }

  // quota-observer.js emits read-only projections as JSON on a page event.
  function handleObservation(observation) {
    if (!observation || typeof observation !== 'object') return;
    const startedAt = observation.startedAt;
    if (!Number.isFinite(startedAt) || startedAt > Date.now() + 1e3 || Date.now() - startedAt > 6e4) return;
    const { type } = observation;
    if (type === 'session' || type === 'summary') {
      void send({ type: 'page-quota-observed', observation }).then((result) => {
        if (result?.view) applyView(result.view);
      }).catch(() => {});
    } else if (type === 'reply') {
      // Only a finished assistant message is worth a quota read. The user's own send/tool traffic and
      // Hark's user-event stream used to be forwarded as well, and each of those cost a status request
      // in the background just to decide whether to keep a polling alarm alive.
      // Collapsed: request nothing, just remember that the read is owed.
      if (state.collapsed) {
        markDirty();
        return;
      }
      const message = { type: 'page-quota-activity', reason: 'reply', activityAt: startedAt };
      if (typeof observation.replyKey === 'string' && observation.replyKey.length <= 1024) message.replyKey = observation.replyKey;
      void send(message).then((result) => {
        if (result?.view) applyView(result.view);
      }).catch(() => {});
    } else if (type === 'projects') {
      void send({ type: 'page-quota-projects', observation }).catch(() => {});
    }
  }

  function clampPosition(left, top) {
    const rect = host.getBoundingClientRect();
    const width = rect.width || 260;
    const height = rect.height || 140;
    return {
      left: Math.max(0, Math.min(Math.round(left), Math.max(0, innerWidth - width))),
      top: Math.max(0, Math.min(Math.round(top), Math.max(0, innerHeight - height))),
    };
  }

  function applyPosition(position) {
    if (!position || !Number.isFinite(position.left) || !Number.isFinite(position.top)) return;
    const next = clampPosition(position.left, position.top);
    host.style.right = 'auto';
    host.style.bottom = 'auto';
    host.style.left = next.left + 'px';
    host.style.top = next.top + 'px';
  }

  // Re-clamp the panel against its *current* size. The panel is anchored by its left edge, so
  // expanding it while it sits on the right edge runs off screen (its right half becomes unreachable)
  // until something drags it back; the same goes for a taller panel at the bottom edge. Called after
  // every size change, and the clamped value is persisted so a reload lands in the same place.
  function anchorPosition() {
    if (!host.style.left) return;  // still on the default right/bottom anchor, nothing to clamp
    const rect = host.getBoundingClientRect();
    applyPosition({ left: rect.left, top: rect.top });
    savePosition();
  }

  function savePosition() {
    const rect = host.getBoundingClientRect();
    chrome.storage.local.set({ [POSITION_KEY]: { left: Math.round(rect.left), top: Math.round(rect.top) } }).catch(() => {});
  }

  function saveState() {
    chrome.storage.local.set({ [STATE_KEY]: { collapsed: state.collapsed, dirty: state.dirty } }).catch(() => {});
  }

  // A read was due but the panel is collapsed: remember it instead of requesting, so the expansion
  // does exactly the one read that was skipped.
  function markDirty() {
    if (state.dirty) return;
    state.dirty = true;
    saveState();
  }

  // First paint: normally asks for a read when the stored value is getting old. Collapsed asks the
  // same question with `defer`, which answers without touching the network.
  // A tab that is restored in the background answers `active: false` and the widget stays hidden, so
  // the decision is retried the first time the tab is actually shown.
  let openedOnce = false;
  async function openOnce() {
    if (openedOnce) return query('cache');
    const result = state.collapsed ? await query('defer') : await query('open');
    if (result?.active === false) return result;
    openedOnce = true;
    if (state.collapsed && result?.shouldRead) markDirty();
    return result;
  }

  // Opening the panel: catch up on the skipped read (or just show the stored value).
  async function revealPanel() {
    if (!state.dirty) return query('cache');
    const result = await query('manual');
    if (result?.view) {
      state.dirty = false;
      saveState();
    }
  }

  let drag = null;
  // The collapse button sits inside the drag handle; without this guard pointer capture on the
  // header swallows its click.
  collapse.addEventListener('pointerdown', (event) => event.stopPropagation());
  head.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    if (event.target && event.target.tagName === 'BUTTON') return;
    const rect = host.getBoundingClientRect();
    drag = { dx: event.clientX - rect.left, dy: event.clientY - rect.top };
    try { head.setPointerCapture(event.pointerId); } catch {}
    event.preventDefault();
  });
  head.addEventListener('pointermove', (event) => {
    if (!drag) return;
    applyPosition({ left: event.clientX - drag.dx, top: event.clientY - drag.dy });
  });
  const endDrag = () => {
    if (!drag) return;
    drag = null;
    savePosition();
  };
  head.addEventListener('pointerup', endDrag);
  head.addEventListener('pointercancel', endDrag);

  collapse.addEventListener('click', () => {
    state.collapsed = !state.collapsed;
    render();
    saveState();
    // The panel is anchored by its left edge, so growing it on the right edge would push it out of
    // the window; snapping it back here is what makes an expansion at the edge stay visible.
    anchorPosition();
    if (!state.collapsed) void revealPanel();
  });
  refresh.addEventListener('click', () => void query('manual'));

  document.addEventListener('hark-quota-observation', (event) => {
    const detail = event.detail;
    if (typeof detail !== 'string' || detail.length > 262144) return;
    try {
      handleObservation(JSON.parse(detail));
    } catch {}
  });

  chrome.runtime.onMessage.addListener((message) => {
    if (!message || typeof message !== 'object') return;
    if (message.type === 'page-quota-updated') {
      if (message.view) applyView(message.view);
      return;
    }
    if (message.type === 'page-quota-visibility') {
      state.hidden = message.visible === false;
      render();
      if (!state.hidden) void openOnce();
    }
  });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      render();
      return;
    }
    void openOnce();
  });

  window.addEventListener('keydown', (event) => {
    if (event.repeat || event.isComposing || !event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.shiftKey || event.code !== 'KeyQ') return;
    event.preventDefault();
    event.stopPropagation();
    if (chrome.runtime?.id) chrome.runtime.sendMessage({ type: 'page-shortcut', action: 'open-popup' }).catch(() => {});
  }, true);

  addEventListener('resize', () => {
    const rect = host.getBoundingClientRect();
    if (host.style.left) applyPosition({ left: rect.left, top: rect.top });
  });

  document.documentElement.append(host);
  render();
  // The collapsed flag has to be known before the first request decides anything: a collapsed panel
  // must not read at all, it only records that a read is owed.
  void chrome.storage.local.get([POSITION_KEY, STATE_KEY]).then((stored) => {
    const saved = stored[STATE_KEY];
    // The collapsed flag has to be restored *before* the stored position is clamped: the panel is
    // ~70px wide when collapsed and 260px when expanded, so clamping a collapsed panel with the
    // expanded width pulled it ~190px away from the right edge on every reload, and the position
    // saved that way no longer matched where the panel actually sat.
    if (saved && saved.collapsed === true) state.collapsed = true;
    if (saved && saved.dirty === true) state.dirty = true;
    render();
    applyPosition(stored[POSITION_KEY]);
  }).catch(() => {}).then(() => openOnce());
  document.dispatchEvent(new Event('hark-quota-replay'));
  setInterval(() => {
    if (!document.hidden && !state.hidden) render();
  }, 60000);
})();
