// Runs in Hark's MAIN world. Read-only observer: it never rewrites a request body.
// Only small quota/account/project projections cross to the widget; message content never leaves
// Hark's MAIN world. (The original extension also rewrote the conversation timezone and forced the
// sky-clock time; both request/UI manipulations were removed in this slim build.)
(() => {
  // Fixed sky time: Hark animates its background with the real clock. When enabled we keep the
  // scene at a constant hour so the page does not re-render at dawn/dusk.
  let forceSkyTime = true, skyTime = '12:00';
  let hookedSkyApi, skyOriginal;
  const skyHour = () => {
    const [hour, minute] = skyTime.split(':').map(Number);
    return hour + minute / 60;
  };
  const applySkyTime = () => {
    if (!forceSkyTime || !hookedSkyApi || !skyOriginal) return;
    skyOriginal.setLive.call(hookedSkyApi, false);
    skyOriginal.setHour.call(hookedSkyApi, skyHour(), false);
    skyOriginal.setTimeFlow.call(hookedSkyApi, 0);
  };
  const hookSkyApi = api => {
    if (!api || typeof api.setLive !== 'function' || typeof api.setHour !== 'function'
      || typeof api.setTimeFlow !== 'function' || api === hookedSkyApi) return;
    hookedSkyApi = api;
    skyOriginal = { setLive: api.setLive, setHour: api.setHour, setTimeFlow: api.setTimeFlow, applyScene: api.applyScene };
    api.setLive = on => forceSkyTime ? applySkyTime() : skyOriginal.setLive.call(api, on);
    api.setHour = (hour, fade) => forceSkyTime ? applySkyTime() : skyOriginal.setHour.call(api, hour, fade);
    api.setTimeFlow = value => forceSkyTime ? applySkyTime() : skyOriginal.setTimeFlow.call(api, value);
    if (typeof skyOriginal.applyScene === 'function') api.applyScene = (...args) => {
      const result = skyOriginal.applyScene.apply(api, args);
      applySkyTime();
      return result;
    };
    applySkyTime();
  };
  let currentSkyApi = window.hark;
  try {
    Object.defineProperty(window, 'hark', {
      configurable: true,
      enumerable: true,
      get: () => currentSkyApi,
      set: api => { currentSkyApi = api; hookSkyApi(api); },
    });
    if (currentSkyApi) window.hark = currentSkyApi;
  } catch { hookSkyApi(currentSkyApi); }
  document.addEventListener('hark-sky-settings', event => {
    let settings;
    try { settings = JSON.parse(event.detail); } catch { return; }
    if (!settings || typeof settings !== 'object' || Array.isArray(settings)) return;
    const wasForced = forceSkyTime;
    if (typeof settings.fixed === 'boolean') forceSkyTime = settings.fixed;
    if (typeof settings.time === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(settings.time)) skyTime = settings.time;
    if (forceSkyTime) applySkyTime();
    else if (wasForced && hookedSkyApi && skyOriginal) {
      skyOriginal.setLive.call(hookedSkyApi, true);
      skyOriginal.setTimeFlow.call(hookedSkyApi, 1);
    }
  });

  let account, epoch = 0, sequence = 0, sessionSequence = 0, summarySequence = 0, identitySequence = 0;
  let lastSession, lastSummary, lastActivity, lastReply, waitingSummary;
  const emit = value => document.dispatchEvent(new CustomEvent('hark-quota-observation', { detail: JSON.stringify(value) }));
  const tasks = () => emit({ type: 'tasks', startedAt: Date.now() });
  const conversations = new Map();
  // Keep only role/stream flags. Message content never leaves Hark's MAIN world.
  const sync = (id, event) => {
    if (typeof id !== 'string' || event?.shape !== 'records') return;
    const previous = conversations.get(id) || new Map();
    const messages = event.type === 'snapshot' ? new Map() : previous;
    const update = (messageId, fields, snapshot = false) => {
      if (typeof messageId !== 'string' || !fields) return;
      const old = previous.get(messageId), next = {
        role: fields.role ?? old?.role, isStreaming: fields.isStreaming ?? old?.isStreaming,
      };
      messages.set(messageId, next);
      if (next.role === 'assistant' && next.isStreaming === false && old?.isStreaming !== false
        && (!snapshot || old?.isStreaming === true)) {
        lastReply = { type: 'reply', startedAt: Date.now(),
          replyKey: JSON.stringify([id, messageId, event.seq ?? event.data?.patchSeq ?? null]) }; emit(lastReply);
      }
    };
    if (event.type === 'snapshot') {
      for (const [id, message] of Object.entries(event.data?.messages || {})) update(id, message, true);
    } else if (event.type === 'patches' && Array.isArray(event.data)) {
      for (const patch of event.data) {
        if (patch.op === 'entry_add' && patch.entry === 'message') update(patch.value?.id, patch.value);
        else if (patch.op === 'message_update') update(patch.id, patch.fields);
      }
    } else return;
    conversations.set(id, messages);
  };
  const userEvent = domain => { if (domain === 'tasks') tasks(); };
  if (window.SharedWorker) window.SharedWorker = new Proxy(window.SharedWorker, {
    construct(target, args, newTarget) {
      const worker = Reflect.construct(target, args, newTarget);
      try {
        const name = typeof args[1] === 'string' ? args[1] : args[1]?.name;
        if (name === 'hark-connections' && new URL(args[0], location.href).origin === location.origin)
          worker.port.addEventListener('message', ({ data }) => {
            if (data?.type === 'sync') sync(data.conversationId, data.event);
            else if (data?.type === 'userEvent') userEvent(data.domain);
            else if (['userEventsOpened', 'sessionGone', 'userChanged'].includes(data?.type)) {
              if (data.type !== 'userEventsOpened') { conversations.clear(); lastReply = null; }
              tasks();
            }
          });
      } catch {}
      return worker;
    },
  });
  if (window.EventSource) window.EventSource = new Proxy(window.EventSource, {
    construct(target, args, newTarget) {
      const source = Reflect.construct(target, args, newTarget);
      try {
        const url = new URL(args[0], location.href);
        if (url.origin === location.origin && ['/api/sync/conversation', '/api/user/events'].includes(url.pathname)) {
          source.addEventListener('message', event => {
            try {
              const data = JSON.parse(event.data);
              if (url.pathname === '/api/user/events') userEvent(data.domain);
              else sync(url.searchParams.get('conversationId'), data);
            } catch {}
          });
          if (url.pathname === '/api/user/events') source.addEventListener('open', tasks);
        }
      } catch {}
      return source;
    },
  });
  const activityPaths = new Set(['/api/messages/send', '/api/messages/tool-response', '/api/messages/stop-tool', '/api/messages/pause-agent']);
  const describe = (input, options) => {
    try {
      const url = new URL(input instanceof Request ? input.url : String(input), location.href);
      if (url.origin !== 'https://hark.com') return null;
      const method = String(options?.method || (input instanceof Request ? input.method : 'GET')).toUpperCase();
      const type = method === 'GET' && url.pathname === '/api/billing/summary' ? 'summary'
        : method === 'GET' && url.pathname === '/api/auth/get-session' ? 'session'
        : method === 'GET' && url.pathname === '/api/conversations' ? 'projects'
        : method === 'POST' && activityPaths.has(url.pathname) ? 'activity' : null;
      if (!type) return null;
      const request = { type, sequence: ++sequence, epoch, startedAt: Date.now() };
      if (type === 'activity') { lastActivity = { type, startedAt: request.startedAt }; emit(lastActivity); }
      return request;
    } catch { return null; }
  };
  const publishSummary = (request, data) => {
    if (!account || request.epoch !== epoch || request.sequence < identitySequence || request.sequence < summarySequence) return;
    summarySequence = request.sequence;
    lastSummary = { type: 'summary', account, data, startedAt: request.startedAt };
    emit(lastSummary);
  };
  const receive = (request, data) => {
    if (request.type === 'projects') {
      if (!account || request.epoch !== epoch) return;
      if (!Array.isArray(data?.conversations)) return;
      // Carry only the fields the options page lists. No message content leaves the MAIN world.
      const conversations = [];
      for (const row of data.conversations) {
        if (!row || typeof row !== 'object') continue;
        const title = typeof row.title === 'string' ? row.title : null;
        const updatedAt = typeof row.updatedAt === 'string' ? row.updatedAt : null;
        const archivedAt = row.archivedAt == null ? null : (typeof row.archivedAt === 'string' ? row.archivedAt : true);
        const id = typeof row.id === 'string' ? row.id : null;
        conversations.push({ id, title, updatedAt, archivedAt });
        if (conversations.length >= 1000) break;
      }
      emit({ type: 'projects', account, data: { conversations }, startedAt: request.startedAt });
      return;
    }
    if (request.type === 'session') {
      if (request.sequence < sessionSequence) return;
      const next = data === null ? null : typeof data?.user?.id === 'string' && typeof data.user.email === 'string'
        ? { id: data.user.id, email: data.user.email } : undefined;
      if (next === undefined) return;
      sessionSequence = request.sequence;
      const initial = account === undefined;
      if (initial || account?.id !== next?.id) identitySequence = request.sequence;
      if (!initial && account?.id !== next?.id) {
        epoch++; lastSummary = waitingSummary = lastReply = null; conversations.clear();
      }
      account = next;
      lastSession = { type: 'session', account, startedAt: request.startedAt };
      emit(lastSession);
      if (initial && waitingSummary) {
        publishSummary(waitingSummary.request, waitingSummary.data);
        waitingSummary = null;
      }
    } else {
      if (typeof data?.plan?.unlimited !== 'boolean') return;
      const tokens = data.meters?.harkTokens;
      const safeTokens = {};
      for (const name of ['dailyLimit', 'dailyUsed', 'dailyResetsAt', 'poolLimit', 'poolUsed', 'poolResetsAt']) {
        const value = tokens?.[name];
        if (value == null || ['number', 'string'].includes(typeof value)) safeTokens[name] = value ?? null;
      }
      const short = value => (typeof value === 'string' ? value.slice(0, 64) : null);
      const sub = data.subscription && typeof data.subscription === 'object' ? data.subscription : null;
      const projection = {
        state: typeof data.state === 'string' ? data.state : null,
        plan: { unlimited: data.plan.unlimited, id: short(data.plan.id), name: short(data.plan.name), source: short(data.plan.source) },
        subscription: sub && { status: short(sub.status), billingPeriod: short(sub.billingPeriod), renewalState: short(sub.renewalState), currentPeriodEnd: short(sub.currentPeriodEnd) },
        meters: { harkTokens: safeTokens },
      };
      if (account === undefined) {
        if (!waitingSummary || request.sequence > waitingSummary.request.sequence) waitingSummary = { request, data: projection };
      }
      else publishSummary(request, projection);
    }
  };
  const originalFetch = window.fetch;
  window.fetch = function (...args) {
    const request = describe(args[0], args[1]);
    const result = Reflect.apply(originalFetch, this, args);
    if (request) void result.then(response => {
      if (request.type === 'activity') { if (response.ok) tasks(); return; }
      if (!response.ok || !response.headers.get('content-type')?.includes('application/json')) return;
      return response.clone().json().then(data => receive(request, data));
    }, () => {}).catch(() => {});
    return result;
  };
  const xhr = window.XMLHttpRequest.prototype;
  const open = xhr.open, send = xhr.send, requests = new WeakMap();
  xhr.open = function (method, url, ...rest) {
    const result = Reflect.apply(open, this, [method, url, ...rest]);
    requests.set(this, { method, url });
    return result;
  };
  xhr.send = function (...args) {
    const description = requests.get(this);
    const request = description && describe(description.url, { method: description.method });
    if (request) this.addEventListener('loadend', () => {
      if (this.status < 200 || this.status >= 300) return;
      if (request.type === 'activity') { tasks(); return; }
      try { receive(request, this.responseType === 'json' ? this.response : JSON.parse(this.responseText)); } catch {}
    }, { once: true });
    return Reflect.apply(send, this, args);
  };
  document.addEventListener('hark-quota-replay', () => {
    for (const value of [lastSession, lastSummary, lastActivity, lastReply]) if (value) emit(value);
  });
})();
