import '@fontsource-variable/inter';
import {
  ArcElement, BarController, BarElement, CategoryScale, Chart, DoughnutController,
  Filler, Legend, LineController, LineElement, LinearScale, PointElement, Tooltip,
} from 'chart.js';
import { DEFAULT_STATE } from './data/demo.js';
import { refreshIcons } from './ui/icons.js';
import './styles/dashboard.css';

Chart.register(
  ArcElement, BarController, BarElement, CategoryScale, DoughnutController,
  Filler, Legend, LineController, LineElement, LinearScale, PointElement, Tooltip,
);
Chart.defaults.font.family = '"Inter Variable", system-ui, sans-serif';

const STORAGE_KEY = 'heroes_finance_dashboard_v1';

// Per-table interactive UI state (search, filter, sort, pagination, bulk selection)
const tableState = {
  dashboard: { search: '', filter: 'all', sortKey: 'date', sortDir: 'desc', page: 1, pageSize: 5, selected: new Set() },
  transactions: { search: '', filter: 'all', sortKey: 'date', sortDir: 'desc', page: 1, pageSize: 6, selected: new Set() },
  analytics: { search: '', filter: 'all', sortKey: 'mrr', sortDir: 'desc', page: 1, pageSize: 5, selected: new Set() },
  cashflow: { search: '', filter: 'all', sortKey: 'amount', sortDir: 'desc', page: 1, pageSize: 5, selected: new Set() }
};

let appState = loadState();
const chartRegistry = {};
let currentModalContext = { entity: null, editId: null };
let pendingConfirmCallback = null;

/* ===================================================================== */
/* DEFENSIVE PERSISTENCE & UTILITIES                                     */
/* ===================================================================== */
function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return structuredCloneSafe(DEFAULT_STATE);
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.transactions) || !Array.isArray(parsed.analyticsStreams) || !Array.isArray(parsed.cashflows)) {
      return structuredCloneSafe(DEFAULT_STATE);
    }
    return {
      ...structuredCloneSafe(DEFAULT_STATE),
      ...parsed,
      crossFilter: { month: null, category: null, provider: null }
    };
  } catch (e) {
    return structuredCloneSafe(DEFAULT_STATE);
  }
}

function saveState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(appState));
  } catch (e) {
    // Silently ignore quota/privacy errors in restricted iframes
  }
}

function structuredCloneSafe(obj) {
  return JSON.parse(JSON.stringify(obj));
}

function escapeHTML(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatCurrency(val, showSign = false) {
  const num = Number(val) || 0;
  const absStr = Math.abs(num).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  if (showSign) return (num >= 0 ? '+$' : '-$') + absStr;
  return (num < 0 ? '-$' : '$') + absStr;
}

function formatCompactCurrency(val, showSign = false) {
  const num = Number(val) || 0;
  const absStr = Math.abs(num).toLocaleString('en-US', { maximumFractionDigits: 0 });
  if (showSign) return (num >= 0 ? '+$' : '-$') + absStr;
  return (num < 0 ? '-$' : '$') + absStr;
}

function formatShortDate(isoDate) {
  if (!isoDate) return 'Aug 10';
  const d = new Date(isoDate + 'T00:00:00');
  if (isNaN(d.getTime())) return escapeHTML(isoDate);
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

function animateCountUp(el, targetValue, prefix = '$', decimals = 2) {
  if (!el) return;
  const startVal = Number(el.dataset.currentVal || 0);
  const duration = 520;
  const startTime = performance.now();
  el.dataset.currentVal = targetValue;

  function step(now) {
    const progress = Math.min((now - startTime) / duration, 1);
    const eased = 1 - Math.pow(1 - progress, 3);
    const current = startVal + (targetValue - startVal) * eased;
    el.textContent = prefix + current.toLocaleString('en-US', {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals
    });
    if (progress < 1) requestAnimationFrame(step);
  }
  requestAnimationFrame(step);
}

function destroyChart(id) {
  if (chartRegistry[id]) {
    try { chartRegistry[id].destroy(); } catch (e) {}
    delete chartRegistry[id];
  }
}

/* ===================================================================== */
/* CRISP SVG BRAND BADGES (MATCHING SCREENSHOT 1:1)                      */
/* ===================================================================== */
function getProviderIconHTML(iconKey, avatarUrl = '', sizeClass = 'w-9 h-9') {
  if (avatarUrl && avatarUrl.trim().startsWith('http')) {
    const safeUrl = escapeHTML(avatarUrl.trim());
    return `<img src="${safeUrl}" alt="Logo" class="${sizeClass} rounded-full object-cover border border-slate-200 shrink-0" onerror="this.onerror=null;this.outerHTML=getProviderIconHTML('${escapeHTML(iconKey)}','','${sizeClass}')" />`;
  }
  switch ((iconKey || '').toLowerCase()) {
    case 'stripe':
      return `<div class="${sizeClass} rounded-full bg-[#635BFF] text-white flex items-center justify-center font-bold text-[15px] shadow-xs shrink-0">S</div>`;
    case 'paypal':
      return `<div class="${sizeClass} rounded-full bg-[#0070BA] text-white flex items-center justify-center font-bold text-[14px] italic shadow-xs shrink-0">P</div>`;
    case 'amazon':
      return `<div class="${sizeClass} rounded-full bg-[#111827] text-white flex items-center justify-center font-bold text-[15px] shadow-xs shrink-0">a</div>`;
    case 'dribbble':
      return `<div class="${sizeClass} rounded-full bg-[#EA4C89] text-white flex items-center justify-center shadow-xs shrink-0"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="M8.56 3.69c4.37 6.03 6.02 9.42 8.03 17.72m2.54-15.38c-3.72 4.35-8.94 5.66-16.88 5.85m19.5 1.9c-3.5-.93-6.63-.82-8.94 0-2.58.92-5.01 2.86-7.44 6.32"/></svg></div>`;
    case 'openai':
      return `<div class="${sizeClass} rounded-full bg-slate-100 text-slate-900 border border-slate-200/80 flex items-center justify-center shrink-0"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 3a4.5 4.5 0 0 1 4.2 6 4.5 4.5 0 0 1 2.1 7.6A4.5 4.5 0 0 1 12 21a4.5 4.5 0 0 1-6.3-4.4A4.5 4.5 0 0 1 7.8 9 4.5 4.5 0 0 1 12 3z"/><circle cx="12" cy="12" r="2.2"/></svg></div>`;
    case 'google':
      return `<div class="${sizeClass} rounded-full bg-slate-100 text-slate-900 border border-slate-200/80 flex items-center justify-center font-bold text-[15px] shrink-0">G</div>`;
    default:
      return `<div class="${sizeClass} rounded-full bg-brand-600 text-white flex items-center justify-center font-semibold text-xs shrink-0">${escapeHTML((iconKey || 'H').slice(0, 2).toUpperCase())}</div>`;
  }
}

function getToolIconHTML(iconKey) {
  switch (iconKey) {
    case 'openai':
      return `<div class="w-9 h-9 rounded-full bg-slate-100/90 text-slate-900 flex items-center justify-center shrink-0"><svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 2.8a4.5 4.5 0 0 1 4.2 6 4.5 4.5 0 0 1 2.1 7.6A4.5 4.5 0 0 1 12 21a4.5 4.5 0 0 1-6.3-4.4A4.5 4.5 0 0 1 7.8 9 4.5 4.5 0 0 1 12 2.8z"/><circle cx="12" cy="12" r="2.4"/></svg></div>`;
    case 'stripe':
      return `<div class="w-9 h-9 rounded-full bg-slate-100/90 text-slate-900 flex items-center justify-center font-extrabold text-[17px] shrink-0">S</div>`;
    case 'paypal':
      return `<div class="w-9 h-9 rounded-full bg-slate-100/90 text-slate-900 flex items-center justify-center font-extrabold italic text-[16px] shrink-0">P</div>`;
    default:
      return `<div class="w-9 h-9 rounded-full bg-slate-100/90 text-slate-900 flex items-center justify-center font-extrabold text-[16px] shrink-0">G</div>`;
  }
}

/* ===================================================================== */
/* COMPUTED FINANCIAL METRICS (LIVE SYNCED WITH CRUD & DATE RANGE)       */
/* ===================================================================== */
function getRangeMultiplier() {
  if (appState.dateRange === '7d') return 0.28;
  if (appState.dateRange === '90d') return 2.65;
  if (appState.dateRange === '1y') return 8.4;
  return 1;
}

function computeFinancials() {
  const mult = getRangeMultiplier();
  let rev = 0;
  let exp = 0;
  appState.transactions.forEach(t => {
    if (t.type === 'Revenue') rev += Number(t.amount) || 0;
    else exp += Number(t.amount) || 0;
  });
  const totalRev = rev * mult;
  const totalExp = exp * mult;
  const marginPct = totalRev > 0 ? Math.max(0, Math.min(99, Math.round(((totalRev - totalExp) / totalRev) * 100))) : 0;
  const streamMrr = appState.analyticsStreams.reduce((acc, s) => acc + (Number(s.mrr) || 0), 0);
  const moneyInsight = (totalRev * 6.2 + streamMrr);
  return { totalRev, totalExp, marginPct, moneyInsight, streamMrr };
}

/* ===================================================================== */
/* NAVIGATION & GLOBAL UI CONTROLS                                       */
/* ===================================================================== */
function navigateTo(tab) {
  appState.activeTab = tab;
  saveState();

  // Update desktop nav pills
  document.querySelectorAll('[data-nav]').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.nav === tab);
  });
  // Update mobile nav items
  document.querySelectorAll('[data-mobile-nav]').forEach(btn => {
    const active = btn.dataset.mobileNav === tab;
    btn.classList.toggle('bg-brand-50', active);
    btn.classList.toggle('text-brand-700', active);
  });

  // Toggle views
  document.querySelectorAll('.view-section').forEach(sec => sec.classList.add('hidden'));
  const target = document.getElementById('view-' + tab);
  if (target) target.classList.remove('hidden');

  // Update greeting & breadcrumb
  const titles = {
    dashboard: ['Good morning, Nadia.', 'Track your financial performance and insights'],
    analytics: ['Financial Analytics', 'Deep-dive into revenue velocity, category splits, and stream targets'],
    transactions: ['Transactions Hub', 'Audit, filter, and manage every inflow and vendor payout in real time'],
    cashflow: ['Cashflow & Treasury', 'Monitor liquidity forecasts, connected integrations, and scheduled flows']
  };
  const [h1, sub] = titles[tab] || titles.dashboard;
  const titleEl = document.getElementById('pageGreetingTitle');
  const subEl = document.getElementById('pageGreetingSub');
  const bcRow = document.getElementById('breadcrumbRow');
  const bcCur = document.getElementById('breadcrumbCurrent');
  if (titleEl) titleEl.textContent = h1;
  if (subEl) subEl.textContent = sub;
  if (bcRow && bcCur) {
    if (tab === 'dashboard') {
      bcRow.classList.add('hidden');
      bcRow.classList.remove('flex');
    } else {
      bcRow.classList.remove('hidden');
      bcRow.classList.add('flex');
      bcCur.textContent = tab.charAt(0).toUpperCase() + tab.slice(1);
    }
  }

  renderActiveView();
  window.scrollTo({ top: 0, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
}

function renderActiveView() {
  renderNotifications();
  if (appState.activeTab === 'dashboard') renderDashboardView();
  else if (appState.activeTab === 'analytics') renderAnalyticsView();
  else if (appState.activeTab === 'transactions') renderTransactionsView();
  else if (appState.activeTab === 'cashflow') renderCashflowView();
  refreshIcons();
}

function setDateRange(key, label) {
  appState.dateRange = key;
  appState.dateRangeLabel = label;
  const lbl = document.getElementById('dateRangeLabel');
  if (lbl) lbl.textContent = label;
  closeAllDropdowns();
  saveState();
  renderActiveView();
  showToast('Date range updated to ' + label, 'info');
}

function setRevenueChartPeriod(period) {
  appState.revPeriod = period;
  const lbl = document.getElementById('revPeriodLabel');
  if (lbl) lbl.textContent = period.charAt(0).toUpperCase() + period.slice(1);
  closeAllDropdowns();
  saveState();
  renderTotalRevenueChart();
  showToast('Revenue chart switched to ' + period + ' view', 'info');
}

function setAnalyticsRange(range) {
  appState.analyticsRange = range;
  document.querySelectorAll('.arange-btn').forEach(btn => {
    const isAct = btn.dataset.arange === range;
    btn.classList.toggle('bg-white', isAct);
    btn.classList.toggle('text-brand-700', isAct);
    btn.classList.toggle('shadow-xs', isAct);
    btn.classList.toggle('text-slate-600', !isAct);
  });
  saveState();
  renderAnalyticsAreaChart();
}

function setCashflowHorizon(horizon) {
  appState.cashflowHorizon = horizon;
  document.querySelectorAll('.cfh-btn').forEach(btn => {
    const isAct = btn.dataset.cfh === horizon;
    btn.classList.toggle('bg-white', isAct);
    btn.classList.toggle('text-brand-700', isAct);
    btn.classList.toggle('shadow-xs', isAct);
    btn.classList.toggle('text-slate-600', !isAct);
  });
  saveState();
  renderCashflowChart();
}

/* ===================================================================== */
/* VIEW 1: DASHBOARD RENDERING (1:1 CLONE + REAL CHARTS)                 */
/* ===================================================================== */
function renderDashboardView() {
  const { totalRev, totalExp, marginPct, moneyInsight } = computeFinancials();
  animateCountUp(document.getElementById('kpiTotalRevenue'), totalRev, '$', 2);
  animateCountUp(document.getElementById('kpiMonthlyExpense'), totalExp, '$', 2);
  animateCountUp(document.getElementById('kpiMoneyInsight'), moneyInsight, '$', 2);

  const mPct = document.getElementById('revMarginPct');
  const mBadge = document.getElementById('revMarginBadge');
  if (mPct) mPct.textContent = marginPct + '%';
  if (mBadge) mBadge.textContent = marginPct + '%';

  const promoCopy = document.getElementById('promoMetricCopy');
  if (promoCopy) {
    promoCopy.textContent = `Revenue rose 12.8% while expense fell 4.2% boosting operating margin to ${marginPct}%`;
  }

  renderDashboardActivity();
  renderToolsList('dashboardToolsList');
  renderMoneyInsightChart();
  renderTotalRevenueChart();
  renderEntityTable('dashboard');
}

function renderDashboardActivity() {
  const container = document.getElementById('dashboardActivityList');
  if (!container) return;
  const latest = [...appState.transactions]
    .sort((a, b) => (b.date || '').localeCompare(a.date || ''))
    .slice(0, 4);

  if (latest.length === 0) {
    container.innerHTML = `<div class="text-center py-8 text-xs text-slate-400">No recent activity yet. Add a transaction below.</div>`;
    return;
  }

  container.innerHTML = latest.map(tx => {
    const isRev = tx.type === 'Revenue';
    const signClass = isRev ? 'text-emerald-600' : 'text-rose-500';
    const formattedAmt = formatCompactCurrency(isRev ? tx.amount : -tx.amount, true);
    return `
      <div onclick="openDetailDrawer('transactions', '${escapeHTML(tx.id)}')" class="px-3.5 py-2.5 rounded-[14px] bg-[#F4F6FA] hover:bg-brand-50/70 border border-transparent hover:border-brand-100 flex items-center justify-between gap-2.5 cursor-pointer transition-all">
        <div class="flex items-center gap-3 min-w-0">
          ${getProviderIconHTML(tx.icon, tx.avatarUrl, 'w-9 h-9')}
          <div class="min-w-0">
            <p class="text-[13.5px] font-medium text-slate-900 truncate">${escapeHTML(tx.name)}</p>
            <p class="text-[11px] text-slate-400 truncate">${escapeHTML(tx.type)} &middot; ${formatShortDate(tx.date)}</p>
          </div>
        </div>
        <span class="text-[13px] font-semibold ${signClass} shrink-0">${formattedAmt}</span>
      </div>
    `;
  }).join('');
}

function renderToolsList(mountId) {
  const container = document.getElementById(mountId);
  if (!container) return;
  container.innerHTML = appState.connectedTools.map(tool => `
    <div class="flex items-center justify-between gap-3 py-1">
      <div class="flex items-center gap-3 min-w-0">
        ${getToolIconHTML(tool.icon)}
        <div class="min-w-0">
          <p class="text-[13.5px] font-medium text-slate-900 truncate">${escapeHTML(tool.name)}</p>
          <p class="text-[11px] text-slate-400 truncate">${escapeHTML(tool.subtitle)}</p>
        </div>
      </div>
      <button type="button" role="switch" aria-checked="${tool.enabled}" onclick="toggleConnectedTool('${escapeHTML(tool.id)}')" class="toggle-switch ${tool.enabled ? 'on' : ''}" aria-label="Toggle ${escapeHTML(tool.name)}"></button>
    </div>
  `).join('');

  const activeCount = appState.connectedTools.filter(t => t.enabled).length;
  const badge = document.getElementById('activeToolsBadge');
  if (badge) badge.textContent = `${activeCount} Active`;
}

function toggleConnectedTool(toolId) {
  const tool = appState.connectedTools.find(t => t.id === toolId);
  if (!tool) return;
  tool.enabled = !tool.enabled;
  saveState();
  renderToolsList('dashboardToolsList');
  renderToolsList('cashflowToolsList');
  showToast(`${tool.name} demo integration ${tool.enabled ? 'enabled' : 'disabled'}`, tool.enabled ? 'success' : 'info');
}

/* ===================================================================== */
/* CHART 1: MONEY INSIGHT HORIZONTAL FLOATING CAPSULE CHART              */
/* ===================================================================== */
function renderMoneyInsightChart() {
  const canvas = document.getElementById('moneyInsightChart');
  if (!canvas) return;
  destroyChart('moneyInsight');

  const mult = getRangeMultiplier();
  const baseRanges = [
    { label: '$2,750.00', range: [39, 51], badge: '+12%', cat: 'SaaS' },
    { label: '$2,750.00', range: [30, 42], badge: '+10%', cat: 'API' },
    { label: '$2,750.00', range: [18, 30], badge: '+10%', cat: 'Cloud' },
    { label: '$2,750.00', range: [25, 37], badge: '+10%', cat: 'Design' },
    { label: '$2,750.00', range: [30, 42], badge: '+10%', cat: 'Direct' }
  ];

  // Subtle dynamic shift from transaction count so CRUD updates chart visibly
  const txBoost = Math.min(8, Math.max(-6, (appState.transactions.length - 9) * 2));
  const dataRanges = baseRanges.map((item, idx) => {
    const shift = (idx % 2 === 0 ? txBoost : Math.round(txBoost * 0.5));
    const s = Math.max(8, Math.min(44, item.range[0] + shift));
    const e = Math.min(58, s + 12);
    return [s, e];
  });

  const capsulePlugin = {
    id: 'capsuleLabels',
    afterDatasetsDraw(chart) {
      const { ctx, chartArea } = chart;
      const meta = chart.getDatasetMeta(0);
      ctx.save();
      meta.data.forEach((bar, i) => {
        const props = bar.getProps(['x', 'y', 'base', 'height'], true);
        const left = Math.min(props.x, props.base);
        const right = Math.max(props.x, props.base);
        const width = right - left;
        const centerX = left + width / 2;

        // Left faint amount label inside track (like screenshot $2,750.00)
        ctx.font = '500 9.5px Inter Variable, sans-serif';
        ctx.fillStyle = '#94A3B8';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        const displayAmt = '$' + Math.round(2750 * mult).toLocaleString('en-US') + '.00';
        ctx.fillText(displayAmt, chartArea.left + 4, props.y);

        // Badge text inside dark capsule
        ctx.font = '600 9.5px Inter Variable, sans-serif';
        ctx.fillStyle = '#FFFFFF';
        ctx.textAlign = 'center';
        ctx.fillText(baseRanges[i].badge, centerX, props.y + 0.5);
      });
      ctx.restore();
    }
  };

  chartRegistry.moneyInsight = new Chart(canvas, {
    type: 'bar',
    data: {
      labels: ['W1', 'W2', 'W3', 'W4', 'W5'],
      datasets: [{
        label: 'Insight Range',
        data: dataRanges,
        backgroundColor: '#1E1B4B',
        hoverBackgroundColor: '#4F46E5',
        borderRadius: 6,
        borderSkipped: false,
        barThickness: 17
      }]
    },
    options: {
      indexAxis: 'y',
      responsive: true,
      maintainAspectRatio: false,
      onClick: () => navigateTo('analytics'),
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: '#0F172A',
          padding: 10,
          cornerRadius: 10,
          callbacks: {
            title: (items) => baseRanges[items[0].dataIndex].cat + ' Segment',
            label: (ctx) => `Score band: ${ctx.raw[0]}–${ctx.raw[1]} (${baseRanges[ctx.dataIndex].badge})`
          }
        }
      },
      scales: {
        x: {
          min: 0,
          max: 60,
          grid: { color: 'rgba(226, 232, 240, 0.45)', drawTicks: false },
          border: { display: false },
          ticks: {
            stepSize: 10,
            color: '#94A3B8',
            font: { size: 10, family: 'Inter Variable' },
            callback: v => v === 0 ? '00' : String(v)
          }
        },
        y: {
          grid: { display: false },
          border: { display: false },
          ticks: { display: false }
        }
      }
    },
    plugins: [capsulePlugin]
  });
}

/* ===================================================================== */
/* CHART 2: TOTAL REVENUE SIGNATURE VERTICAL HATCHED BAR-CAP CHART       */
/* ===================================================================== */
function renderTotalRevenueChart() {
  const canvas = document.getElementById('totalRevenueChart');
  if (!canvas) return;
  destroyChart('totalRevenue');

  const mult = getRangeMultiplier();
  let labels = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep'];
  let revData = [29200, 14500, 10800, 23600, 16900, 15200, 22400, 24800, 11400];
  let expData = [12800, 18900, 6200, 12100, 13400, 8200, 27400, 19800, 15400];

  if (appState.revPeriod === 'weekly') {
    labels = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    revData = [8400, 12200, 15600, 11400, 19800, 14200, 9600];
    expData = [4100, 5200, 6800, 4900, 7400, 3800, 2900];
  } else if (appState.revPeriod === 'yearly') {
    labels = ['2021', '2022', '2023', '2024', '2025', '2026'];
    revData = [12500, 17800, 21400, 24900, 27600, 29800];
    expData = [9200, 11400, 13100, 14800, 12900, 11200];
  } else {
    // Inject live CRUD totals into matching months so changes reflect immediately!
    const monthMap = {};
    appState.transactions.forEach(tx => {
      const m = tx.month || 'Aug';
      if (!monthMap[m]) monthMap[m] = { rev: 0, exp: 0 };
      if (tx.type === 'Revenue') monthMap[m].rev += Number(tx.amount) || 0;
      else monthMap[m].exp += Number(tx.amount) || 0;
    });
    labels.forEach((m, i) => {
      if (monthMap[m]) {
        if (monthMap[m].rev > 0) revData[i] = Math.min(32000, Math.round(monthMap[m].rev * 0.52 * mult));
        if (monthMap[m].exp > 0) expData[i] = Math.min(30000, Math.round(monthMap[m].exp * 1.45 * mult));
      }
    });
  }

  // Signature vertical hatched/striped column cap plugin (exact visual match to screenshot!)
  const hatchedCapPlugin = {
    id: 'hatchedCapPlugin',
    afterDatasetsDraw(chart) {
      const { ctx } = chart;
      chart.data.datasets.forEach((ds, dsIndex) => {
        const meta = chart.getDatasetMeta(dsIndex);
        if (meta.hidden) return;
        const capColor = dsIndex === 0 ? '#4F46E5' : '#10B981';
        const stripeColor = dsIndex === 0 ? 'rgba(79, 70, 229, 0.24)' : 'rgba(16, 185, 129, 0.24)';

        ctx.save();
        meta.data.forEach(bar => {
          const { x, y, base, width } = bar.getProps(['x', 'y', 'base', 'width'], true);
          const left = x - width / 2;
          const right = x + width / 2;
          const height = base - y;
          if (height <= 2) return;

          // Draw crisp vertical hatched lines inside the bar
          ctx.strokeStyle = stripeColor;
          ctx.lineWidth = 1;
          for (let lx = left + 2; lx <= right - 1; lx += 3) {
            ctx.beginPath();
            ctx.moveTo(lx, y + 3);
            ctx.lineTo(lx, base);
            ctx.stroke();
          }

          // Draw signature thick colored top cap
          ctx.fillStyle = capColor;
          ctx.beginPath();
          ctx.roundRect(left, y, width, 3.5, 2);
          ctx.fill();
        });
        ctx.restore();
      });
    }
  };

  const crosshairPlugin = {
    id: 'verticalCrosshair',
    afterDraw(chart) {
      if (chart.tooltip && chart.tooltip._active && chart.tooltip._active.length) {
        const ctx = chart.ctx;
        const activeX = chart.tooltip._active[0].element.x;
        const topY = chart.scales.y.top;
        const bottomY = chart.scales.y.bottom;
        ctx.save();
        ctx.beginPath();
        ctx.setLineDash([4, 4]);
        ctx.moveTo(activeX, topY);
        ctx.lineTo(activeX, bottomY);
        ctx.lineWidth = 1;
        ctx.strokeStyle = 'rgba(79, 70, 229, 0.35)';
        ctx.stroke();
        ctx.restore();
      }
    }
  };

  chartRegistry.totalRevenue = new Chart(canvas, {
    type: 'bar',
    data: {
      labels,
      datasets: [
        {
          label: 'Revenue',
          data: revData,
          backgroundColor: 'rgba(79, 70, 229, 0.08)',
          hoverBackgroundColor: 'rgba(79, 70, 229, 0.18)',
          borderRadius: 2,
          barPercentage: 0.78,
          categoryPercentage: 0.72
        },
        {
          label: 'Expense',
          data: expData,
          backgroundColor: 'rgba(16, 185, 129, 0.08)',
          hoverBackgroundColor: 'rgba(16, 185, 129, 0.18)',
          borderRadius: 2,
          barPercentage: 0.78,
          categoryPercentage: 0.72
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      onClick: (evt, elements) => {
        if (elements.length > 0 && appState.revPeriod === 'monthly') {
          const monthLabel = labels[elements[0].index];
          appState.crossFilter.month = monthLabel;
          const banner = document.getElementById('chartCrossFilterBanner');
          const txt = document.getElementById('chartCrossFilterText');
          if (banner && txt) {
            banner.classList.remove('hidden');
            txt.textContent = `Cross-filtering ledger by month: ${monthLabel}`;
          }
          tableState.dashboard.page = 1;
          renderEntityTable('dashboard');
          showToast(`Filtered ledger by ${monthLabel}`, 'info');
        }
      },
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: '#0F172A',
          titleColor: '#F8FAFC',
          bodyColor: '#E2E8F0',
          padding: 12,
          cornerRadius: 12,
          displayColors: true,
          callbacks: {
            label: ctx => ` ${ctx.dataset.label}: ${formatCurrency(ctx.parsed.y)}`
          }
        }
      },
      scales: {
        x: {
          grid: { display: false },
          border: { display: false },
          ticks: { color: '#94A3B8', font: { size: 11, family: 'Inter Variable' } }
        },
        y: {
          beginAtZero: true,
          suggestedMax: 30000,
          grid: { color: 'rgba(226, 232, 240, 0.55)', borderDash: [3, 3] },
          border: { display: false },
          ticks: {
            stepSize: 10000,
            color: '#94A3B8',
            font: { size: 10.5, family: 'Inter Variable' },
            callback: v => v === 0 ? '0' : (v / 1000) + 'K'
          }
        }
      }
    },
    plugins: [hatchedCapPlugin, crosshairPlugin]
  });
}

function toggleRevenueSeries(dsIndex) {
  const chart = chartRegistry.totalRevenue;
  if (!chart) return;
  const isVisible = chart.isDatasetVisible(dsIndex);
  chart.setDatasetVisibility(dsIndex, !isVisible);
  chart.update();
  const btn = document.getElementById(dsIndex === 0 ? 'legendRevenueBtn' : 'legendExpenseBtn');
  if (btn) btn.classList.toggle('opacity-40', isVisible);
}

function clearChartCrossFilter() {
  appState.crossFilter.month = null;
  const banner = document.getElementById('chartCrossFilterBanner');
  if (banner) banner.classList.add('hidden');
  renderEntityTable('dashboard');
}

/* ===================================================================== */
/* HEROES AI ASSISTANT (LIVE DATA-AWARE RESPONSES)                       */
/* ===================================================================== */
function askAiQuick(promptText) {
  const input = document.getElementById('aiInput');
  if (input) input.value = promptText;
  runAiResponse(promptText);
}

function handleAiSubmit(e) {
  e.preventDefault();
  const input = document.getElementById('aiInput');
  const text = (input ? input.value : '').trim();
  if (!text) return;
  runAiResponse(text);
}

function runAiResponse(userText) {
  const promptsPanel = document.getElementById('aiPromptsPanel');
  const chatPanel = document.getElementById('aiChatPanel');
  const messages = document.getElementById('aiMessages');
  const input = document.getElementById('aiInput');
  if (!promptsPanel || !chatPanel || !messages) return;

  promptsPanel.classList.add('hidden');
  chatPanel.classList.remove('hidden');

  const { totalRev, totalExp, marginPct, streamMrr } = computeFinancials();
  const lower = userText.toLowerCase();
  let reply = `Current revenue is ${formatCurrency(totalRev)} with ${formatCurrency(totalExp)} in expenses, yielding a strong ${marginPct}% operating margin across ${appState.transactions.length} tracked records.`;
  if (lower.includes('expense') || lower.includes('cost')) {
    reply = `Monthly expenses total ${formatCurrency(totalExp)}. Largest outflows are PayPal & Cloud Infrastructure. Automating approval rules can save an estimated 4.2% next month.`;
  } else if (lower.includes('storage') || lower.includes('cloud') || lower.includes('sync')) {
    const activeTools = appState.connectedTools.filter(t => t.enabled).map(t => t.name).join(', ') || 'None';
    reply = `Ledger changes are saved in this browser. Enabled demo integrations: ${activeTools}. No data is synced to the cloud.`;
  } else if (lower.includes('stream') || lower.includes('mrr')) {
    reply = `Monthly recurring revenue across ${appState.analyticsStreams.length} sample streams is ${formatCurrency(streamMrr)}.`;
  }

  messages.innerHTML += `
    <div class="flex justify-end">
      <div class="px-3 py-2 rounded-2xl rounded-tr-sm bg-brand-600 text-white max-w-[85%] leading-relaxed">${escapeHTML(userText)}</div>
    </div>
    <div class="flex justify-start">
      <div class="px-3 py-2 rounded-2xl rounded-tl-sm bg-slate-100 text-slate-700 max-w-[90%] leading-relaxed">${escapeHTML(reply)}</div>
    </div>
  `;
  messages.scrollTop = messages.scrollHeight;
  if (input) input.value = '';
}

function resetAiPanel() {
  const promptsPanel = document.getElementById('aiPromptsPanel');
  const chatPanel = document.getElementById('aiChatPanel');
  if (promptsPanel) promptsPanel.classList.remove('hidden');
  if (chatPanel) chatPanel.classList.add('hidden');
}

/* ===================================================================== */
/* VIEW 2: ANALYTICS RENDERING                                           */
/* ===================================================================== */
function renderAnalyticsView() {
  const { totalRev, marginPct, streamMrr } = computeFinancials();
  const totalTarget = appState.analyticsStreams.reduce((a, b) => a + (Number(b.target) || 0), 0);
  const attainment = totalTarget > 0 ? Math.round((streamMrr / totalTarget) * 100) : 0;
  const avgGrowth = appState.analyticsStreams.length
    ? (appState.analyticsStreams.reduce((a, b) => a + (Number(b.growth) || 0), 0) / appState.analyticsStreams.length).toFixed(1)
    : '0.0';

  const kpiMount = document.getElementById('analyticsKpiRow');
  if (kpiMount) {
    kpiMount.innerHTML = `
      <div class="kpi-glass-card rounded-[20px] p-5">
        <span class="text-xs font-medium text-slate-600">Monthly Recurring Revenue</span>
        <div class="mt-3 flex items-end justify-between"><span class="text-2xl font-semibold text-slate-900">${formatCurrency(streamMrr)}</span><span class="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-100 text-emerald-700">+${avgGrowth}%</span></div>
      </div>
      <div class="kpi-glass-card rounded-[20px] p-5">
        <span class="text-xs font-medium text-slate-600">Quota Attainment</span>
        <div class="mt-3 flex items-end justify-between"><span class="text-2xl font-semibold text-slate-900">${attainment}%</span><span class="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-brand-100 text-brand-700">Target ${formatCompactCurrency(totalTarget)}</span></div>
      </div>
      <div class="kpi-glass-card rounded-[20px] p-5">
        <span class="text-xs font-medium text-slate-600">Operating Margin</span>
        <div class="mt-3 flex items-end justify-between"><span class="text-2xl font-semibold text-slate-900">${marginPct}%</span><span class="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-100 text-amber-700">Top Quartile</span></div>
      </div>
      <div class="kpi-glass-card rounded-[20px] p-5">
        <span class="text-xs font-medium text-slate-600">Active Revenue Streams</span>
        <div class="mt-3 flex items-end justify-between"><span class="text-2xl font-semibold text-slate-900">${appState.analyticsStreams.length}</span><span class="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-700">${formatCompactCurrency(totalRev)} Vol</span></div>
      </div>
    `;
  }

  renderAnalyticsAreaChart();
  renderAnalyticsDonutChart();
  renderEntityTable('analytics');
}

function renderAnalyticsAreaChart() {
  const canvas = document.getElementById('analyticsAreaChart');
  if (!canvas) return;
  destroyChart('analyticsArea');

  const map = {
    '7d': { labels: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'], rev: [11200, 14800, 13900, 17400, 21200, 18900, 22400], exp: [3100, 3800, 3400, 4200, 4800, 3600, 3900] },
    '30d': { labels: ['Wk 1', 'Wk 2', 'Wk 3', 'Wk 4', 'Wk 5', 'Wk 6'], rev: [44200, 51800, 58400, 66900, 72400, 78458], exp: [11800, 10900, 10200, 9800, 9400, 9152] },
    '1y': { labels: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'], rev: [42000, 48000, 52000, 59000, 64000, 69000, 74000, 78458, 83000, 89000, 94500, 102000], exp: [14000, 13200, 12800, 11900, 11200, 10500, 9800, 9152, 9400, 9900, 10200, 10800] }
  };
  const cfg = map[appState.analyticsRange] || map['30d'];
  const ctx = canvas.getContext('2d');
  const gradRev = ctx.createLinearGradient(0, 0, 0, 260);
  gradRev.addColorStop(0, 'rgba(79, 70, 229, 0.28)');
  gradRev.addColorStop(1, 'rgba(79, 70, 229, 0.01)');

  const gradExp = ctx.createLinearGradient(0, 0, 0, 260);
  gradExp.addColorStop(0, 'rgba(245, 158, 11, 0.24)');
  gradExp.addColorStop(1, 'rgba(245, 158, 11, 0.01)');

  chartRegistry.analyticsArea = new Chart(canvas, {
    type: 'line',
    data: {
      labels: cfg.labels,
      datasets: [
        { label: 'Gross Revenue', data: cfg.rev, borderColor: '#4F46E5', backgroundColor: gradRev, fill: true, tension: 0.42, borderWidth: 2.5, pointRadius: 3.5, pointHoverRadius: 6, pointBackgroundColor: '#4F46E5' },
        { label: 'Operating Expense', data: cfg.exp, borderColor: '#F59E0B', backgroundColor: gradExp, fill: true, tension: 0.42, borderWidth: 2.2, pointRadius: 3, pointHoverRadius: 5, pointBackgroundColor: '#F59E0B' }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      plugins: {
        legend: { position: 'top', align: 'end', labels: { usePointStyle: true, boxWidth: 8, font: { size: 12, family: 'Inter Variable' } } },
        tooltip: { backgroundColor: '#0F172A', padding: 12, cornerRadius: 10, callbacks: { label: c => ` ${c.dataset.label}: ${formatCurrency(c.parsed.y)}` } }
      },
      scales: {
        x: { grid: { display: false }, border: { display: false }, ticks: { color: '#64748B', font: { size: 11 } } },
        y: { grid: { color: 'rgba(226,232,240,0.6)' }, border: { display: false }, ticks: { color: '#64748B', font: { size: 11 }, callback: v => '$' + (v / 1000) + 'k' } }
      }
    }
  });
}

function renderAnalyticsDonutChart() {
  const canvas = document.getElementById('analyticsDonutChart');
  if (!canvas) return;
  destroyChart('analyticsDonut');

  const grouped = {};
  appState.analyticsStreams.forEach(s => {
    grouped[s.category] = (grouped[s.category] || 0) + (Number(s.mrr) || 0);
  });
  const labels = Object.keys(grouped);
  const data = Object.values(grouped);
  const palette = ['#4F46E5', '#10B981', '#F59E0B', '#6366F1', '#0EA5E9', '#EC4899'];

  chartRegistry.analyticsDonut = new Chart(canvas, {
    type: 'doughnut',
    data: {
      labels,
      datasets: [{ data, backgroundColor: palette.slice(0, labels.length), borderWidth: 2, borderColor: '#FFFFFF', hoverOffset: 8 }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      cutout: '66%',
      onClick: (evt, els) => {
        if (els.length > 0) {
          const cat = labels[els[0].index];
          tableState.analytics.search = cat;
          tableState.analytics.page = 1;
          renderEntityTable('analytics');
          showToast(`Filtered revenue streams by ${cat}`, 'info');
        }
      },
      plugins: {
        legend: { position: 'bottom', labels: { usePointStyle: true, boxWidth: 8, padding: 14, font: { size: 11.5, family: 'Inter Variable' } } },
        tooltip: { backgroundColor: '#0F172A', padding: 10, cornerRadius: 10, callbacks: { label: c => ` ${c.label}: ${formatCurrency(c.parsed)} MRR` } }
      }
    }
  });
}

/* ===================================================================== */
/* VIEW 3: TRANSACTIONS RENDERING                                        */
/* ===================================================================== */
function renderTransactionsView() {
  const { totalRev, totalExp } = computeFinancials();
  const pendingCount = appState.transactions.filter(t => t.status === 'Pending').length;
  const completedCount = appState.transactions.filter(t => t.status === 'Completed').length;

  const kpiGrid = document.getElementById('txKpiGrid');
  if (kpiGrid) {
    kpiGrid.innerHTML = `
      <div class="kpi-glass-card rounded-[20px] p-4 flex flex-col justify-between">
        <span class="text-xs font-medium text-slate-600">Total Inflow</span>
        <span class="text-xl font-semibold text-emerald-600 mt-3">${formatCompactCurrency(totalRev, true)}</span>
      </div>
      <div class="kpi-glass-card rounded-[20px] p-4 flex flex-col justify-between">
        <span class="text-xs font-medium text-slate-600">Total Outflow</span>
        <span class="text-xl font-semibold text-rose-500 mt-3">${formatCompactCurrency(-totalExp, true)}</span>
      </div>
      <div class="bento-card rounded-[20px] p-4 flex flex-col justify-between">
        <span class="text-xs font-medium text-slate-500">Completed</span>
        <span class="text-xl font-semibold text-slate-900 mt-3">${completedCount} <span class="text-xs font-normal text-slate-400">txns</span></span>
      </div>
      <div class="bento-card rounded-[20px] p-4 flex flex-col justify-between">
        <span class="text-xs font-medium text-slate-500">Pending Review</span>
        <span class="text-xl font-semibold text-amber-600 mt-3">${pendingCount} <span class="text-xs font-normal text-slate-400">txns</span></span>
      </div>
    `;
  }

  renderTxVolumeChart();
  renderEntityTable('transactions');
}

function renderTxVolumeChart() {
  const canvas = document.getElementById('txVolumeChart');
  if (!canvas) return;
  destroyChart('txVolume');

  const grouped = {};
  appState.transactions.forEach(t => {
    grouped[t.name] = (grouped[t.name] || 0) + (Number(t.amount) || 0);
  });
  const labels = Object.keys(grouped);
  const values = Object.values(grouped);

  chartRegistry.txVolume = new Chart(canvas, {
    type: 'bar',
    data: {
      labels,
      datasets: [{
        label: 'Total Volume',
        data: values,
        backgroundColor: '#4F46E5',
        hoverBackgroundColor: '#4338CA',
        borderRadius: 8,
        maxBarThickness: 42
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      onClick: (evt, els) => {
        if (els.length > 0) {
          const prov = labels[els[0].index];
          tableState.transactions.search = prov;
          tableState.transactions.page = 1;
          renderEntityTable('transactions');
          showToast(`Filtered transactions by ${prov}`, 'info');
        }
      },
      plugins: {
        legend: { display: false },
        tooltip: { backgroundColor: '#0F172A', padding: 10, cornerRadius: 10, callbacks: { label: c => ` Volume: ${formatCurrency(c.parsed.y)}` } }
      },
      scales: {
        x: { grid: { display: false }, border: { display: false }, ticks: { color: '#64748B', font: { size: 11.5 } } },
        y: { grid: { color: 'rgba(226,232,240,0.6)' }, border: { display: false }, ticks: { color: '#64748B', font: { size: 11 }, callback: v => '$' + (v / 1000) + 'k' } }
      }
    }
  });
}

/* ===================================================================== */
/* VIEW 4: CASHFLOW RENDERING                                            */
/* ===================================================================== */
function renderCashflowView() {
  const inflows = appState.cashflows.filter(c => c.flowType === 'Inflow').reduce((a, b) => a + (Number(b.amount) || 0), 0);
  const outflows = appState.cashflows.filter(c => c.flowType === 'Outflow').reduce((a, b) => a + (Number(b.amount) || 0), 0);
  const net = inflows - outflows;

  const kpiRow = document.getElementById('cashflowKpiRow');
  if (kpiRow) {
    kpiRow.innerHTML = `
      <div class="kpi-glass-card rounded-[20px] p-5">
        <span class="text-xs font-medium text-slate-600">Scheduled Inflows</span>
        <div class="mt-3 flex items-end justify-between"><span class="text-2xl font-semibold text-emerald-600">${formatCurrency(inflows)}</span><span class="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-100 text-emerald-700">Liquidity +</span></div>
      </div>
      <div class="kpi-glass-card rounded-[20px] p-5">
        <span class="text-xs font-medium text-slate-600">Scheduled Outflows</span>
        <div class="mt-3 flex items-end justify-between"><span class="text-2xl font-semibold text-rose-600">${formatCurrency(outflows)}</span><span class="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-rose-100 text-rose-600">Commitments</span></div>
      </div>
      <div class="promo-indigo-card rounded-[20px] p-5 text-white">
        <span class="text-xs font-medium text-indigo-100">Net Projected Cashflow</span>
        <div class="mt-3 flex items-end justify-between"><span class="text-2xl font-semibold">${formatCurrency(net, true)}</span><span class="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-white/20 text-white">Healthy Runway</span></div>
      </div>
    `;
  }

  renderToolsList('cashflowToolsList');
  renderCashflowChart();
  renderEntityTable('cashflow');
}

function renderCashflowChart() {
  const canvas = document.getElementById('cashflowBarChart');
  if (!canvas) return;
  destroyChart('cashflowBar');

  const inflows = appState.cashflows.filter(c => c.flowType === 'Inflow').reduce((a, b) => a + (Number(b.amount) || 0), 0);
  const outflows = appState.cashflows.filter(c => c.flowType === 'Outflow').reduce((a, b) => a + (Number(b.amount) || 0), 0);

  const isQ = appState.cashflowHorizon === 'quarterly';
  const labels = isQ ? ['Q1 2026', 'Q2 2026', 'Q3 2026', 'Q4 2026'] : ['Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep'];
  const inSeries = labels.map((_, i) => Math.round(inflows * (0.78 + i * 0.08)));
  const outSeries = labels.map((_, i) => Math.round(outflows * (0.85 + (i % 3) * 0.06)));

  chartRegistry.cashflowBar = new Chart(canvas, {
    type: 'bar',
    data: {
      labels,
      datasets: [
        { label: 'Inflow', data: inSeries, backgroundColor: '#4F46E5', borderRadius: 6, maxBarThickness: 30 },
        { label: 'Outflow', data: outSeries, backgroundColor: '#F59E0B', borderRadius: 6, maxBarThickness: 30 }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { position: 'top', align: 'end', labels: { usePointStyle: true, boxWidth: 8, font: { size: 12 } } },
        tooltip: { backgroundColor: '#0F172A', padding: 10, cornerRadius: 10, callbacks: { label: c => ` ${c.dataset.label}: ${formatCurrency(c.parsed.y)}` } }
      },
      scales: {
        x: { grid: { display: false }, border: { display: false }, ticks: { color: '#64748B', font: { size: 11.5 } } },
        y: { grid: { color: 'rgba(226,232,240,0.6)' }, border: { display: false }, ticks: { color: '#64748B', font: { size: 11 }, callback: v => '$' + (v / 1000) + 'k' } }
      }
    }
  });
}

/* ===================================================================== */
/* UNIVERSAL INTERACTIVE TABLE ENGINE (SEARCH, FILTER, SORT, PAGE, BULK) */
/* ===================================================================== */
function getEntityConfig(tableKey) {
  if (tableKey === 'dashboard' || tableKey === 'transactions') {
    return {
      dataKey: 'transactions',
      mountId: tableKey === 'dashboard' ? 'dashboardTableMount' : 'transactionsTableMount',
      filterOptions: [
        { value: 'all', label: 'All Types' },
        { value: 'Revenue', label: 'Revenue' },
        { value: 'Expense', label: 'Expense' },
        { value: 'Completed', label: 'Status: Completed' },
        { value: 'Pending', label: 'Status: Pending' }
      ],
      columns: [
        { key: 'name', label: 'Provider / Entity', sortable: true },
        { key: 'type', label: 'Type', sortable: true },
        { key: 'date', label: 'Date', sortable: true },
        { key: 'amount', label: 'Amount', sortable: true },
        { key: 'status', label: 'Status', sortable: true }
      ]
    };
  }
  if (tableKey === 'analytics') {
    return {
      dataKey: 'analyticsStreams',
      mountId: 'analyticsTableMount',
      filterOptions: [
        { value: 'all', label: 'All Statuses' },
        { value: 'Accelerating', label: 'Accelerating' },
        { value: 'On Track', label: 'On Track' },
        { value: 'Needs Review', label: 'Needs Review' }
      ],
      columns: [
        { key: 'name', label: 'Revenue Stream', sortable: true },
        { key: 'category', label: 'Category', sortable: true },
        { key: 'mrr', label: 'Monthly MRR', sortable: true },
        { key: 'growth', label: 'Growth', sortable: true },
        { key: 'status', label: 'Status', sortable: true }
      ]
    };
  }
  return {
    dataKey: 'cashflows',
    mountId: 'cashflowTableMount',
    filterOptions: [
      { value: 'all', label: 'All Flows' },
      { value: 'Inflow', label: 'Inflow' },
      { value: 'Outflow', label: 'Outflow' },
      { value: 'Active', label: 'Status: Active' },
      { value: 'Paused', label: 'Status: Paused' }
    ],
    columns: [
      { key: 'account', label: 'Account / Flow', sortable: true },
      { key: 'category', label: 'Classification', sortable: true },
      { key: 'schedule', label: 'Schedule', sortable: true },
      { key: 'amount', label: 'Amount', sortable: true },
      { key: 'status', label: 'Status', sortable: true }
    ]
  };
}

function renderEntityTable(tableKey) {
  const cfg = getEntityConfig(tableKey);
  const mount = document.getElementById(cfg.mountId);
  if (!mount) return;
  const st = tableState[tableKey];
  const rawItems = appState[cfg.dataKey] || [];

  // Filter & Search
  let filtered = rawItems.filter(item => {
    if (tableKey === 'dashboard' && appState.crossFilter.month) {
      if ((item.month || '') !== appState.crossFilter.month) return false;
    }
    if (st.filter !== 'all') {
      const match = item.type === st.filter || item.status === st.filter || item.flowType === st.filter;
      if (!match) return false;
    }
    if (st.search.trim()) {
      const q = st.search.trim().toLowerCase();
      const hay = Object.values(item).join(' ').toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  // Sort
  filtered.sort((a, b) => {
    const va = a[st.sortKey];
    const vb = b[st.sortKey];
    if (typeof va === 'number' && typeof vb === 'number') {
      return st.sortDir === 'asc' ? va - vb : vb - va;
    }
    return st.sortDir === 'asc'
      ? String(va || '').localeCompare(String(vb || ''))
      : String(vb || '').localeCompare(String(va || ''));
  });

  const total = filtered.length;
  const totalPages = Math.max(1, Math.ceil(total / st.pageSize));
  if (st.page > totalPages) st.page = totalPages;
  const startIdx = (st.page - 1) * st.pageSize;
  const pageItems = filtered.slice(startIdx, startIdx + st.pageSize);
  const allPageSelected = pageItems.length > 0 && pageItems.every(i => st.selected.has(i.id));

  // Toolbar + Bulk Bar + Table + Pagination
  const entityName = cfg.dataKey === 'transactions' ? 'transactions' : (cfg.dataKey === 'analyticsStreams' ? 'analytics' : 'cashflow');

  mount.innerHTML = `
    <div class="space-y-3.5">
      <!-- Controls Row -->
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div class="flex flex-wrap items-center gap-2 flex-1">
          <div class="relative flex-1 min-w-[200px] max-w-xs">
            <i data-lucide="search" class="w-3.5 h-3.5 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2"></i>
            <input
              type="text"
              value="${escapeHTML(st.search)}"
              oninput="updateTableSearch('${tableKey}', this.value)"
              placeholder="Search records..."
              class="w-full h-9 pl-9 pr-3 rounded-xl bg-slate-50 border border-slate-200/80 text-xs text-slate-800 placeholder:text-slate-400 focus:bg-white focus:border-brand-400 focus:outline-none transition-all"
            />
          </div>
          <select onchange="updateTableFilter('${tableKey}', this.value)" class="h-9 px-3 rounded-xl bg-slate-50 border border-slate-200/80 text-xs font-medium text-slate-700 focus:bg-white focus:border-brand-400 focus:outline-none">
            ${cfg.filterOptions.map(o => `<option value="${escapeHTML(o.value)}" ${st.filter === o.value ? 'selected' : ''}>${escapeHTML(o.label)}</option>`).join('')}
          </select>
        </div>
        <div class="flex items-center gap-2 text-xs text-slate-500">
          <span>Rows:</span>
          <select onchange="updateTablePageSize('${tableKey}', this.value)" class="h-8 px-2 rounded-lg bg-slate-50 border border-slate-200 text-xs font-medium text-slate-700 focus:outline-none">
            ${[5, 6, 10, 20].map(n => `<option value="${n}" ${st.pageSize === n ? 'selected' : ''}>${n}</option>`).join('')}
          </select>
        </div>
      </div>

      <!-- Dynamic Bulk Actions Bar -->
      ${st.selected.size > 0 ? `
        <div class="px-4 py-2.5 rounded-xl bg-brand-50 border border-brand-200/80 flex flex-wrap items-center justify-between gap-2 animate-enter">
          <span class="text-xs font-semibold text-brand-800">${st.selected.size} item(s) selected</span>
          <div class="flex items-center gap-2">
            <button type="button" onclick="bulkToggleStatus('${tableKey}')" class="px-3 py-1.5 rounded-lg bg-white border border-brand-200 text-brand-700 hover:bg-brand-100 text-xs font-semibold transition-colors">Toggle Status</button>
            <button type="button" onclick="confirmBulkDelete('${tableKey}')" class="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold transition-colors">Delete Selected</button>
            <button type="button" onclick="clearTableSelection('${tableKey}')" class="px-2 py-1.5 text-xs text-slate-500 hover:text-slate-800">Cancel</button>
          </div>
        </div>
      ` : ''}

      <!-- Responsive Table Container -->
      <div class="overflow-x-auto rounded-xl border border-slate-100">
        <table class="w-full text-left border-collapse min-w-[660px]">
          <thead>
            <tr class="bg-slate-50/90 border-b border-slate-100 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              <th class="py-3 pl-4 pr-2 w-10">
                <input type="checkbox" ${allPageSelected ? 'checked' : ''} onchange="toggleSelectAll('${tableKey}', this.checked)" class="rounded border-slate-300 text-brand-600 focus:ring-brand-500 cursor-pointer" aria-label="Select all" />
              </th>
              ${cfg.columns.map(col => {
                const activeSort = st.sortKey === col.key;
                const arrow = activeSort ? (st.sortDir === 'asc' ? 'arrow-up' : 'arrow-down') : 'arrow-up-down';
                return `
                  <th class="py-3 px-3">
                    <button type="button" onclick="toggleTableSort('${tableKey}', '${col.key}')" class="inline-flex items-center gap-1 hover:text-brand-700 transition-colors ${activeSort ? 'text-brand-700' : ''}">
                      <span>${escapeHTML(col.label)}</span>
                      <i data-lucide="${arrow}" class="w-3 h-3"></i>
                    </button>
                  </th>
                `;
              }).join('')}
              <th class="py-3 pl-3 pr-4 text-right">Actions</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-100 text-[13px]">
            ${pageItems.length === 0 ? `
              <tr>
                <td colspan="${cfg.columns.length + 2}" class="py-12 text-center">
                  <div class="inline-flex flex-col items-center">
                    <div class="w-11 h-11 rounded-full bg-slate-100 text-slate-400 flex items-center justify-center mb-2.5">
                      <i data-lucide="inbox" class="w-5 h-5"></i>
                    </div>
                    <p class="text-sm font-medium text-slate-700">No matching records found</p>
                    <p class="text-xs text-slate-400 mt-0.5">Try adjusting your search or filter criteria</p>
                    <button type="button" onclick="resetTableFilters('${tableKey}')" class="mt-3 px-3.5 py-1.5 rounded-full bg-brand-50 text-brand-700 hover:bg-brand-100 text-xs font-semibold">Reset Filter</button>
                  </div>
                </td>
              </tr>
            ` : pageItems.map(item => renderTableRow(tableKey, entityName, item, st.selected.has(item.id))).join('')}
          </tbody>
        </table>
      </div>

      <!-- Pagination Footer -->
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-1 text-xs text-slate-500">
        <span>Showing ${total === 0 ? 0 : startIdx + 1}–${Math.min(startIdx + st.pageSize, total)} of ${total} records</span>
        <div class="flex items-center gap-1.5">
          <button type="button" ${st.page <= 1 ? 'disabled' : ''} onclick="goTablePage('${tableKey}', ${st.page - 1})" class="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40 font-medium text-slate-700">Previous</button>
          ${Array.from({ length: totalPages }, (_, idx) => idx + 1).map(p => `
            <button type="button" onclick="goTablePage('${tableKey}', ${p})" class="w-8 h-8 rounded-lg text-xs font-semibold ${p === st.page ? 'bg-brand-600 text-white shadow-xs' : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'}">${p}</button>
          `).join('')}
          <button type="button" ${st.page >= totalPages ? 'disabled' : ''} onclick="goTablePage('${tableKey}', ${st.page + 1})" class="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40 font-medium text-slate-700">Next</button>
        </div>
      </div>
    </div>
  `;
  refreshIcons();
}

function renderTableRow(tableKey, entityName, item, isChecked) {
  const statusBadge = (status) => {
    const s = (status || '').toLowerCase();
    let cls = 'bg-slate-100 text-slate-700';
    if (['completed', 'active', 'accelerating', 'on track'].includes(s)) cls = 'bg-emerald-50 text-emerald-700 border-emerald-200/70';
    else if (['pending', 'needs review', 'paused'].includes(s)) cls = 'bg-amber-50 text-amber-700 border-amber-200/70';
    return `<button type="button" onclick="event.stopPropagation(); quickToggleStatus('${entityName}', '${escapeHTML(item.id)}')" data-tooltip="Click to toggle status" class="px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${cls} hover:opacity-80 transition-opacity">${escapeHTML(status)}</button>`;
  };

  const actionBtns = `
    <td class="py-3 pl-3 pr-4 text-right whitespace-nowrap" onclick="event.stopPropagation()">
      <div class="inline-flex items-center gap-1">
        <button type="button" onclick="openDetailDrawer('${entityName}', '${escapeHTML(item.id)}')" data-tooltip="View Detail" class="p-1.5 rounded-lg text-slate-400 hover:text-brand-600 hover:bg-brand-50 transition-colors" aria-label="View detail"><i data-lucide="eye" class="w-3.5 h-3.5"></i></button>
        <button type="button" onclick="openEntityModal('${entityName}', '${escapeHTML(item.id)}')" data-tooltip="Edit" class="p-1.5 rounded-lg text-slate-400 hover:text-amber-600 hover:bg-amber-50 transition-colors" aria-label="Edit"><i data-lucide="pencil" class="w-3.5 h-3.5"></i></button>
        <button type="button" onclick="confirmDeleteEntity('${entityName}', '${escapeHTML(item.id)}')" data-tooltip="Delete" class="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors" aria-label="Delete"><i data-lucide="trash-2" class="w-3.5 h-3.5"></i></button>
      </div>
    </td>
  `;

  const checkboxCell = `
    <td class="py-3 pl-4 pr-2" onclick="event.stopPropagation()">
      <input type="checkbox" ${isChecked ? 'checked' : ''} onchange="toggleRowSelect('${tableKey}', '${escapeHTML(item.id)}', this.checked)" class="rounded border-slate-300 text-brand-600 focus:ring-brand-500 cursor-pointer" aria-label="Select row" />
    </td>
  `;

  if (entityName === 'transactions') {
    const isRev = item.type === 'Revenue';
    return `
      <tr onclick="openDetailDrawer('transactions', '${escapeHTML(item.id)}')" class="hover:bg-brand-50/40 cursor-pointer transition-colors">
        ${checkboxCell}
        <td class="py-3 px-3">
          <div class="flex items-center gap-2.5">
            ${getProviderIconHTML(item.icon, item.avatarUrl, 'w-8 h-8')}
            <div>
              <p class="font-medium text-slate-900">${escapeHTML(item.name)}</p>
              <p class="text-[11px] text-slate-400 truncate max-w-[180px]">${escapeHTML(item.notes || '')}</p>
            </div>
          </div>
        </td>
        <td class="py-3 px-3"><span class="px-2 py-0.5 rounded-md text-[11px] font-medium ${isRev ? 'bg-brand-50 text-brand-700' : 'bg-rose-50 text-rose-600'}">${escapeHTML(item.type)}</span></td>
        <td class="py-3 px-3 text-slate-500 whitespace-nowrap">${formatShortDate(item.date)}, 2026</td>
        <td class="py-3 px-3 font-semibold whitespace-nowrap ${isRev ? 'text-emerald-600' : 'text-rose-500'}">${formatCurrency(isRev ? item.amount : -item.amount, true)}</td>
        <td class="py-3 px-3">${statusBadge(item.status)}</td>
        ${actionBtns}
      </tr>
    `;
  }

  if (entityName === 'analytics') {
    const pos = Number(item.growth) >= 0;
    return `
      <tr onclick="openDetailDrawer('analytics', '${escapeHTML(item.id)}')" class="hover:bg-brand-50/40 cursor-pointer transition-colors">
        ${checkboxCell}
        <td class="py-3 px-3">
          <p class="font-medium text-slate-900">${escapeHTML(item.name)}</p>
          <p class="text-[11px] text-slate-400">Owner: ${escapeHTML(item.owner)}</p>
        </td>
        <td class="py-3 px-3"><span class="px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[11px] font-medium">${escapeHTML(item.category)}</span></td>
        <td class="py-3 px-3 font-semibold text-slate-900">${formatCurrency(item.mrr)}</td>
        <td class="py-3 px-3 font-semibold ${pos ? 'text-emerald-600' : 'text-rose-500'}">${pos ? '+' : ''}${Number(item.growth).toFixed(1)}%</td>
        <td class="py-3 px-3">${statusBadge(item.status)}</td>
        ${actionBtns}
      </tr>
    `;
  }

  const isIn = item.flowType === 'Inflow';
  return `
    <tr onclick="openDetailDrawer('cashflow', '${escapeHTML(item.id)}')" class="hover:bg-brand-50/40 cursor-pointer transition-colors">
      ${checkboxCell}
      <td class="py-3 px-3">
        <p class="font-medium text-slate-900">${escapeHTML(item.account)}</p>
        <p class="text-[11px] text-slate-400">${escapeHTML(item.institution)}</p>
      </td>
      <td class="py-3 px-3"><span class="px-2 py-0.5 rounded-md text-[11px] font-medium ${isIn ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}">${escapeHTML(item.category)} &middot; ${escapeHTML(item.flowType)}</span></td>
      <td class="py-3 px-3 text-slate-500">${escapeHTML(item.schedule)}</td>
      <td class="py-3 px-3 font-semibold ${isIn ? 'text-emerald-600' : 'text-rose-500'}">${formatCurrency(isIn ? item.amount : -item.amount, true)}</td>
      <td class="py-3 px-3">${statusBadge(item.status)}</td>
      ${actionBtns}
    </tr>
  `;
}

function updateTableSearch(key, val) {
  tableState[key].search = val;
  tableState[key].page = 1;
  renderEntityTable(key);
}

function updateTableFilter(key, val) {
  tableState[key].filter = val;
  tableState[key].page = 1;
  renderEntityTable(key);
}

function updateTablePageSize(key, val) {
  tableState[key].pageSize = Number(val) || 5;
  tableState[key].page = 1;
  renderEntityTable(key);
}

function toggleTableSort(key, colKey) {
  const st = tableState[key];
  if (st.sortKey === colKey) st.sortDir = st.sortDir === 'asc' ? 'desc' : 'asc';
  else { st.sortKey = colKey; st.sortDir = 'desc'; }
  renderEntityTable(key);
}

function goTablePage(key, page) {
  tableState[key].page = page;
  renderEntityTable(key);
}

function resetTableFilters(key) {
  tableState[key].search = '';
  tableState[key].filter = 'all';
  tableState[key].page = 1;
  if (key === 'dashboard') clearChartCrossFilter();
  renderEntityTable(key);
}

function toggleRowSelect(key, id, checked) {
  if (checked) tableState[key].selected.add(id);
  else tableState[key].selected.delete(id);
  renderEntityTable(key);
}

function toggleSelectAll(key, checked) {
  const cfg = getEntityConfig(key);
  const items = appState[cfg.dataKey] || [];
  tableState[key].selected.clear();
  if (checked) items.forEach(i => tableState[key].selected.add(i.id));
  renderEntityTable(key);
}

function clearTableSelection(key) {
  tableState[key].selected.clear();
  renderEntityTable(key);
}

function quickToggleStatus(entity, id) {
  const key = entity === 'transactions' ? 'transactions' : (entity === 'analytics' ? 'analyticsStreams' : 'cashflows');
  const item = appState[key].find(x => x.id === id);
  if (!item) return;
  if (entity === 'transactions') item.status = item.status === 'Completed' ? 'Pending' : 'Completed';
  else if (entity === 'analytics') item.status = item.status === 'Accelerating' ? 'On Track' : (item.status === 'On Track' ? 'Needs Review' : 'Accelerating');
  else item.status = item.status === 'Active' ? 'Paused' : 'Active';
  saveState();
  renderActiveView();
  showToast(`Status updated to ${item.status}`, 'success');
}

function bulkToggleStatus(tableKey) {
  const cfg = getEntityConfig(tableKey);
  const ids = Array.from(tableState[tableKey].selected);
  const entity = cfg.dataKey === 'transactions' ? 'transactions' : (cfg.dataKey === 'analyticsStreams' ? 'analytics' : 'cashflow');
  ids.forEach(id => {
    const item = appState[cfg.dataKey].find(x => x.id === id);
    if (!item) return;
    if (entity === 'transactions') item.status = item.status === 'Completed' ? 'Pending' : 'Completed';
    else if (entity === 'analytics') item.status = item.status === 'On Track' ? 'Accelerating' : 'On Track';
    else item.status = item.status === 'Active' ? 'Paused' : 'Active';
  });
  tableState[tableKey].selected.clear();
  saveState();
  renderActiveView();
  showToast(`Updated status for ${ids.length} item(s)`, 'success');
}

function confirmBulkDelete(tableKey) {
  const cfg = getEntityConfig(tableKey);
  const count = tableState[tableKey].selected.size;
  openConfirmModal(
    `Delete ${count} Selected Record(s)?`,
    'This will permanently remove the selected items and recalculate all dashboard KPIs and charts.',
    () => {
      const ids = tableState[tableKey].selected;
      appState[cfg.dataKey] = appState[cfg.dataKey].filter(i => !ids.has(i.id));
      tableState[tableKey].selected.clear();
      saveState();
      renderActiveView();
      showToast(`Deleted ${count} record(s)`, 'success');
    }
  );
}

/* ===================================================================== */
/* FULL CRUD MODAL (CREATE & UPDATE WITH VALIDATION + IMAGE PREVIEW)     */
/* ===================================================================== */
function openEntityModal(entity, editId = null) {
  currentModalContext = { entity, editId };
  const dataKey = entity === 'transactions' ? 'transactions' : (entity === 'analytics' ? 'analyticsStreams' : 'cashflows');
  const existing = editId ? appState[dataKey].find(i => i.id === editId) : null;

  const titleEl = document.getElementById('entityModalTitle');
  const fieldsEl = document.getElementById('entityFormFields');
  const modal = document.getElementById('entityModal');
  if (!titleEl || !fieldsEl || !modal) return;

  const labels = { transactions: 'Transaction', analytics: 'Revenue Stream', cashflow: 'Cashflow Item' };
  titleEl.textContent = (existing ? 'Edit ' : 'Add New ') + labels[entity];

  if (entity === 'transactions') {
    const d = existing || { name: '', type: 'Revenue', amount: '', date: '2026-08-15', status: 'Completed', icon: 'stripe', avatarUrl: '', notes: '' };
    fieldsEl.innerHTML = `
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
        <div>
          <label class="block text-xs font-semibold text-slate-700 mb-1">Provider / Entity *</label>
          <input name="name" type="text" value="${escapeHTML(d.name)}" placeholder="e.g., Stripe, Vercel" class="w-full h-10 px-3 rounded-xl border border-slate-200 text-xs focus:border-brand-500 focus:outline-none" />
          <p data-err="name" class="hidden text-[11px] text-rose-500 mt-1"></p>
        </div>
        <div>
          <label class="block text-xs font-semibold text-slate-700 mb-1">Type *</label>
          <select name="type" class="w-full h-10 px-3 rounded-xl border border-slate-200 text-xs focus:border-brand-500 focus:outline-none">
            <option value="Revenue" ${d.type === 'Revenue' ? 'selected' : ''}>Revenue (+)</option>
            <option value="Expense" ${d.type === 'Expense' ? 'selected' : ''}>Expense (-)</option>
          </select>
        </div>
        <div>
          <label class="block text-xs font-semibold text-slate-700 mb-1">Amount (USD) *</label>
          <input name="amount" type="number" step="0.01" min="0.01" value="${escapeHTML(d.amount)}" placeholder="15580.00" class="w-full h-10 px-3 rounded-xl border border-slate-200 text-xs focus:border-brand-500 focus:outline-none" />
          <p data-err="amount" class="hidden text-[11px] text-rose-500 mt-1"></p>
        </div>
        <div>
          <label class="block text-xs font-semibold text-slate-700 mb-1">Date *</label>
          <input name="date" type="date" value="${escapeHTML(d.date)}" class="w-full h-10 px-3 rounded-xl border border-slate-200 text-xs focus:border-brand-500 focus:outline-none" />
        </div>
        <div>
          <label class="block text-xs font-semibold text-slate-700 mb-1">Brand Badge</label>
          <select name="icon" class="w-full h-10 px-3 rounded-xl border border-slate-200 text-xs focus:border-brand-500 focus:outline-none">
            ${['stripe', 'paypal', 'amazon', 'dribbble', 'openai', 'google'].map(ic => `<option value="${ic}" ${d.icon === ic ? 'selected' : ''}>${ic.charAt(0).toUpperCase() + ic.slice(1)}</option>`).join('')}
          </select>
        </div>
        <div>
          <label class="block text-xs font-semibold text-slate-700 mb-1">Status</label>
          <select name="status" class="w-full h-10 px-3 rounded-xl border border-slate-200 text-xs focus:border-brand-500 focus:outline-none">
            <option value="Completed" ${d.status === 'Completed' ? 'selected' : ''}>Completed</option>
            <option value="Pending" ${d.status === 'Pending' ? 'selected' : ''}>Pending</option>
          </select>
        </div>
      </div>
      <div>
        <label class="block text-xs font-semibold text-slate-700 mb-1">Custom Logo / Avatar URL (Optional)</label>
        <div class="flex items-center gap-2.5">
          <input name="avatarUrl" type="url" value="${escapeHTML(d.avatarUrl || '')}" oninput="previewFormAvatar(this.value)" placeholder="https://..." class="flex-1 h-10 px-3 rounded-xl border border-slate-200 text-xs focus:border-brand-500 focus:outline-none" />
          <div id="avatarPreviewBox" class="w-10 h-10 rounded-full bg-slate-100 border border-slate-200 overflow-hidden flex items-center justify-center shrink-0">
            ${d.avatarUrl ? `<img src="${escapeHTML(d.avatarUrl)}" class="w-full h-full object-cover" onerror="this.remove()" />` : `<i data-lucide="image" class="w-4 h-4 text-slate-400"></i>`}
          </div>
        </div>
      </div>
      <div>
        <label class="block text-xs font-semibold text-slate-700 mb-1">Memo / Notes</label>
        <textarea name="notes" rows="2" placeholder="Optional reference notes..." class="w-full p-3 rounded-xl border border-slate-200 text-xs focus:border-brand-500 focus:outline-none">${escapeHTML(d.notes || '')}</textarea>
      </div>
    `;
  } else if (entity === 'analytics') {
    const d = existing || { name: '', category: 'Subscriptions', mrr: '', target: '', growth: '12.5', status: 'On Track', owner: 'Nadia Kusuma', notes: '' };
    fieldsEl.innerHTML = `
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
        <div class="sm:col-span-2">
          <label class="block text-xs font-semibold text-slate-700 mb-1">Stream Name *</label>
          <input name="name" type="text" value="${escapeHTML(d.name)}" placeholder="e.g., Enterprise API Tier" class="w-full h-10 px-3 rounded-xl border border-slate-200 text-xs focus:border-brand-500 focus:outline-none" />
          <p data-err="name" class="hidden text-[11px] text-rose-500 mt-1"></p>
        </div>
        <div>
          <label class="block text-xs font-semibold text-slate-700 mb-1">Category *</label>
          <input name="category" type="text" value="${escapeHTML(d.category)}" class="w-full h-10 px-3 rounded-xl border border-slate-200 text-xs focus:border-brand-500 focus:outline-none" />
        </div>
        <div>
          <label class="block text-xs font-semibold text-slate-700 mb-1">Owner</label>
          <input name="owner" type="text" value="${escapeHTML(d.owner)}" class="w-full h-10 px-3 rounded-xl border border-slate-200 text-xs focus:border-brand-500 focus:outline-none" />
        </div>
        <div>
          <label class="block text-xs font-semibold text-slate-700 mb-1">Monthly MRR (USD) *</label>
          <input name="mrr" type="number" min="0" value="${escapeHTML(d.mrr)}" class="w-full h-10 px-3 rounded-xl border border-slate-200 text-xs focus:border-brand-500 focus:outline-none" />
          <p data-err="mrr" class="hidden text-[11px] text-rose-500 mt-1"></p>
        </div>
        <div>
          <label class="block text-xs font-semibold text-slate-700 mb-1">Target MRR (USD) *</label>
          <input name="target" type="number" min="1" value="${escapeHTML(d.target)}" class="w-full h-10 px-3 rounded-xl border border-slate-200 text-xs focus:border-brand-500 focus:outline-none" />
        </div>
        <div>
          <label class="block text-xs font-semibold text-slate-700 mb-1">Growth (%)</label>
          <input name="growth" type="number" step="0.1" value="${escapeHTML(d.growth)}" class="w-full h-10 px-3 rounded-xl border border-slate-200 text-xs focus:border-brand-500 focus:outline-none" />
        </div>
        <div>
          <label class="block text-xs font-semibold text-slate-700 mb-1">Status</label>
          <select name="status" class="w-full h-10 px-3 rounded-xl border border-slate-200 text-xs focus:border-brand-500 focus:outline-none">
            <option value="Accelerating" ${d.status === 'Accelerating' ? 'selected' : ''}>Accelerating</option>
            <option value="On Track" ${d.status === 'On Track' ? 'selected' : ''}>On Track</option>
            <option value="Needs Review" ${d.status === 'Needs Review' ? 'selected' : ''}>Needs Review</option>
          </select>
        </div>
      </div>
      <div>
        <label class="block text-xs font-semibold text-slate-700 mb-1">Notes</label>
        <textarea name="notes" rows="2" class="w-full p-3 rounded-xl border border-slate-200 text-xs focus:border-brand-500 focus:outline-none">${escapeHTML(d.notes || '')}</textarea>
      </div>
    `;
  } else {
    const d = existing || { account: '', institution: '', flowType: 'Inflow', category: 'Operating', amount: '', schedule: 'Monthly · 1st', status: 'Active', notes: '' };
    fieldsEl.innerHTML = `
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
        <div class="sm:col-span-2">
          <label class="block text-xs font-semibold text-slate-700 mb-1">Account / Cashflow Name *</label>
          <input name="account" type="text" value="${escapeHTML(d.account)}" placeholder="e.g., Treasury Yield Account" class="w-full h-10 px-3 rounded-xl border border-slate-200 text-xs focus:border-brand-500 focus:outline-none" />
          <p data-err="account" class="hidden text-[11px] text-rose-500 mt-1"></p>
        </div>
        <div>
          <label class="block text-xs font-semibold text-slate-700 mb-1">Institution *</label>
          <input name="institution" type="text" value="${escapeHTML(d.institution)}" placeholder="e.g., Mercury, Stripe" class="w-full h-10 px-3 rounded-xl border border-slate-200 text-xs focus:border-brand-500 focus:outline-none" />
        </div>
        <div>
          <label class="block text-xs font-semibold text-slate-700 mb-1">Flow Direction</label>
          <select name="flowType" class="w-full h-10 px-3 rounded-xl border border-slate-200 text-xs focus:border-brand-500 focus:outline-none">
            <option value="Inflow" ${d.flowType === 'Inflow' ? 'selected' : ''}>Inflow (+)</option>
            <option value="Outflow" ${d.flowType === 'Outflow' ? 'selected' : ''}>Outflow (-)</option>
          </select>
        </div>
        <div>
          <label class="block text-xs font-semibold text-slate-700 mb-1">Classification</label>
          <select name="category" class="w-full h-10 px-3 rounded-xl border border-slate-200 text-xs focus:border-brand-500 focus:outline-none">
            <option value="Operating" ${d.category === 'Operating' ? 'selected' : ''}>Operating</option>
            <option value="Investing" ${d.category === 'Investing' ? 'selected' : ''}>Investing</option>
            <option value="Financing" ${d.category === 'Financing' ? 'selected' : ''}>Financing</option>
          </select>
        </div>
        <div>
          <label class="block text-xs font-semibold text-slate-700 mb-1">Amount (USD) *</label>
          <input name="amount" type="number" min="1" value="${escapeHTML(d.amount)}" class="w-full h-10 px-3 rounded-xl border border-slate-200 text-xs focus:border-brand-500 focus:outline-none" />
          <p data-err="amount" class="hidden text-[11px] text-rose-500 mt-1"></p>
        </div>
        <div>
          <label class="block text-xs font-semibold text-slate-700 mb-1">Schedule</label>
          <input name="schedule" type="text" value="${escapeHTML(d.schedule)}" class="w-full h-10 px-3 rounded-xl border border-slate-200 text-xs focus:border-brand-500 focus:outline-none" />
        </div>
        <div>
          <label class="block text-xs font-semibold text-slate-700 mb-1">Status</label>
          <select name="status" class="w-full h-10 px-3 rounded-xl border border-slate-200 text-xs focus:border-brand-500 focus:outline-none">
            <option value="Active" ${d.status === 'Active' ? 'selected' : ''}>Active</option>
            <option value="Paused" ${d.status === 'Paused' ? 'selected' : ''}>Paused</option>
          </select>
        </div>
      </div>
      <div>
        <label class="block text-xs font-semibold text-slate-700 mb-1">Notes</label>
        <textarea name="notes" rows="2" class="w-full p-3 rounded-xl border border-slate-200 text-xs focus:border-brand-500 focus:outline-none">${escapeHTML(d.notes || '')}</textarea>
      </div>
    `;
  }

  modal.classList.remove('hidden');
  refreshIcons();
}

function previewFormAvatar(url) {
  const box = document.getElementById('avatarPreviewBox');
  if (!box) return;
  if (url && url.trim().startsWith('http')) {
    box.innerHTML = `<img src="${escapeHTML(url.trim())}" class="w-full h-full object-cover" onerror="this.parentElement.innerHTML='<span class=\\'text-[10px] text-rose-500\\'>Err</span>'" />`;
  } else {
    box.innerHTML = `<i data-lucide="image" class="w-4 h-4 text-slate-400"></i>`;
    refreshIcons();
  }
}

function saveEntityForm(e) {
  e.preventDefault();
  const form = e.target;
  const fd = new FormData(form);
  const { entity, editId } = currentModalContext;

  // Clear previous inline errors
  form.querySelectorAll('[data-err]').forEach(el => { el.classList.add('hidden'); el.textContent = ''; });
  const showErr = (field, msg) => {
    const el = form.querySelector(`[data-err="${field}"]`);
    if (el) { el.textContent = msg; el.classList.remove('hidden'); }
  };

  if (entity === 'transactions') {
    const name = (fd.get('name') || '').trim();
    const amount = parseFloat(fd.get('amount'));
    let hasErr = false;
    if (!name) { showErr('name', 'Provider name is required.'); hasErr = true; }
    if (isNaN(amount) || amount <= 0) { showErr('amount', 'Enter a valid amount greater than 0.'); hasErr = true; }
    if (hasErr) return;

    const dateStr = (fd.get('date') || '2026-08-15').trim();
    const dObj = new Date(dateStr + 'T00:00:00');
    const monthShort = isNaN(dObj.getTime()) ? 'Aug' : dObj.toLocaleDateString('en-US', { month: 'short' });

    const record = {
      id: editId || 'tx-' + Date.now(),
      name,
      type: fd.get('type') || 'Revenue',
      category: fd.get('type') || 'Revenue',
      amount,
      date: dateStr,
      month: monthShort,
      icon: fd.get('icon') || 'stripe',
      status: fd.get('status') || 'Completed',
      avatarUrl: (fd.get('avatarUrl') || '').trim(),
      notes: (fd.get('notes') || '').trim()
    };

    if (editId) {
      const idx = appState.transactions.findIndex(t => t.id === editId);
      if (idx > -1) appState.transactions[idx] = record;
    } else {
      appState.transactions.unshift(record);
    }
  } else if (entity === 'analytics') {
    const name = (fd.get('name') || '').trim();
    const mrr = parseFloat(fd.get('mrr'));
    let hasErr = false;
    if (!name) { showErr('name', 'Stream name is required.'); hasErr = true; }
    if (isNaN(mrr) || mrr < 0) { showErr('mrr', 'Enter a valid MRR amount.'); hasErr = true; }
    if (hasErr) return;

    const record = {
      id: editId || 'st-' + Date.now(),
      name,
      category: (fd.get('category') || 'Subscriptions').trim(),
      owner: (fd.get('owner') || 'Nadia Kusuma').trim(),
      mrr,
      target: parseFloat(fd.get('target')) || mrr,
      growth: parseFloat(fd.get('growth')) || 0,
      status: fd.get('status') || 'On Track',
      notes: (fd.get('notes') || '').trim()
    };

    if (editId) {
      const idx = appState.analyticsStreams.findIndex(s => s.id === editId);
      if (idx > -1) appState.analyticsStreams[idx] = record;
    } else {
      appState.analyticsStreams.unshift(record);
    }
  } else {
    const account = (fd.get('account') || '').trim();
    const amount = parseFloat(fd.get('amount'));
    let hasErr = false;
    if (!account) { showErr('account', 'Account name is required.'); hasErr = true; }
    if (isNaN(amount) || amount <= 0) { showErr('amount', 'Enter a valid positive amount.'); hasErr = true; }
    if (hasErr) return;

    const record = {
      id: editId || 'cf-' + Date.now(),
      account,
      institution: (fd.get('institution') || 'Heroes Vault').trim(),
      flowType: fd.get('flowType') || 'Inflow',
      category: fd.get('category') || 'Operating',
      amount,
      schedule: (fd.get('schedule') || 'Monthly').trim(),
      status: fd.get('status') || 'Active',
      notes: (fd.get('notes') || '').trim()
    };

    if (editId) {
      const idx = appState.cashflows.findIndex(c => c.id === editId);
      if (idx > -1) appState.cashflows[idx] = record;
    } else {
      appState.cashflows.unshift(record);
    }
  }

  saveState();
  closeEntityModal();
  renderActiveView();
  showToast(editId ? 'Record updated & charts synced' : 'New record added & charts synced', 'success');
}

function closeEntityModal() {
  const m = document.getElementById('entityModal');
  if (m) m.classList.add('hidden');
}

function confirmDeleteEntity(entity, id) {
  const dataKey = entity === 'transactions' ? 'transactions' : (entity === 'analytics' ? 'analyticsStreams' : 'cashflows');
  openConfirmModal(
    'Delete Record?',
    'This action removes the record and immediately updates all KPIs and charts.',
    () => {
      appState[dataKey] = appState[dataKey].filter(x => x.id !== id);
      saveState();
      closeDetailDrawer();
      renderActiveView();
      showToast('Record deleted successfully', 'success');
    }
  );
}

/* ===================================================================== */
/* DETAIL SLIDE-OVER DRAWER                                              */
/* ===================================================================== */
function openDetailDrawer(entity, id) {
  const dataKey = entity === 'transactions' ? 'transactions' : (entity === 'analytics' ? 'analyticsStreams' : 'cashflows');
  const item = appState[dataKey].find(x => x.id === id);
  if (!item) return;

  const drawer = document.getElementById('detailDrawer');
  const tag = document.getElementById('drawerCategoryTag');
  const title = document.getElementById('drawerTitle');
  const body = document.getElementById('drawerBody');
  const footer = document.getElementById('drawerFooter');
  if (!drawer || !body || !footer) return;

  tag.textContent = entity === 'transactions' ? 'Transaction Audit' : (entity === 'analytics' ? 'Revenue Stream' : 'Cashflow Account');
  title.textContent = item.name || item.account || 'Details';

  if (entity === 'transactions') {
    const isRev = item.type === 'Revenue';
    body.innerHTML = `
      <div class="p-4 rounded-2xl bg-slate-50 border border-slate-100 flex items-center justify-between">
        <div class="flex items-center gap-3">
          ${getProviderIconHTML(item.icon, item.avatarUrl, 'w-11 h-11')}
          <div>
            <p class="text-sm font-semibold text-slate-900">${escapeHTML(item.name)}</p>
            <p class="text-xs text-slate-500">${escapeHTML(item.type)} &middot; ${formatShortDate(item.date)}, 2026</p>
          </div>
        </div>
        <span class="text-lg font-bold ${isRev ? 'text-emerald-600' : 'text-rose-500'}">${formatCurrency(isRev ? item.amount : -item.amount, true)}</span>
      </div>
      <div class="grid grid-cols-2 gap-3 text-xs">
        <div class="p-3 rounded-xl border border-slate-100"><span class="text-slate-400 block">Reference ID</span><span class="font-semibold text-slate-800 mt-0.5 block">${escapeHTML(item.id.toUpperCase())}</span></div>
        <div class="p-3 rounded-xl border border-slate-100"><span class="text-slate-400 block">Status</span><span class="font-semibold text-slate-800 mt-0.5 block">${escapeHTML(item.status)}</span></div>
      </div>
      <div class="p-3.5 rounded-xl border border-slate-100 text-xs">
        <span class="text-slate-400 block mb-1">Memo &amp; Notes</span>
        <p class="text-slate-700 leading-relaxed">${escapeHTML(item.notes || 'No additional notes recorded.')}</p>
      </div>
    `;
  } else if (entity === 'analytics') {
    const pct = item.target > 0 ? Math.min(100, Math.round((item.mrr / item.target) * 100)) : 0;
    body.innerHTML = `
      <div class="p-4 rounded-2xl bg-brand-50/70 border border-brand-100">
        <span class="text-xs text-brand-700 font-medium">Monthly Recurring Revenue</span>
        <div class="text-2xl font-bold text-slate-900 mt-1">${formatCurrency(item.mrr)}</div>
        <div class="mt-3">
          <div class="flex justify-between text-[11px] font-medium text-slate-600 mb-1"><span>Target Attainment</span><span>${pct}% of ${formatCompactCurrency(item.target)}</span></div>
          <div class="w-full h-2 rounded-full bg-white overflow-hidden"><div class="h-full bg-brand-600 rounded-full" style="width:${pct}%"></div></div>
        </div>
      </div>
      <div class="grid grid-cols-2 gap-3 text-xs">
        <div class="p-3 rounded-xl border border-slate-100"><span class="text-slate-400 block">Category</span><span class="font-semibold text-slate-800 mt-0.5 block">${escapeHTML(item.category)}</span></div>
        <div class="p-3 rounded-xl border border-slate-100"><span class="text-slate-400 block">Owner</span><span class="font-semibold text-slate-800 mt-0.5 block">${escapeHTML(item.owner)}</span></div>
        <div class="p-3 rounded-xl border border-slate-100"><span class="text-slate-400 block">Growth Rate</span><span class="font-semibold text-emerald-600 mt-0.5 block">${item.growth >= 0 ? '+' : ''}${item.growth}%</span></div>
        <div class="p-3 rounded-xl border border-slate-100"><span class="text-slate-400 block">Status</span><span class="font-semibold text-slate-800 mt-0.5 block">${escapeHTML(item.status)}</span></div>
      </div>
      <div class="p-3.5 rounded-xl border border-slate-100 text-xs">
        <span class="text-slate-400 block mb-1">Channel Notes</span>
        <p class="text-slate-700 leading-relaxed">${escapeHTML(item.notes || 'No notes.')}</p>
      </div>
    `;
  } else {
    const isIn = item.flowType === 'Inflow';
    body.innerHTML = `
      <div class="p-4 rounded-2xl bg-slate-50 border border-slate-100 flex items-center justify-between">
        <div>
          <span class="text-xs text-slate-500">${escapeHTML(item.institution)}</span>
          <p class="text-lg font-bold ${isIn ? 'text-emerald-600' : 'text-rose-500'} mt-0.5">${formatCurrency(isIn ? item.amount : -item.amount, true)}</p>
        </div>
        <span class="px-2.5 py-1 rounded-full text-xs font-semibold bg-white border border-slate-200 text-slate-700">${escapeHTML(item.status)}</span>
      </div>
      <div class="grid grid-cols-2 gap-3 text-xs">
        <div class="p-3 rounded-xl border border-slate-100"><span class="text-slate-400 block">Classification</span><span class="font-semibold text-slate-800 mt-0.5 block">${escapeHTML(item.category)}</span></div>
        <div class="p-3 rounded-xl border border-slate-100"><span class="text-slate-400 block">Cadence</span><span class="font-semibold text-slate-800 mt-0.5 block">${escapeHTML(item.schedule)}</span></div>
      </div>
      <div class="p-3.5 rounded-xl border border-slate-100 text-xs">
        <span class="text-slate-400 block mb-1">Treasury Notes</span>
        <p class="text-slate-700 leading-relaxed">${escapeHTML(item.notes || 'No notes.')}</p>
      </div>
    `;
  }

  footer.innerHTML = `
    <button type="button" onclick="confirmDeleteEntity('${entity}', '${escapeHTML(id)}')" class="px-3.5 py-2 rounded-xl border border-rose-200 text-rose-600 hover:bg-rose-50 text-xs font-semibold">Delete</button>
    <button type="button" onclick="closeDetailDrawer(); openEntityModal('${entity}', '${escapeHTML(id)}')" class="px-4 py-2 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xs font-semibold">Edit Record</button>
  `;

  drawer.classList.remove('hidden');
  refreshIcons();
}

function closeDetailDrawer() {
  const d = document.getElementById('detailDrawer');
  if (d) d.classList.add('hidden');
}

/* ===================================================================== */
/* NOTIFICATIONS, GLOBAL SEARCH, EXPORT, RESET & TOASTS                  */
/* ===================================================================== */
function renderNotifications() {
  const list = document.getElementById('notifList');
  const dot = document.getElementById('notifDot');
  const badge = document.getElementById('notifCountBadge');
  if (!list) return;

  const unread = appState.notifications.filter(n => !n.read).length;
  if (dot) dot.classList.toggle('hidden', unread === 0);
  if (badge) badge.textContent = unread > 0 ? `${unread} new` : 'All read';

  list.innerHTML = appState.notifications.map(n => `
    <div onclick="markNotificationRead('${escapeHTML(n.id)}')" class="px-4 py-3 hover:bg-slate-50 cursor-pointer flex items-start gap-3 transition-colors ${n.read ? 'opacity-65' : 'bg-brand-50/30'}">
      <span class="w-2 h-2 rounded-full mt-1.5 shrink-0 ${n.read ? 'bg-slate-300' : 'bg-brand-600'}"></span>
      <div class="min-w-0 flex-1">
        <div class="flex items-center justify-between gap-2">
          <p class="text-xs font-semibold text-slate-900 truncate">${escapeHTML(n.title)}</p>
          <span class="text-[10px] text-slate-400 shrink-0">${escapeHTML(n.time)}</span>
        </div>
        <p class="text-[11.5px] text-slate-500 mt-0.5">${escapeHTML(n.desc)}</p>
      </div>
    </div>
  `).join('');
}

function markNotificationRead(id) {
  const n = appState.notifications.find(x => x.id === id);
  if (n) { n.read = true; saveState(); renderNotifications(); }
}

function markAllNotificationsRead() {
  appState.notifications.forEach(n => n.read = true);
  saveState();
  renderNotifications();
  showToast('All notifications marked as read', 'info');
}

function openGlobalSearch() {
  const modal = document.getElementById('globalSearchModal');
  const input = document.getElementById('globalSearchInput');
  if (!modal || !input) return;
  modal.classList.remove('hidden');
  input.value = '';
  renderGlobalSearchResults('');
  setTimeout(() => input.focus(), 40);
}

function closeGlobalSearch() {
  const modal = document.getElementById('globalSearchModal');
  if (modal) modal.classList.add('hidden');
}

function renderGlobalSearchResults(q) {
  const box = document.getElementById('globalSearchResults');
  if (!box) return;
  const term = q.trim().toLowerCase();
  const results = [];

  appState.transactions.forEach(t => {
    if (!term || (t.name + ' ' + t.type + ' ' + t.notes).toLowerCase().includes(term)) {
      results.push({ label: t.name, sub: `${t.type} · ${formatCurrency(t.amount)}`, entity: 'transactions', id: t.id, tab: 'transactions' });
    }
  });
  appState.analyticsStreams.forEach(s => {
    if (!term || (s.name + ' ' + s.category).toLowerCase().includes(term)) {
      results.push({ label: s.name, sub: `Analytics Stream · ${formatCurrency(s.mrr)} MRR`, entity: 'analytics', id: s.id, tab: 'analytics' });
    }
  });
  appState.cashflows.forEach(c => {
    if (!term || (c.account + ' ' + c.institution).toLowerCase().includes(term)) {
      results.push({ label: c.account, sub: `Cashflow · ${c.flowType} ${formatCurrency(c.amount)}`, entity: 'cashflow', id: c.id, tab: 'cashflow' });
    }
  });

  if (results.length === 0) {
    box.innerHTML = `<div class="py-8 text-center text-xs text-slate-400">No matches found for "${escapeHTML(q)}"</div>`;
    return;
  }

  box.innerHTML = results.slice(0, 8).map(r => `
    <button type="button" onclick="closeGlobalSearch(); navigateTo('${r.tab}'); openDetailDrawer('${r.entity}', '${escapeHTML(r.id)}');" class="w-full px-3.5 py-2.5 rounded-xl hover:bg-brand-50 text-left flex items-center justify-between transition-colors">
      <div>
        <p class="text-xs font-semibold text-slate-900">${escapeHTML(r.label)}</p>
        <p class="text-[11px] text-slate-500">${escapeHTML(r.sub)}</p>
      </div>
      <span class="text-[10px] font-semibold uppercase text-brand-600">${r.tab}</span>
    </button>
  `).join('');
}

function exportCurrentReport() {
  const rows = [['ID', 'Entity', 'Type', 'Amount', 'Date', 'Status', 'Notes']];
  appState.transactions.forEach(t => {
    rows.push([t.id, t.name, t.type, t.amount, t.date, t.status, (t.notes || '').replace(/,/g, ';')]);
  });
  const csv = rows.map(r => r.join(',')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `heroes-financial-report-${appState.activeTab}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  showToast('CSV financial report exported!', 'success');
}

function confirmResetDefaultData() {
  closeAllDropdowns();
  openConfirmModal(
    'Reset Data to Default?',
    'This restores all sample transactions, revenue streams, cashflows, and tool toggles to their initial state.',
    () => {
      appState = structuredCloneSafe(DEFAULT_STATE);
      Object.values(tableState).forEach(st => { st.search = ''; st.filter = 'all'; st.page = 1; st.selected.clear(); });
      saveState();
      navigateTo('dashboard');
      showToast('Default dataset restored', 'info');
    }
  );
}

function openConfirmModal(title, message, onConfirm) {
  const m = document.getElementById('confirmModal');
  const t = document.getElementById('confirmTitle');
  const msg = document.getElementById('confirmMessage');
  if (!m || !t || !msg) return;
  t.textContent = title;
  msg.textContent = message;
  pendingConfirmCallback = onConfirm;
  m.classList.remove('hidden');
  refreshIcons();
}

function closeConfirmModal() {
  const m = document.getElementById('confirmModal');
  if (m) m.classList.add('hidden');
  pendingConfirmCallback = null;
}

function showToast(message, type = 'success') {
  const container = document.getElementById('toastContainer');
  if (!container) return;
  const colors = {
    success: 'bg-slate-900 text-white border-emerald-500/40',
    info: 'bg-slate-900 text-white border-brand-500/40',
    error: 'bg-rose-600 text-white border-rose-400'
  };
  const dot = type === 'success' ? 'bg-emerald-400' : (type === 'error' ? 'bg-white' : 'bg-amber-400');
  const el = document.createElement('div');
  el.className = `pointer-events-auto px-4 py-3 rounded-xl border shadow-xl text-xs font-medium flex items-center gap-2.5 animate-enter ${colors[type] || colors.info}`;
  el.innerHTML = `<span class="w-2 h-2 rounded-full ${dot} shrink-0"></span><span class="flex-1">${escapeHTML(message)}</span>`;
  container.appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transition = 'opacity 0.25s ease';
    setTimeout(() => el.remove(), 260);
  }, 2800);
}

/* ===================================================================== */
/* DROPDOWNS, MOBILE DRAWER & KEYBOARD SHORTCUTS                         */
/* ===================================================================== */
function closeAllDropdowns() {
  ['notifDropdown', 'profileDropdown', 'dateRangeDropdown', 'revPeriodDropdown'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.classList.add('hidden');
  });
}

function openMobileDrawer() {
  const d = document.getElementById('mobileDrawer');
  if (d) d.classList.remove('hidden');
}

function closeMobileDrawer() {
  const d = document.getElementById('mobileDrawer');
  if (d) d.classList.add('hidden');
}

function bindGlobalEvents() {
  // Sticky topbar glass activation on scroll
  window.addEventListener('scroll', () => {
    const header = document.getElementById('mainHeader');
    if (header) header.classList.toggle('is-scrolled', window.scrollY > 18);
  });

  // Mobile drawer
  const mobBtn = document.getElementById('mobileMenuBtn');
  if (mobBtn) mobBtn.addEventListener('click', openMobileDrawer);

  // Global search trigger
  const searchBtn = document.getElementById('globalSearchBtn');
  if (searchBtn) searchBtn.addEventListener('click', openGlobalSearch);
  const searchInput = document.getElementById('globalSearchInput');
  if (searchInput) searchInput.addEventListener('input', e => renderGlobalSearchResults(e.target.value));

  // Dropdown toggles
  const toggles = [
    ['notifBtn', 'notifDropdown'],
    ['profileBtn', 'profileDropdown'],
    ['dateRangeBtn', 'dateRangeDropdown'],
    ['revPeriodBtn', 'revPeriodDropdown']
  ];
  toggles.forEach(([btnId, menuId]) => {
    const btn = document.getElementById(btnId);
    const menu = document.getElementById(menuId);
    if (btn && menu) {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const wasHidden = menu.classList.contains('hidden');
        closeAllDropdowns();
        if (wasHidden) menu.classList.remove('hidden');
      });
    }
  });

  // Confirm modal action
  const confirmBtn = document.getElementById('confirmActionBtn');
  if (confirmBtn) {
    confirmBtn.addEventListener('click', () => {
      const cb = pendingConfirmCallback;
      closeConfirmModal();
      if (typeof cb === 'function') cb();
    });
  }

  // Click outside closes dropdowns
  document.addEventListener('click', (e) => {
    const inside = ['notifWrapper', 'profileWrapper', 'dateRangeWrapper', 'revPeriodWrapper']
      .some(id => {
        const el = document.getElementById(id);
        return el && el.contains(e.target);
      });
    if (!inside) closeAllDropdowns();
  });

  // Keyboard shortcuts: Esc closes all modals/drawers/dropdowns; Cmd/Ctrl+K opens search
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeAllDropdowns();
      closeGlobalSearch();
      closeEntityModal();
      closeDetailDrawer();
      closeConfirmModal();
      closeMobileDrawer();
    } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      openGlobalSearch();
    }
  });
}

// The existing markup and rendered table rows call these event handlers.
Object.assign(window, {
  askAiQuick,
  bulkToggleStatus,
  clearChartCrossFilter,
  clearTableSelection,
  closeAllDropdowns,
  closeConfirmModal,
  closeDetailDrawer,
  closeEntityModal,
  closeGlobalSearch,
  closeMobileDrawer,
  confirmBulkDelete,
  confirmDeleteEntity,
  confirmResetDefaultData,
  exportCurrentReport,
  getProviderIconHTML,
  goTablePage,
  handleAiSubmit,
  markAllNotificationsRead,
  markNotificationRead,
  navigateTo,
  openDetailDrawer,
  openEntityModal,
  previewFormAvatar,
  quickToggleStatus,
  resetAiPanel,
  resetTableFilters,
  saveEntityForm,
  setAnalyticsRange,
  setCashflowHorizon,
  setDateRange,
  setRevenueChartPeriod,
  toggleConnectedTool,
  toggleRevenueSeries,
  toggleRowSelect,
  toggleSelectAll,
  toggleTableSort,
  updateTableFilter,
  updateTablePageSize,
  updateTableSearch,
});

// Boot the application once its markup is parsed.
window.addEventListener('DOMContentLoaded', () => {
  bindGlobalEvents();
  const lbl = document.getElementById('dateRangeLabel');
  if (lbl && appState.dateRangeLabel) lbl.textContent = appState.dateRangeLabel;
  navigateTo(appState.activeTab || 'dashboard');
});
