// Pure formatting helpers for the quota widget. No DOM, no chrome APIs, so this file can be
// exercised by the smoke test. The widget and this module share one isolated world.
(() => {
  const numberFormat = new Intl.NumberFormat('zh-CN');
  const fmt = (value) => value == null ? '—' : numberFormat.format(value);

  function countdownText(resetsAt, now = Date.now()) {
    const time = Date.parse(resetsAt);
    if (!Number.isFinite(time)) return '';
    const diff = time - now;
    if (diff <= 0) return '已重置';
    const minutes = Math.round(diff / 60000);
    if (minutes < 60) return `${Math.max(1, minutes)} 分钟后重置`;
    const hours = Math.round(minutes / 60);
    if (hours < 24) return `${hours} 小时后重置`;
    return `${Math.round(hours / 24)} 天后重置`;
  }

  function meterView(label, meter, unlimited) {
    if (unlimited) {
      return { label, unlimited: true, remainingText: '不限额', ratio: 1, barClass: '', foot: '' };
    }
    if (!meter || !(meter.limit > 0)) {
      return { label, unlimited: false, remainingText: '未知', ratio: 0, barClass: '', foot: '' };
    }
    const remaining = meter.remaining != null ? meter.remaining : Math.max(0, meter.limit - (meter.used || 0));
    const ratio = Math.max(0, Math.min(1, remaining / meter.limit));
    return {
      label,
      unlimited: false,
      remainingText: `${fmt(remaining)} / ${fmt(meter.limit)}`,
      ratio,
      barClass: remaining <= 0 ? 'empty' : ratio < 0.15 ? 'low' : '',
      foot: countdownText(meter.resetsAt),
    };
  }

  function timeOnly(iso) {
    const time = Date.parse(iso);
    if (!Number.isFinite(time)) return '';
    return new Date(time).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' });
  }

  globalThis.HarkQuotaFormat = { fmt, countdownText, meterView, timeOnly };
})();
