// Slim build: current-account quota/projects + in-page quota widget + wallpaper.
// This build intentionally contains no account switching, credential storage, login renewal,
// captcha automation, or multi-account cookie scoping.

// ---------------------------------------------------------------------------
// src/shared/session.js
// ---------------------------------------------------------------------------
var AUTH_NAMES = ["__Secure-hark.session_token", "__Secure-hark.access", "__Secure-hark.region"];
var HARK_URL = "https://hark.com/";
var INVALID = "\u767B\u5F55\u4FE1\u606F\u683C\u5F0F\u65E0\u6548\u3002";

// Only Hark's own auth cookies are ever read or accepted.
function checkedCookies(cookies, requireToken = true) {
  if (!Array.isArray(cookies) || cookies.length > AUTH_NAMES.length) throw new Error(INVALID);
  const seen = /* @__PURE__ */ new Set();
  const result = cookies.map((cookie) => {
    if (!cookie || !AUTH_NAMES.includes(cookie.name) || seen.has(cookie.name) || !["hark.com", ".hark.com"].includes(cookie.domain) || cookie.path !== "/" || cookie.secure !== true || cookie.httpOnly !== true || typeof cookie.hostOnly !== "boolean" || typeof cookie.session !== "boolean" || !["lax", "strict", "no_restriction", "unspecified"].includes(cookie.sameSite) || typeof cookie.value !== "string" || !cookie.value || cookie.value.length > 8192 || /[\s\x00-\x1f\x7f;,]/.test(cookie.value) || cookie.partitionKey) throw new Error(INVALID);
    if (!cookie.session && (!Number.isFinite(cookie.expirationDate) || cookie.expirationDate <= 0)) throw new Error(INVALID);
    seen.add(cookie.name);
    const { name, value, domain, path, hostOnly, secure, httpOnly, sameSite, session } = cookie;
    return {
      name,
      value,
      domain,
      path,
      hostOnly,
      secure,
      httpOnly,
      sameSite,
      session,
      ...!session ? { expirationDate: cookie.expirationDate } : {}
    };
  });
  if (requireToken && !seen.has(AUTH_NAMES[0])) throw new Error("\u6CA1\u6709\u627E\u5230 Hark \u767B\u5F55\u4F1A\u8BDD\uFF0C\u8BF7\u5148\u767B\u5F55\u3002");
  return result;
}
function selectAuthCookies(cookies, requireToken = true) {
  return checkedCookies(cookies.filter((cookie) => AUTH_NAMES.includes(cookie.name) && ["hark.com", ".hark.com"].includes(cookie.domain) && cookie.path === "/"), requireToken);
}

// ---------------------------------------------------------------------------
// src/shared/context.js
// ---------------------------------------------------------------------------
var INCOGNITO_PREFIX = "incognito.";
function browserScope(chrome2) {
  const incognito = chrome2?.extension?.inIncognitoContext === true;
  const prefix = incognito ? INCOGNITO_PREFIX : "";
  return {
    incognito,
    // Chrome's incognito cookie store; the regular window's is '0'.
    storeId: incognito ? "1" : "0",
    prefix,
    key: (name) => prefix + name
  };
}
function scopedSession(area, prefix) {
  if (!prefix) return area;
  const names = (key) => Array.isArray(key) ? key : [key];
  return {
    async get(key) {
      const stored = await area.get(names(key).map((name) => prefix + name));
      return Object.fromEntries(names(key).map((name) => [name, stored[prefix + name]]));
    },
    set: (values) => area.set(Object.fromEntries(Object.entries(values).map(([name, value]) => [prefix + name, value])))
  };
}

// ---------------------------------------------------------------------------
// src/shared/plan.js
// ---------------------------------------------------------------------------
var text = (value, max = 64) => typeof value === "string" && value.trim() ? value.trim().slice(0, max) : null;
function planInfo(data) {
  const plan = data?.plan, sub = data?.subscription;
  const id = text(plan?.id), name = text(plan?.name);
  if (!id && !name) return null;
  const info = { id, name, source: text(plan?.source) };
  if (sub && typeof sub === "object") {
    info.subscription = {
      status: text(sub.status),
      billingPeriod: text(sub.billingPeriod),
      renewalState: text(sub.renewalState),
      currentPeriodEnd: text(sub.currentPeriodEnd) && Number.isFinite(Date.parse(sub.currentPeriodEnd)) ? new Date(sub.currentPeriodEnd).toISOString() : null
    };
  }
  return info;
}

// ---------------------------------------------------------------------------
// src/shared/quota.js
// ---------------------------------------------------------------------------
var fail = (code, message) => Object.assign(new Error(message), { code });
function normalizeQuota(data) {
  if (typeof data?.plan?.unlimited !== "boolean") throw fail("PROTOCOL", "Hark \u8FD4\u56DE\u7684\u989D\u5EA6\u683C\u5F0F\u65E0\u6548\u3002");
  const tokens = data.meters?.harkTokens;
  function meter(prefix) {
    const number = (name) => {
      const value = tokens?.[prefix + name];
      if (value == null) return null;
      if (typeof value !== "number" || !Number.isFinite(value) || value < 0) throw fail("PROTOCOL", "Hark \u8FD4\u56DE\u7684\u989D\u5EA6\u6570\u503C\u65E0\u6548\u3002");
      return value;
    };
    const limit = number("Limit"), used = number("Used"), reset = tokens?.[prefix + "ResetsAt"];
    return {
      limit,
      used,
      remaining: limit > 0 && used !== null ? Math.max(0, limit - used) : null,
      resetsAt: typeof reset === "string" && Number.isFinite(Date.parse(reset)) ? new Date(reset).toISOString() : null
    };
  }
  const summary = { state: typeof data.state === "string" ? data.state : null, unlimited: data.plan.unlimited, daily: meter("daily"), pool: meter("pool") };
  const plan = planInfo(data);
  if (plan) summary.plan = plan;
  return summary;
}
async function fetchQuota(fetchImpl) {
  let response;
  try {
    response = await fetchImpl("https://hark.com/api/billing/summary", {
      credentials: "include",
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(12e3)
    });
  } catch {
    throw fail("NETWORK", "\u65E0\u6CD5\u8FDE\u63A5 Hark\uFF0C\u989D\u5EA6\u8BFB\u53D6\u5931\u8D25\u3002");
  }
  if (response.status === 401) throw fail("UNAUTHORIZED", "Hark \u672A\u6388\u6743\u989D\u5EA6\u67E5\u8BE2\uFF0C\u8BF7\u68C0\u67E5\u767B\u5F55\u72B6\u6001\u3002");
  if (!response.ok) throw fail("HTTP", "Hark \u989D\u5EA6\u670D\u52A1\u6682\u4E0D\u53EF\u7528\uFF08HTTP " + response.status + "\uFF09\u3002");
  if (!response.headers.get("content-type")?.includes("application/json")) throw fail("PROTOCOL", "Hark \u8FD4\u56DE\u7684\u989D\u5EA6\u4E0D\u662F\u6709\u6548 JSON\u3002");
  let data;
  try {
    data = await response.json();
  } catch {
    throw fail("PROTOCOL", "Hark \u8FD4\u56DE\u7684\u989D\u5EA6\u4E0D\u662F\u6709\u6548 JSON\u3002");
  }
  return normalizeQuota(data);
}
function quotaFresh(record, now = Date.now()) {
  const attempted = Date.parse(record?.attemptedAt);
  if (!Number.isFinite(attempted) || now < attempted || now - attempted >= 3e4) return false;
  return !["daily", "pool"].some((key) => {
    const reset = Date.parse(record.summary?.[key]?.resetsAt);
    return Date.parse(record.checkedAt) < reset && reset <= now && attempted < reset;
  });
}
// Same idea for a published view: is the value it carries younger than maxAge?
function quotaRecent(view, maxAge, now = Date.now()) {
  const checked = Date.parse(view?.record?.checkedAt);
  return view?.state === "ready" && Number.isFinite(checked) && now - checked <= maxAge;
}

// ---------------------------------------------------------------------------
// src/shared/projects.js
// ---------------------------------------------------------------------------
var fail2 = (code, message) => Object.assign(new Error(message), { code });
function projectTimeValue(updatedAt) {
  if (typeof updatedAt !== "string") return -Infinity;
  const direct = Date.parse(updatedAt);
  if (!Number.isNaN(direct)) return direct;
  const m = updatedAt.match(/(\d{4})-(\d{2})-(\d{2})\s+(\d{1,2}):(\d{2})\s*(AM|PM)?.*?UTC([+-]\d{2}):(\d{2})/i);
  if (!m) return -Infinity;
  let hour = Number(m[4]);
  const period = m[6]?.toUpperCase();
  if (period === "PM" && hour !== 12) hour += 12;
  if (period === "AM" && hour === 12) hour = 0;
  const iso = `${m[1]}-${m[2]}-${m[3]}T${String(hour).padStart(2, "0")}:${m[5]}:00${m[7]}:${m[8]}`;
  const value = Date.parse(iso);
  return Number.isNaN(value) ? -Infinity : value;
}
function normalizeProjects(data) {
  if (!data || !Array.isArray(data.conversations)) throw fail2("PROTOCOL", "Hark \u8FD4\u56DE\u7684\u9879\u76EE\u5217\u8868\u683C\u5F0F\u65E0\u6548\u3002");
  const projects = [];
  for (const row of data.conversations) {
    if (!row || typeof row !== "object") throw fail2("PROTOCOL", "Hark \u8FD4\u56DE\u7684\u9879\u76EE\u5217\u8868\u683C\u5F0F\u65E0\u6548\u3002");
    if (row.archivedAt) continue;
    if (row.title == null || row.title === "") continue;
    if (typeof row.title !== "string") throw fail2("PROTOCOL", "Hark \u8FD4\u56DE\u7684\u9879\u76EE\u6807\u9898\u65E0\u6548\u3002");
    const updatedAt = typeof row.updatedAt === "string" ? row.updatedAt : null;
    const id = typeof row.id === "string" && /^[\w-]{1,128}$/.test(row.id) ? row.id : null;
    projects.push(id ? { id, title: row.title, updatedAt } : { title: row.title, updatedAt });
    if (projects.length >= 500) break;
  }
  return projects.sort((a, b) => projectTimeValue(b.updatedAt) - projectTimeValue(a.updatedAt));
}
async function fetchProjects(fetchImpl) {
  let response;
  try {
    response = await fetchImpl("https://hark.com/api/conversations", {
      credentials: "include",
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(12e3)
    });
  } catch {
    throw fail2("NETWORK", "\u65E0\u6CD5\u8FDE\u63A5 Hark\uFF0C\u9879\u76EE\u5217\u8868\u8BFB\u53D6\u5931\u8D25\u3002");
  }
  if (response.status === 401) throw fail2("UNAUTHORIZED", "Hark \u672A\u6388\u6743\u9879\u76EE\u67E5\u8BE2\uFF0C\u8BF7\u68C0\u67E5\u767B\u5F55\u72B6\u6001\u3002");
  if (!response.ok) throw fail2("HTTP", "Hark \u9879\u76EE\u670D\u52A1\u6682\u4E0D\u53EF\u7528\uFF08HTTP " + response.status + "\uFF09\u3002");
  if (!response.headers.get("content-type")?.includes("application/json")) throw fail2("PROTOCOL", "Hark \u8FD4\u56DE\u7684\u9879\u76EE\u5217\u8868\u4E0D\u662F\u6709\u6548 JSON\u3002");
  let data;
  try {
    data = await response.json();
  } catch {
    throw fail2("PROTOCOL", "Hark \u8FD4\u56DE\u7684\u9879\u76EE\u5217\u8868\u4E0D\u662F\u6709\u6548 JSON\u3002");
  }
  return normalizeProjects(data);
}

// ---------------------------------------------------------------------------
// src/background/controller.js (read-only, current account only)
// ---------------------------------------------------------------------------
// How old the stored quota may be when a Hark tab is first painted before the background reads it
// again. A reload a second later reuses the stored value; a tab opened later in the day does not show
// hours-old numbers.
var FIRST_OPEN_MAX_AGE = 6e4;
function sessionError(code, message) {
  return Object.assign(new Error(message), { code });
}
var SessionController = class {
  constructor(chrome2, fetchImpl = fetch) {
    this.chrome = chrome2;
    this.scope = browserScope(chrome2);
    this.session = scopedSession(chrome2.storage.session, this.scope.prefix);
    const base = fetchImpl.bind(globalThis);
    // Read-only traffic only: a user-triggered read may abort an in-flight automatic read.
    this.fetch = (url, options = {}) => {
      const abort = this.quotaAbort;
      if (!abort) return base(url, options);
      const preempted = () => Object.assign(new Error("\u989D\u5EA6\u8BFB\u53D6\u5DF2\u8BA9\u4F4D\u7ED9\u7528\u6237\u64CD\u4F5C\u3002"), { name: "AbortError" });
      if (abort.signal.aborted) return Promise.reject(preempted());
      const signal = options.signal ? AbortSignal.any([options.signal, abort.signal]) : abort.signal;
      return Promise.race([base(url, { ...options, signal }), new Promise((_, reject) => abort.signal.addEventListener("abort", () => reject(preempted()), { once: true }))]);
    };
    this.quotaAbort = null;
    this.busy = false;
  }
  async getStatus() {
    return (await this.session.get("status")).status || { busy: false, message: "\u5C31\u7EEA" };
  }
  async readCookies(requireToken = true) {
    return selectAuthCookies(await this.chrome.cookies.getAll({ domain: "hark.com", storeId: this.scope.storeId }), requireToken);
  }
  async readAccount(fetchImpl = this.fetch) {
    let response;
    try {
      response = await fetchImpl(HARK_URL + "api/auth/get-session", {
        credentials: "include",
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(12e3)
      });
    } catch {
      throw sessionError("NETWORK", "\u65E0\u6CD5\u8FDE\u63A5 Hark\uFF0C\u8BF7\u68C0\u67E5\u7F51\u7EDC\u540E\u91CD\u8BD5\u3002");
    }
    if (!response.ok || !response.headers.get("content-type")?.includes("application/json")) {
      throw sessionError("PROTOCOL", "\u65E0\u6CD5\u6838\u9A8C Hark \u767B\u5F55\u72B6\u6001\uFF0C\u8BF7\u68C0\u67E5\u7F51\u7EDC\u540E\u91CD\u8BD5\u3002");
    }
    let data;
    try {
      data = await response.json();
    } catch {
      throw sessionError("PROTOCOL", "Hark \u8FD4\u56DE\u7684\u767B\u5F55\u72B6\u6001\u683C\u5F0F\u65E0\u6548\u3002");
    }
    if (data === null) return null;
    if (!data?.session || typeof data.user?.id !== "string" || !data.user.id || typeof data.user?.email !== "string" || !data.user.email) {
      throw sessionError("PROTOCOL", "Hark \u8FD4\u56DE\u7684\u767B\u5F55\u72B6\u6001\u4E0D\u5B8C\u6574\u3002");
    }
    return { id: data.user.id, email: data.user.email };
  }
  async quotaHistory() {
    return (await this.chrome.storage.local.get("quotaCache")).quotaCache || {};
  }
  async projectsCache() {
    return (await this.chrome.storage.local.get("projectsCache")).projectsCache || {};
  }
  // Cache writes are serialized and merge into the latest stored map.
  setCacheEntry(name, key, build) {
    const write = (this.cacheWrites || Promise.resolve()).catch(() => {
    }).then(async () => {
      const stored = (await this.chrome.storage.local.get(name))[name];
      const cache = stored && typeof stored === "object" ? stored : {};
      const value = typeof build === "function" ? build(Object.hasOwn(cache, key) ? cache[key] : null) : build;
      await this.chrome.storage.local.set({ [name]: { ...cache, [key]: value } });
    });
    this.cacheWrites = write;
    return write;
  }
  async writeProjects(harkUserId, projects) {
    await this.setCacheEntry("projectsCache", harkUserId, { projects, checkedAt: new Date(Date.now()).toISOString(), error: null });
  }
  async quotaState() {
    return (await this.session.get("currentQuota")).currentQuota || null;
  }
  async quotaCookieKey() {
    const token = (await this.readCookies(false)).find((cookie) => cookie.name === AUTH_NAMES[0])?.value || "";
    return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token)))).map((value) => value.toString(16).padStart(2, "0")).join("");
  }
  async pageQuotaState() {
    const { quotaIdentity } = await this.session.get("quotaIdentity");
    return quotaIdentity && quotaIdentity.key !== await this.quotaCookieKey() ? null : this.quotaState();
  }
  // A finished assistant message is the only thing that changes the bill, so it is the only automatic
  // trigger: one read per reply, deduplicated by the message that produced it. Everything else the
  // page can observe (user events, send/tool requests) is deliberately ignored -- each of those used
  // to cost an api/conversations/status request just to decide whether to keep a 15-minute polling
  // alarm alive, which is where the "it refreshes by itself" traffic came from.
  async syncReply(activityAt, replyKey) {
    while (this.quotaPending || this.activityPending)
      await (this.quotaPending || this.activityPending).catch(() => {
      });
    const pending = (async () => {
      const status = await this.getStatus();
      if (status.busy || this.busy) return null;
      await this.lock();
      this.startQuotaAbort();
      try {
        const key = await this.quotaCookieKey();
        const { quotaReplies } = await this.session.get("quotaReplies");
        const replies = quotaReplies?.key === key ? quotaReplies.ids : [];
        let view = await this.pageQuotaState();
        if (replyKey && replies.includes(replyKey)) return view;
        if (!(Number.isFinite(activityAt) && Date.parse(view?.record?.requestedAt) >= activityAt))
          view = await this.readQuotaLocked(true);
        if (replyKey && view?.state === "ready" && view.record?.summary && !view.record.error)
          await this.session.set({ quotaReplies: { key, ids: [...replies, replyKey].slice(-100) } });
        return view;
      } finally {
        this.quotaAbort = null;
        this.busy = false;
      }
    })();
    this.activityPending = pending;
    try {
      return await pending;
    } finally {
      if (this.activityPending === pending) this.activityPending = null;
    }
  }
  async observeQuota(observation) {
    while (this.quotaPending || this.activityPending)
      await (this.quotaPending || this.activityPending).catch(() => {
      });
    const pending = (async () => {
      await this.lock();
      const abort = this.startQuotaAbort();
      try {
        return await this.observeQuotaLocked(observation);
      } catch (error2) {
        if (abort.signal.aborted) return this.pageQuotaState();
        throw error2;
      } finally {
        this.quotaAbort = null;
        this.busy = false;
      }
    })();
    this.quotaPending = pending;
    try {
      return await pending;
    } finally {
      if (this.quotaPending === pending) this.quotaPending = null;
    }
  }
  // Hark's own page requested its conversation list; record it for the current account
  // without touching the login or any quota traffic. Best effort only.
  async observeProjects(observation) {
    const { account, data, startedAt } = observation || {};
    if (typeof account?.id !== "string" || !account.id || account.id.length > 256 || !Number.isFinite(startedAt)) return;
    if (this.busy) return;
    const key = await this.quotaCookieKey();
    const current = await this.readAccount().catch(() => void 0);
    if (!current || current.id !== account.id || key !== await this.quotaCookieKey()) return;
    let projects;
    try {
      projects = normalizeProjects(data);
    } catch {
      return;
    }
    await this.writeProjects(current.id, projects);
  }
  async observeQuotaLocked(observation) {
    const { type, account, data, startedAt } = observation || {};
    if (!["session", "summary"].includes(type) || !Number.isFinite(startedAt) || startedAt > Date.now() + 1e3 || account !== null && (typeof account?.id !== "string" || !account.id || account.id.length > 256 || typeof account.email !== "string" || !account.email || account.email.length > 512)) throw new Error("\u9875\u9762\u989D\u5EA6\u6570\u636E\u65E0\u6548\u3002");
    const summary = type === "summary" ? normalizeQuota(data) : null;
    if (type === "summary" && !account) throw new Error("\u9875\u9762\u989D\u5EA6\u7F3A\u5C11\u8D26\u53F7\u3002");
    const key = await this.quotaCookieKey();
    const { quotaIdentity } = await this.session.get("quotaIdentity");
    let verified = quotaIdentity?.account;
    if (quotaIdentity?.key !== key || verified?.id !== account?.id) {
      verified = await this.readAccount();
      if (verified?.id !== account?.id || key !== await this.quotaCookieKey()) return this.pageQuotaState();
      await this.session.set({ quotaIdentity: { key, account: verified } });
    }
    if (!verified) return this.publishQuota({ state: "signed-out", account: null, record: null });
    const cache = await this.quotaHistory();
    const previous = Object.hasOwn(cache, verified.id) ? cache[verified.id] : null;
    if (!summary || Date.parse(previous?.requestedAt || previous?.checkedAt) > startedAt)
      return this.publishQuota({ state: "ready", account: verified, record: previous });
    if (key !== await this.quotaCookieKey()) return null;
    const checkedAt = new Date(Date.now()).toISOString();
    const record = { summary, checkedAt, requestedAt: new Date(startedAt).toISOString(), attemptedAt: checkedAt, error: null };
    await this.setCacheEntry("quotaCache", verified.id, record);
    return this.publishQuota({ state: "ready", account: verified, record });
  }
  async publishQuota(view) {
    await this.session.set({ currentQuota: view, ...view?.state === "signed-out" ? { quotaIdentity: { key: await this.quotaCookieKey(), account: null } } : {} });
    return view;
  }
  async readQuota(force = false, activityAt) {
    while (this.activityPending) await this.activityPending.catch(() => {
    });
    if (this.quotaPending) {
      const result = await this.quotaPending;
      if (Number.isFinite(activityAt) && Date.parse(result?.record?.checkedAt) >= activityAt) return result;
      return force ? this.readQuota(true, activityAt) : result;
    }
    const pending = (async () => {
      await this.lock();
      this.startQuotaAbort();
      try {
        return await this.readQuotaLocked(force);
      } finally {
        this.quotaAbort = null;
        this.busy = false;
      }
    })();
    this.quotaPending = pending;
    try {
      return await pending;
    } finally {
      if (this.quotaPending === pending) this.quotaPending = null;
    }
  }
  // First paint of a Hark tab: hand back the stored value when it is recent, read once otherwise.
  async readQuotaIfStale(maxAge, activityAt) {
    const view = await this.pageQuotaState();
    return quotaRecent(view, maxAge) ? view : this.readQuota(false, activityAt);
  }
  // Would readQuotaIfStale go to the network? Asked by a collapsed widget, which must not read but has
  // to remember that a read is owed for when it is opened again.
  async quotaIsStale(maxAge) {
    return !quotaRecent(await this.pageQuotaState(), maxAge);
  }
  async readQuotaLocked(force = false) {
    try {
      const snapshot = async () => JSON.stringify((await this.readCookies(false)).map(({ expirationDate, ...cookie }) => cookie).sort((a, b) => a.name.localeCompare(b.name)));
      const before = await snapshot(), account = await this.readAccount();
      if (before !== await snapshot()) throw sessionError("IDENTITY_CHANGED", "\u767B\u5F55\u72B6\u6001\u53D1\u751F\u53D8\u5316\uFF0C\u8BF7\u91CD\u65B0\u8BFB\u53D6\u989D\u5EA6\u3002");
      await this.session.set({ quotaIdentity: { key: await this.quotaCookieKey(), account } });
      if (!account) return await this.publishQuota({ state: "signed-out", account: null, record: null });
      const cache = await this.quotaHistory();
      const previous = Object.hasOwn(cache, account.id) ? cache[account.id] : null;
      if (!force && quotaFresh(previous)) return await this.publishQuota({ state: "ready", account, record: previous });
      const requestedAt = new Date(Date.now()).toISOString();
      let summary, error2;
      try {
        summary = await fetchQuota(this.fetch);
      } catch (failure2) {
        error2 = { code: failure2.code, message: failure2.message, at: new Date(Date.now()).toISOString() };
      }
      const after = await this.readAccount();
      if (after?.id !== account.id || before !== await snapshot()) throw sessionError("IDENTITY_CHANGED", "\u767B\u5F55\u72B6\u6001\u53D1\u751F\u53D8\u5316\uFF0C\u8BF7\u91CD\u65B0\u8BFB\u53D6\u989D\u5EA6\u3002");
      const attemptedAt = new Date(Date.now()).toISOString();
      const record = error2 ? { ...previous, attemptedAt, error: error2 } : { summary, checkedAt: attemptedAt, requestedAt, attemptedAt, error: null };
      await this.setCacheEntry("quotaCache", account.id, record);
      return await this.publishQuota({ state: "ready", account: after, record });
    } catch (error2) {
      const previous = await this.quotaState().catch(() => null);
      const lastKnown = previous?.state === "ready" && previous.record?.summary ? { account: previous.account, record: previous.record } : previous?.lastKnown || null;
      return this.publishQuota({
        state: "error",
        account: null,
        record: null,
        lastKnown,
        error: { code: error2.code || "STORAGE", message: error2.code ? error2.message : "\u65E0\u6CD5\u4FDD\u5B58\u6216\u8BFB\u53D6\u989D\u5EA6\uFF0C\u8BF7\u91CD\u8BD5\u3002" }
      });
    }
  }
  // Reads the current account's project list directly (no stored cookies, no header rewriting).
  async refreshProjects() {
    const before = await this.quotaCookieKey();
    const account = await this.readAccount();
    if (!account) throw sessionError("SESSION_INVALID", "\u767B\u5F55\u4F1A\u8BDD\u65E0\u6548\u6216\u5DF2\u88AB\u64A4\u9500\uFF0C\u8BF7\u91CD\u65B0\u767B\u5F55\u3002");
    const projects = await fetchProjects(this.fetch);
    if (before !== await this.quotaCookieKey()) throw sessionError("IDENTITY_CHANGED", "\u767B\u5F55\u72B6\u6001\u53D1\u751F\u53D8\u5316\uFF0C\u8BF7\u91CD\u8BD5\u3002");
    await this.writeProjects(account.id, projects);
    return { account, projects };
  }
  startQuotaAbort() {
    return this.quotaAbort = new AbortController();
  }
  async lock() {
    if (this.busy) throw new Error("\u6B63\u5728\u5904\u7406\u53E6\u4E00\u4E2A\u64CD\u4F5C\uFF0C\u8BF7\u7A0D\u5019\u3002");
    this.busy = true;
  }
};

// ---------------------------------------------------------------------------
// src/background/wallpaper.js
// ---------------------------------------------------------------------------
var WALLPAPER_KEY = "hark-switch.wallpaper";
var WALLPAPER_MODES = ["off", "bing-daily", "url", "upload", "rotate", "color"];
var WALLPAPER_DIM_MAX = 0.7;
var WALLPAPER_BLUR_MAX = 20;
var WALLPAPER_FAVORITES_MAX = 48;
var WALLPAPER_INTERVALS = ["load", "hour", "day"];
var DEFAULTS = { mode: "color", url: "", title: "", color: "#ffffff", dim: 0, blur: 0, interval: "day", favorites: [], daily: null };
var BING = "https://cn.bing.com";
var isHttps = (value) => {
  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
};
var isHttp = (value) => {
  try {
    return ["http:", "https:"].includes(new URL(value).protocol);
  } catch {
    return false;
  }
};
function normalizeWallpaper(value) {
  const source = value && typeof value === "object" ? value : {};
  const dim = Number(source.dim);
  const daily = source.daily && typeof source.daily === "object" && typeof source.daily.day === "string" && isHttps(source.daily.url) ? { day: source.daily.day, url: source.daily.url, title: String(source.daily.title || "") } : null;
  const mode = WALLPAPER_MODES.includes(source.mode) ? source.mode : DEFAULTS.mode;
  const url = isHttp(source.url) ? String(source.url) : "";
  const color = /^#[0-9a-f]{6}$/i.test(String(source.color || "")) ? String(source.color).toLowerCase() : DEFAULTS.color;
  const blur = Number(source.blur);
  const favorites = normalizeFavorites(source.favorites);
  return {
    mode: mode === "url" && !url || mode === "rotate" && !favorites.length || mode === "color" && !color ? "off" : mode,
    url,
    title: String(source.title || "").slice(0, 200),
    color,
    dim: Number.isFinite(dim) ? Math.min(WALLPAPER_DIM_MAX, Math.max(0, Math.round(dim * 100) / 100)) : DEFAULTS.dim,
    blur: Number.isFinite(blur) ? Math.min(WALLPAPER_BLUR_MAX, Math.max(0, Math.round(blur))) : DEFAULTS.blur,
    interval: WALLPAPER_INTERVALS.includes(source.interval) ? source.interval : DEFAULTS.interval,
    favorites,
    daily
  };
}
function normalizeFavorites(list) {
  const seen = /* @__PURE__ */ new Set(), out = [];
  for (const item of Array.isArray(list) ? list : []) {
    if (!item || !isHttps(item.full) || !isHttps(item.thumb) || seen.has(item.full)) continue;
    seen.add(item.full);
    out.push({ full: String(item.full), thumb: String(item.thumb), title: String(item.title || "").slice(0, 200) });
    if (out.length === WALLPAPER_FAVORITES_MAX) break;
  }
  return out;
}
function localDay(date = /* @__PURE__ */ new Date()) {
  return date.toLocaleDateString("sv-SE");
}
function parseBing(json) {
  const seen = /* @__PURE__ */ new Set(), out = [];
  for (const image of json?.images || []) {
    const base = typeof image?.urlbase === "string" && image.urlbase.startsWith("/") ? image.urlbase : null;
    if (!base) continue;
    const key = base.replace(/_[A-Z]{2}-[A-Z]{2}\d+$/, "");
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ thumb: BING + base + "_400x240.jpg", full: BING + base + "_UHD.jpg", title: String(image.copyright || "") });
  }
  return out;
}
async function fetchBingDaily(fetchImpl = fetch, now = /* @__PURE__ */ new Date()) {
  const response = await fetchImpl(`${BING}/HPImageArchive.aspx?format=js&idx=0&n=1&mkt=zh-CN`);
  if (!response.ok) throw new Error("\u5FC5\u5E94\u58C1\u7EB8\u8BFB\u53D6\u5931\u8D25\uFF08" + response.status + "\uFF09");
  const [first] = parseBing(await response.json());
  if (!first) throw new Error("\u5FC5\u5E94\u6CA1\u6709\u8FD4\u56DE\u4ECA\u65E5\u58C1\u7EB8");
  return { day: localDay(now), url: first.full, title: first.title };
}
async function refreshBingDaily(settings, fetchImpl = fetch, now = /* @__PURE__ */ new Date()) {
  const s = normalizeWallpaper(settings);
  if (s.mode !== "bing-daily" || s.daily?.day === localDay(now)) return null;
  return { ...s, daily: await fetchBingDaily(fetchImpl, now) };
}

// ---------------------------------------------------------------------------
// src/background/messages.js
// ---------------------------------------------------------------------------
function isQuotaPageSender(chrome2, sender) {
  try {
    return sender.id === chrome2.runtime.id && sender.frameId === 0 && Number.isInteger(sender.tab?.id) && !!sender.tab.incognito === browserScope(chrome2).incognito && new URL(sender.url).origin === "https://hark.com" && new URL(sender.tab.url).origin === "https://hark.com";
  } catch {
    return false;
  }
}
function createMessageHandler(chrome2, controller2) {
  return async function handle2(message, sender) {
    // In-page quota widget. It may only read the signed-in account.
    if (isQuotaPageSender(chrome2, sender)) {
      if (!["page-quota", "page-quota-observed", "page-quota-activity", "page-quota-projects"].includes(message?.type)) throw new Error("\u9875\u9762\u53EA\u80FD\u8BFB\u53D6\u5F53\u524D\u8D26\u53F7\u989D\u5EA6\u3002");
      if (message.type === "page-quota-projects") {
        await controller2.observeProjects(message.observation);
        return { busy: false };
      }
      if (message.type === "page-quota-activity") {
        // Only a finished assistant message triggers a read; the page no longer forwards the user's
        // own send/tool traffic or Hark's user-event stream.
        if (message.reason !== "reply" || !Number.isFinite(message.activityAt) || message.activityAt > Date.now() + 1e3 || Date.now() - message.activityAt > 6e4 || message.replyKey !== void 0 && (typeof message.replyKey !== "string" || message.replyKey.length > 1024)) throw new Error("\u9875\u9762\u6D3B\u52A8\u6570\u636E\u65E0\u6548\u3002");
        return { busy: false, view: await controller2.syncReply(message.activityAt, message.replyKey) };
      }
      if (message.type === "page-quota" && sender.tab.active === false)
        return { busy: false, active: false, view: await controller2.pageQuotaState() };
      let status;
      do {
        while (controller2.activityPending) await controller2.activityPending.catch(() => {
        });
        status = await controller2.getStatus();
      } while (controller2.activityPending);
      if (status.busy || controller2.busy && !controller2.quotaPending) {
        return { busy: true, recoveryNeeded: false, view: null };
      }
      if (message.type === "page-quota-observed") return { busy: false, view: await controller2.observeQuota(message.observation) };
      const view = await controller2.pageQuotaState();
      // First paint of a tab (the widget's own first request): read only when the stored value is
      // getting old. Showing the widget again after switching back stays on the stored value.
      // `defer` answers the same question without reading, for a widget that is collapsed -- its
      // dirty flag decides when the read happens instead.
      if (message.opened === true) {
        if (message.defer === true) return { busy: false, view, shouldRead: await controller2.quotaIsStale(FIRST_OPEN_MAX_AGE) };
        return { busy: false, view: await controller2.readQuotaIfStale(FIRST_OPEN_MAX_AGE, message.activityAt) };
      }
      if (message.force !== true || Number.isFinite(message.activityAt) && Date.parse(view?.record?.checkedAt) >= message.activityAt) return { busy: false, view };
      return { busy: false, view: await controller2.readQuota(true, message.activityAt) };
    }
    // Extension pages: popup and options.
    let page;
    try {
      const url = new URL(sender.url);
      if (sender.id !== chrome2.runtime.id || url.protocol !== "chrome-extension:" || url.host !== chrome2.runtime.id) throw new Error();
      page = url.pathname;
    } catch {
      throw new Error("\u65E0\u6CD5\u8BC6\u522B\u7684\u6D88\u606F\u6765\u6E90\u3002");
    }
    const allowed = page === "/options.html"
      ? ["status", "quota-read", "quota-state", "projects-cache", "projects-refresh"]
      : page === "/popup.html"
        ? ["status", "quota-read", "quota-state"]
        : [];
    if (!allowed.includes(message?.type)) throw new Error("\u6B64\u9875\u9762\u4E0D\u80FD\u6267\u884C\u8BE5\u64CD\u4F5C\u3002");
    switch (message.type) {
      case "status":
        return controller2.getStatus();
      case "quota-read":
        return controller2.readQuota(message.force === true);
      case "quota-state":
        return controller2.quotaState();
      case "projects-cache": {
        const account = await controller2.readAccount().catch(() => null);
        const cache = await controller2.projectsCache();
        return { account, entry: account ? cache[account.id] || null : null };
      }
      case "projects-refresh":
        return controller2.refreshProjects();
    }
  };
}

// ---------------------------------------------------------------------------
// entry
// ---------------------------------------------------------------------------
var controller = new SessionController(chrome, fetch);
var handle = createMessageHandler(chrome, controller);
var ready = Promise.resolve();
var WALLPAPER_ALARM = "wallpaper-daily";
async function syncWallpaper() {
  const stored = await chrome.storage.local.get(WALLPAPER_KEY);
  const next = await refreshBingDaily(stored[WALLPAPER_KEY]);
  if (!next) return;
  const latest = normalizeWallpaper((await chrome.storage.local.get(WALLPAPER_KEY))[WALLPAPER_KEY]);
  if (latest.mode === "bing-daily") await chrome.storage.local.set({ [WALLPAPER_KEY]: { ...latest, daily: next.daily } });
}
void chrome.alarms.get(WALLPAPER_ALARM).then((alarm) => alarm || chrome.alarms.create(WALLPAPER_ALARM, { periodInMinutes: 60 })).catch(() => {
});
void syncWallpaper().catch(() => {
});
chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === WALLPAPER_ALARM) void syncWallpaper().catch(() => {
  });
});
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (sender.id !== chrome.runtime.id || !sender.url?.startsWith(chrome.runtime.getURL("")) && !isQuotaPageSender(chrome, sender)) return;
  (async () => {
    await ready;
    // The in-page widget may open the popup (Q) and ask to switch back (Shift+K).
    // Only the popup shortcut is supported in this build; anything else is ignored.
    if (message?.type === "page-shortcut" && isQuotaPageSender(chrome, sender)) {
      if (message.action === "open-popup") return chrome.action.openPopup({ windowId: sender.tab.windowId });
      return null;
    }
    return handle(message, sender);
  })().then((result) => sendResponse({ ok: true, result }), (error2) => {
    sendResponse({ ok: false, error: error2?.message || "\u64CD\u4F5C\u5931\u8D25\uFF0C\u8BF7\u91CD\u8BD5\u3002" });
  });
  return true;
});
var quotaKey = controller.scope.key("currentQuota");
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "session" || !changes[quotaKey]) return;
  void chrome.tabs.query({ url: "https://hark.com/*" }).then((tabs) => Promise.allSettled(
    tabs.filter((tab) => controller.scope.incognito === !!tab.incognito).map((tab) => chrome.tabs.sendMessage(
      tab.id,
      { type: "page-quota-updated", view: changes[quotaKey].newValue || null },
      { frameId: 0 }
    ))
  )).catch(() => {
  });
});
chrome.tabs.onActivated.addListener(({ windowId }) => {
  void chrome.tabs.query({ windowId, url: "https://hark.com/*" }).then((tabs) => Promise.allSettled(
    tabs.filter((tab) => controller.scope.incognito === !!tab.incognito).map((tab) => chrome.tabs.sendMessage(
      tab.id,
      { type: "page-quota-visibility", visible: tab.active },
      { frameId: 0 }
    ))
  )).catch(() => {
  });
});
