/* Hark 滚动守卫（MAIN world）
 *
 * 解决的问题：你按住滚动条往上拖、或者往上读的时候，Hark 会突然把你按回最底部。
 *
 * 原因（来自 Hark 自己的一段虚拟列表代码）：
 *   settle() 里  (内容高度变了 || cutOwed) && this.pinned()  →  followEdge()
 *   followEdge() → followCuts(高度变化 <= 0) ? cutTo(pinnedTopPx()) : springTo(...)
 * 也就是说：只要它认为你还"贴底"（isAtBottom），而内容高度又变矮了（虚拟列表在
 * 卸载行时总高度会缩水 2000+ px），它就立刻 cutTo 到底部。你想忍的那个"吸底"就是它。
 *
 * 这里做的事（两件，都只针对 [data-testid="message-list"] 这一个元素）：
 *   1. 在你往上读的期间，吞掉"把我们按到底部"的那次 scrollTop 写入；
 *   2. 吞掉之后补发一个 scroll 事件，Hark 收到后会判定为 "reader-up" 并调用
 *      releasePin()，把 isAtBottom 置 false —— 于是 followEdge 不再触发，
 *      所以通常每个"往上读"回合只会拦一次。
 *
 * 不碰任何样式、不碰 pointer-events、不改别的元素。
 * 关掉：localStorage['hark-scroll-guard'] = 'off' 后刷新（或运行时 window.__harkScrollGuard.enabled = false）
 * 观察：localStorage['hark-scroll-guard-debug'] = '1' 后刷新
 */
(() => {
  if (window.__harkScrollGuard) return;

  const NEAR_BOTTOM_PX = 120; // 写入目标落在"底部 120px 内"才算贴底
  const LEAVE_PX = 200;       // 你至少要在底部 200px 以外才会拦（30px 那种就让它吸）

  const state = {
    enabled: true,
    reading: false,
    vetoes: 0,
    lastTop: 0,
    lastClick: 0,
    burstStart: 0,
    burstN: 0,
    blockedUntil: 0,
  };

  const desc = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollTop');
  if (!desc || !desc.get || !desc.set) return;

  const debugOn = () => {
    try { return localStorage.getItem('hark-scroll-guard-debug') === '1'; } catch { return false; }
  };
  const userOn = () => {
    try { return localStorage.getItem('hark-scroll-guard') !== 'off'; } catch { return true; }
  };
  const log = (...args) => { if (debugOn()) console.log('[滚动守卫]', ...args); };

  let cur = null;
  const pick = () => {
    let best = null;
    let area = 0;
    for (const node of document.querySelectorAll('[data-testid="message-list"]')) {
      const a = node.clientHeight * node.clientWidth;
      if (a > area) { area = a; best = node; }
    }
    return best;
  };
  const current = () => {
    if (cur && cur.isConnected) return cur;
    cur = pick();
    if (cur) {
      arm(cur);
      state.lastTop = cur.scrollTop;
    }
    return cur;
  };
  const maxOf = (el) => el.scrollHeight - el.clientHeight;

  function shouldVeto(el, before, target) {
    if (!state.enabled || !userOn()) return false;
    if (Date.now() < state.blockedUntil) return false;
    if (!state.reading) return false;
    if (Date.now() - state.lastClick < 350) return false; // 刚点过东西（比如"回到最新"），放行
    const max = maxOf(el);
    if (max <= 0) return false;
    if (target < max - NEAR_BOTTOM_PX) return false;      // 目标不是底部
    if (before >= max - LEAVE_PX) return false;           // 你本来就快到底了，不拦
    return true;
  }

  function arm(el) {
    if (!el || el.__harkGuard) return;
    try {
      Object.defineProperty(el, 'scrollTop', {
        configurable: true,
        enumerable: false,
        get() { return desc.get.call(this); },
        set(v) {
          const before = desc.get.call(this);
          let hit = false;
          try { hit = shouldVeto(this, before, v); } catch { hit = false; }
          if (hit) {
            const now = Date.now();
            if (now - state.burstStart > 1000) { state.burstStart = now; state.burstN = 0; }
            state.burstN += 1;
            if (state.burstN > 12) {
              state.blockedUntil = now + 2000;
              console.warn('[滚动守卫] 短时间内拦得太多，暂停 2 秒');
            }
            state.vetoes += 1;
            log('拦下贴底写入', Math.round(before), '→', Math.round(v));
            // 不写 DOM：Hark 的 scrollTopPx 已经被它自己设成 v 了，补一个 scroll 事件让它
            // 按真实位置重算；它会判定为 reader-up → releasePin() → isAtBottom = false。
            queueMicrotask(() => {
              try { this.dispatchEvent(new Event('scroll')); } catch { /* ignore */ }
            });
            return;
          }
          return desc.set.call(this, v);
        },
      });
      el.__harkGuard = true;
      log('已接管 message-list');
    } catch { /* 接管失败就退回原生行为 */ }
  }

  const inList = (el, node) => !!el && node instanceof Element && el.contains(node);

  // 往上滚轮 = 你在往上读
  addEventListener('wheel', (event) => {
    if (event.deltaY >= 0) return;
    if (!inList(current(), event.target)) return;
    state.reading = true;
  }, { capture: true, passive: true });

  // 键盘往上翻页同理
  addEventListener('keydown', (event) => {
    if (['PageUp', 'ArrowUp', 'Home'].includes(event.key)) {
      if (inList(current(), event.target)) state.reading = true;
    } else if (event.key === 'Enter' && event.target instanceof Element &&
      event.target.closest('[data-testid="chat-input"]')) {
      state.reading = false; // 发消息了，别拦它的回到底部
    }
  }, { capture: true });

  // 非滚动条区域按下 = 可能点了"回到最新"，给 350ms 放行窗口并解除阅读态
  addEventListener('pointerdown', (event) => {
    const el = current();
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const inGutter = event.clientX > rect.left + el.clientWidth;
    if (inGutter) return;
    state.lastClick = Date.now();
    state.reading = false;
  }, { capture: true, passive: true });

  // 位置变化：往上 8px 以上算阅读；回到最底则解除
  document.addEventListener('scroll', (event) => {
    const el = event.target;
    if (!(el instanceof Element) || !el.matches || !el.matches('[data-testid="message-list"]')) return;
    arm(el);
    const top = el.scrollTop;
    if (top < state.lastTop - 8) state.reading = true;
    if (top >= maxOf(el) - 4) state.reading = false;
    state.lastTop = top;
  }, { capture: true, passive: true });

  current();
  setInterval(() => { current(); }, 1000); // 节点被 React 换掉时重新接管

  window.__harkScrollGuard = {
    get enabled() { return state.enabled; },
    set enabled(v) { state.enabled = !!v; },
    get reading() { return state.reading; },
    stats: () => ({ vetoes: state.vetoes, reading: state.reading, enabled: state.enabled }),
  };
})();
