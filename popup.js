// Small popup: current account quota only. All rendering uses text nodes, never HTML.

const $ = (id) => document.getElementById(id);
const numberFormat = new Intl.NumberFormat('zh-CN');
const fmt = (value) => value == null ? '—' : numberFormat.format(value);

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

function fmtDate(iso) {
  const time = Date.parse(iso);
  return Number.isFinite(time) ? new Date(time).toLocaleString('zh-CN', { hour12: false }) : '';
}

function resetText(iso) {
  const time = Date.parse(iso);
  if (!Number.isFinite(time)) return '';
  const diff = time - Date.now();
  if (diff <= 0) return '已重置';
  const minutes = Math.round(diff / 60000);
  return minutes < 60 ? `约 ${Math.max(1, minutes)} 分钟后重置` : minutes < 1440 ? `约 ${Math.round(minutes / 60)} 小时后重置` : `约 ${Math.round(minutes / 1440)} 天后重置`;
}

function meterBlock(label, meter, unlimited) {
  const wrap = el('div', { class: 'meter' });
  if (unlimited) {
    wrap.append(el('div', { class: 'meter-head' }, [el('strong', { text: label }), el('span', { text: '不限额' })]));
    return wrap;
  }
  if (!meter || !(meter.limit > 0)) {
    wrap.append(el('div', { class: 'meter-head' }, [el('strong', { text: label }), el('span', { text: '未知' })]));
    return wrap;
  }
  const remaining = meter.remaining != null ? meter.remaining : Math.max(0, meter.limit - (meter.used || 0));
  const ratio = Math.max(0, Math.min(1, remaining / meter.limit));
  const bar = el('div', { class: 'bar' + (remaining <= 0 ? ' empty' : ratio < 0.15 ? ' low' : '') });
  const fill = el('i');
  fill.style.width = (ratio * 100).toFixed(1) + '%';
  bar.append(fill);
  wrap.append(
    el('div', { class: 'meter-head' }, [el('strong', { text: label }), el('span', { text: `${fmt(remaining)} / ${fmt(meter.limit)}` })]),
    bar,
    el('div', { class: 'meter-foot', text: meter.resetsAt ? resetText(meter.resetsAt) : '' })
  );
  return wrap;
}

function render(view) {
  const account = $('account');
  const meters = $('meters');
  const meta = $('meta');
  meters.replaceChildren();
  meta.className = 'meta';
  meta.textContent = '';
  if (!view) {
    account.textContent = '暂无额度数据';
    return;
  }
  if (view.state === 'signed-out') {
    account.textContent = '未登录 Hark';
    meta.textContent = '请先在 hark.com 登录。';
    return;
  }
  if (view.state === 'error') {
    account.textContent = view.account?.email || '读取失败';
    meta.className = 'meta bad';
    meta.textContent = view.error?.message || '读取失败';
    const last = view.lastKnown?.record?.summary;
    if (last) {
      meters.append(meterBlock('每日', last.daily, last.unlimited), meterBlock('额度池', last.pool, last.unlimited));
      meta.textContent += '（以下为上次数据）';
    }
    return;
  }
  account.textContent = view.account?.email || '已登录';
  const record = view.record;
  if (!record?.summary) {
    meta.textContent = '暂无额度数据';
    return;
  }
  const summary = record.summary;
  meters.append(meterBlock('每日', summary.daily, summary.unlimited), meterBlock('额度池', summary.pool, summary.unlimited));
  const bits = [];
  if (summary.plan?.name) bits.push(summary.plan.name);
  if (record.error) bits.push('上次刷新失败：' + record.error.message);
  else if (record.checkedAt) bits.push('读取于 ' + fmtDate(record.checkedAt));
  meta.textContent = bits.join(' · ');
}

async function load(force) {
  const button = $('refresh');
  button.disabled = true;
  try {
    const response = await chrome.runtime.sendMessage({ type: 'quota-read', force });
    if (!response?.ok) throw new Error(response?.error || '扩展连接中断，请重新打开。');
    render(response.result);
  } catch (error) {
    render({ state: 'error', account: null, error: { message: error.message } });
  } finally {
    button.disabled = false;
  }
}

$('refresh').addEventListener('click', () => void load(true));
$('open-options').addEventListener('click', () => {
  void chrome.runtime.openOptionsPage();
  window.close();
});

void load(false);
