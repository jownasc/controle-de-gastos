/**
 * Controle de gastos — app shell, telas e interações.
 * Sem framework e sem build: roda direto do arquivo estático.
 */

import * as M from './model.js';
import { icon, brandMark } from './icons.js';
import * as storage from './store.js';
import { isIOSSafari, isStandalone as detectStandalone } from './platform.js';

/* ------------------------------------------------------------------ */
/* Elementos e constantes                                              */
/* ------------------------------------------------------------------ */

const appEl = document.getElementById('app');
const mainEl = document.getElementById('main');
const navEl = document.getElementById('bottom-nav');
const overlayRoot = document.getElementById('overlay-root');
const toastEl = document.getElementById('toast');
const brandLink = document.getElementById('brand-link');
const brandMarkEl = document.getElementById('brand-mark');
const fileInput = document.getElementById('import-file');
const themeMeta = document.querySelector('meta[name="theme-color"]');

const THEME_BG = { light: '#F3EFE5', dark: '#111411' };
const REDUCED_MOTION = window.matchMedia('(prefers-reduced-motion: reduce)');
const DARK_MEDIA = window.matchMedia('(prefers-color-scheme: dark)');
const STANDALONE = detectStandalone({
  standaloneNavigator: window.navigator.standalone === true,
  displayModeStandalone: window.matchMedia('(display-mode: standalone)').matches,
});
const IOS_SAFARI = isIOSSafari({
  userAgent: navigator.userAgent,
  platform: navigator.platform,
  maxTouchPoints: navigator.maxTouchPoints,
}) && !STANDALONE;

const PATHS = ['inicio', 'mensais', 'diarios', 'ajustes'];
const ROUTE_TITLES = {
  inicio: 'Início',
  mensais: 'Mensais',
  diarios: 'Diários',
  ajustes: 'Ajustes',
};
const MONTHS_SHORT = M.monthNamesShort();

/* ------------------------------------------------------------------ */
/* Estado                                                              */
/* ------------------------------------------------------------------ */

/** Dados persistidos (IndexedDB). */
let state = M.createDefaultState();

/** Estado efêmero da interface. */
const ui = {
  path: 'inicio',
  viewMonth: M.getCurrentMonth(),
  monthlyFilter: 'todas',
  routeKey: '',
  storageMode: 'indexeddb',
};

let activeForm = null;
let monthPickerState = null;
let duplicateState = null;
let pendingImport = null;
let onboarding = null;

/* ------------------------------------------------------------------ */
/* Utilidades                                                          */
/* ------------------------------------------------------------------ */

function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (char) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[char]));
}

function run(task) {
  try {
    const result = task();
    if (result && typeof result.then === 'function') result.catch(handleUnexpectedError);
  } catch (error) {
    handleUnexpectedError(error);
  }
}

function handleUnexpectedError(error) {
  console.error(error);
  showToast('Algo saiu do esperado. Tente novamente.', { error: true });
}

function plural(count, singular, pluralForm) {
  return M.plural(count, singular, pluralForm);
}

function joinPt(parts) {
  if (parts.length <= 1) return parts[0] ?? '';
  return `${parts.slice(0, -1).join(', ')} e ${parts[parts.length - 1]}`;
}

function typeLabel(type) {
  return type === 'mensal' ? 'Mensal' : 'Diário';
}

function categoryOf(entry) {
  return M.categoryFor(entry.type, entry.category) ?? { id: 'outros', label: 'Outros', icon: 'dots' };
}

function paymentLabelOf(entry) {
  return M.paymentFor(entry.payment)?.label ?? 'Outros';
}

function themeIcon(theme) {
  if (theme === 'light') return 'sun';
  if (theme === 'dark') return 'moon';
  return 'device';
}

function todayMonth() {
  return M.getCurrentMonth();
}

/* ------------------------------------------------------------------ */
/* Toast                                                               */
/* ------------------------------------------------------------------ */

let toastTimer = null;

function hideToast() {
  if (!toastEl) return;
  window.clearTimeout(toastTimer);
  toastEl.classList.remove('is-visible');
}

function showToast(message, { error = false, duration = null } = {}) {
  if (!toastEl) return;
  window.clearTimeout(toastTimer);
  toastEl.textContent = message;
  toastEl.classList.toggle('toast--error', error);
  toastEl.setAttribute('role', error ? 'alert' : 'status');
  toastEl.classList.add('is-visible');
  const ms = duration ?? (error ? 4800 : 2700);
  toastTimer = window.setTimeout(() => toastEl.classList.remove('is-visible'), ms);
}

/* ------------------------------------------------------------------ */
/* Tema                                                               */
/* ------------------------------------------------------------------ */

function applyTheme(theme = state.settings.theme) {
  const resolved = theme === 'dark' || (theme === 'system' && DARK_MEDIA.matches) ? 'dark' : 'light';
  document.documentElement.dataset.theme = resolved;
  document.documentElement.style.colorScheme = resolved;
  if (themeMeta) themeMeta.setAttribute('content', THEME_BG[resolved]);
  try {
    // Espelho apenas da preferência visual, para o app já abrir no tom certo.
    localStorage.setItem('controle-theme', theme);
  } catch {
    /* preferência visual não é dado financeiro */
  }
}

DARK_MEDIA.addEventListener?.('change', () => {
  if (state.settings.theme === 'system') applyTheme('system');
});

/* ------------------------------------------------------------------ */
/* Persistência e commits                                              */
/* ------------------------------------------------------------------ */

async function persistAndSet(next, { renderNow = true } = {}) {
  try {
    await storage.saveState(next);
    ui.storageMode = storage.getStorageMode();
  } catch (error) {
    console.error(error);
    showToast('Não foi possível salvar. Verifique o espaço disponível e tente de novo.', { error: true });
    return false;
  }
  state = next;
  applyTheme();
  if (renderNow) render();
  return true;
}

/** Salva ajustes sem redesenhar a tela (usado para avisos de primeira execução). */
async function saveSettingsSilently(patch) {
  const next = { ...state, settings: { ...state.settings, ...patch } };
  try {
    await storage.saveState(next);
    ui.storageMode = storage.getStorageMode();
    state = next;
  } catch (error) {
    console.error(error);
    showToast('Não foi possível salvar essa preferência.', { error: true });
  }
}

/* ------------------------------------------------------------------ */
/* Overlays (sheets, diálogos e telas cheias) com suporte ao voltar    */
/* ------------------------------------------------------------------ */

let overlaySeq = 0;
let bodyLocked = false;
let scrollLockY = 0;
const overlayStack = [];

function overlayExitDelay() {
  return REDUCED_MOTION.matches ? 0 : 260;
}

function lockBodyScroll() {
  if (bodyLocked) return;
  scrollLockY = window.scrollY || window.pageYOffset || 0;
  bodyLocked = true;
  document.body.style.position = 'fixed';
  document.body.style.top = `-${scrollLockY}px`;
  document.body.style.left = '0';
  document.body.style.right = '0';
  document.body.style.width = '100%';
  document.body.classList.add('has-overlay');
  if ('inert' in appEl) appEl.inert = true;
}

function unlockBodyScroll() {
  if (!bodyLocked) return;
  bodyLocked = false;
  document.body.classList.remove('has-overlay');
  document.body.style.position = '';
  document.body.style.top = '';
  document.body.style.left = '';
  document.body.style.right = '';
  document.body.style.width = '';
  if ('inert' in appEl) appEl.inert = false;
  window.scrollTo(0, scrollLockY);
}

function finishOverlayRemoval(rec) {
  rec.el.remove();
  if (overlayStack.length === 0) unlockBodyScroll();
  if (rec.previousFocus && rec.previousFocus.isConnected) {
    try {
      rec.previousFocus.focus({ preventScroll: true });
    } catch {
      /* foco é apenas um extra */
    }
  }
  if (rec.callbacksDone) return;
  rec.callbacksDone = true;
  const callbacks = [rec.onClose, rec.afterClose];
  rec.onClose = null;
  rec.afterClose = null;
  for (const callback of callbacks) {
    if (typeof callback !== 'function') continue;
    try {
      callback();
    } catch (error) {
      handleUnexpectedError(error);
    }
  }
}

function removeOverlayRecord(rec) {
  rec.closing = true;
  rec.el.classList.remove('is-open');
  rec.el.classList.add('is-closing');
  if (!rec.el.isConnected) {
    finishOverlayRemoval(rec);
    return;
  }
  window.setTimeout(() => finishOverlayRemoval(rec), overlayExitDelay());
}

function popOverlayFromStack(rec) {
  const index = overlayStack.indexOf(rec);
  if (index !== -1) overlayStack.splice(index, 1);
  removeOverlayRecord(rec);
}

/**
 * Abre um overlay e registra uma entrada no histórico, para que o gesto de
 * voltar do iOS feche o overlay em vez de sair da tela.
 */
function pushOverlay({
  content,
  rootClass = 'overlay overlay--sheet',
  dismissible = true,
  initialFocus = null,
  onClose = null,
}) {
  const id = ++overlaySeq;
  hideToast();
  const el = document.createElement('div');
  el.className = rootClass;
  el.dataset.overlayId = String(id);
  el.innerHTML = `<div class="overlay-backdrop" data-action="overlay-backdrop" data-overlay-id="${id}"></div>${content}`;
  const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;

  overlayRoot.appendChild(el);
  const rec = {
    id,
    el,
    dismissible,
    onClose,
    afterClose: null,
    previousFocus,
    closing: false,
    callbacksDone: false,
  };
  overlayStack.push(rec);
  lockBodyScroll();
  history.pushState({ ...(history.state || {}), overlay: id }, '', location.href);

  void el.offsetWidth; // garante o quadro inicial antes da transição
  el.classList.add('is-open');

  const target = (initialFocus && el.querySelector(initialFocus))
    || el.querySelector('[data-autofocus]')
    || el.querySelector('button:not([disabled]), a[href], input:not([disabled]), [tabindex]:not([tabindex="-1"])');
  if (target) {
    try {
      target.focus({ preventScroll: true });
    } catch {
      target.focus();
    }
  }
  return rec;
}

function requestCloseOverlay(id = null, { after = null } = {}) {
  const rec = id === null ? overlayStack[overlayStack.length - 1] : overlayStack.find((item) => item.id === Number(id));
  if (!rec || overlayStack[overlayStack.length - 1] !== rec) return;
  if (after && !rec.closing) rec.afterClose = after;
  if (rec.closing) return;
  rec.closing = true;
  if (history.state?.overlay === rec.id) {
    history.back();
  } else {
    popOverlayFromStack(rec);
  }
}

/** Fecha todos os overlays de uma vez (ex.: excluir a partir da confirmação dentro da edição). */
function dismissAllOverlays({ after = null } = {}) {
  if (overlayStack.length === 0) {
    if (after) after();
    return;
  }
  const count = overlayStack.length;
  const top = overlayStack[overlayStack.length - 1];
  const topIsInHistory = history.state?.overlay === top.id;
  while (overlayStack.length > 0) {
    const rec = overlayStack.pop();
    removeOverlayRecord(rec);
  }
  if (topIsInHistory) history.go(-count);
  if (after) window.setTimeout(after, overlayExitDelay());
}

/** Sincroniza os overlays abertos com o estado do histórico (botão/gesto de voltar). */
function syncOverlaysFromHistory(targetId) {
  const target = targetId === null || targetId === undefined ? null : Number(targetId);
  while (overlayStack.length > 0) {
    const top = overlayStack[overlayStack.length - 1];
    if (top.id === target) break;
    overlayStack.pop();
    removeOverlayRecord(top);
  }
}

/* ------------------------------------------------------------------ */
/* Roteamento por hash (funciona em subpasta e offline)                */
/* ------------------------------------------------------------------ */

function parseHash(hash) {
  const raw = String(hash || '').replace(/^#\/?/, '');
  const [pathPart, queryPart = ''] = raw.split('?');
  const parts = pathPart.split('/').filter(Boolean);
  let path = parts[0] || 'inicio';
  if (!PATHS.includes(path)) path = 'inicio';
  const month = M.isValidMonth(parts[1]) ? parts[1] : null;
  const params = new URLSearchParams(queryPart);
  const filter = path === 'mensais' ? M.normalizeMonthlyFilter(params.get('filtro')) : 'todas';
  return { path, month, filter };
}

function buildHash(path, month = ui.viewMonth, filter = 'todas') {
  if (path === 'ajustes') return '#/ajustes';
  if (path === 'mensais') {
    const base = `#/mensais/${month}`;
    return filter && filter !== 'todas' ? `${base}?filtro=${filter}` : base;
  }
  return `#/${path}/${month}`;
}

function hrefFor(path, month = ui.viewMonth, filter = 'todas') {
  return buildHash(path, month, filter);
}

function syncRouteFromLocation({ initial = false } = {}) {
  const parsed = parseHash(location.hash);
  const month = parsed.month ?? ui.viewMonth ?? todayMonth();
  const { path, filter } = parsed;
  const canonical = buildHash(path, month, filter);
  if (location.hash !== canonical) {
    history.replaceState({ ...(history.state || {}), overlay: overlayStack.length ? overlayStack[overlayStack.length - 1].id : null }, '', canonical);
  }
  const key = `${path}|${month}|${filter}`;
  if (key === ui.routeKey) return;
  ui.path = path;
  ui.viewMonth = month;
  ui.monthlyFilter = filter;
  ui.routeKey = key;
  render({ scrollTop: !initial });
}

function navigate(path, { mode = 'push', month = ui.viewMonth, filter = 'todas' } = {}) {
  if (!PATHS.includes(path)) return;
  const target = buildHash(path, month, filter);
  if (mode === 'replace') {
    if (location.hash === target) {
      syncRouteFromLocation();
      return;
    }
    history.replaceState({ ...(history.state || {}), overlay: null }, '', target);
    syncRouteFromLocation();
    return;
  }
  if (location.hash === target) {
    syncRouteFromLocation();
    return;
  }
  window.location.hash = target;
}

/** Troca o mês visível sem criar uma entrada nova no histórico. */
function setViewMonth(month, { scrollTop = true } = {}) {
  if (!M.isValidMonth(month)) return;
  ui.viewMonth = month;
  if (ui.path !== 'ajustes') {
    const filter = ui.path === 'mensais' ? ui.monthlyFilter : 'todas';
    ui.routeKey = `${ui.path}|${month}|${filter}`;
    history.replaceState({ ...(history.state || {}), overlay: null }, '', buildHash(ui.path, month, filter));
  }
  render({ scrollTop });
}

function setMonthlyFilter(filter) {
  if (ui.path !== 'mensais') return;
  const next = M.normalizeMonthlyFilter(filter);
  if (next === ui.monthlyFilter) return;
  ui.monthlyFilter = next;
  ui.routeKey = `mensais|${ui.viewMonth}|${next}`;
  history.replaceState({ ...(history.state || {}), overlay: null }, '', buildHash('mensais', ui.viewMonth, next));
  render({ scrollTop: false });
}

/* ------------------------------------------------------------------ */
/* Chrome: topo, navegação e renderização                              */
/* ------------------------------------------------------------------ */

function renderTopbar() {
  if (brandLink) brandLink.setAttribute('href', hrefFor('inicio'));
}

function renderNav() {
  const item = (path, label, iconName) => {
    const active = ui.path === path;
    return `<a class="nav-item${active ? ' is-active' : ''}" href="${hrefFor(path)}" data-nav="${path}"${active ? ' aria-current="page"' : ''}>
      <span class="nav-icon">${icon(iconName, { size: 23 })}</span>
      <span class="nav-label">${label}</span>
    </a>`;
  };
  navEl.innerHTML = [
    item('inicio', 'Início', 'home'),
    item('mensais', 'Mensais', 'calendar'),
    `<button type="button" class="nav-action" data-action="new-entry" aria-label="Lançar novo gasto">
      <span class="fab">${icon('plus', { size: 26 })}</span>
      <span class="nav-label">Lançar</span>
    </button>`,
    item('diarios', 'Diários', 'sun'),
    item('ajustes', 'Ajustes', 'sliders'),
  ].join('');
}

function render({ scrollTop = false } = {}) {
  let html;
  if (ui.path === 'mensais') html = renderMensais();
  else if (ui.path === 'diarios') html = renderDiarios();
  else if (ui.path === 'ajustes') html = renderAjustes();
  else html = renderOverview();

  mainEl.innerHTML = `<div class="screen screen--${ui.path}">${html}</div>`;
  mainEl.classList.remove('is-entering');
  void mainEl.offsetWidth;
  mainEl.classList.add('is-entering');

  renderTopbar();
  renderNav();
  document.title = `${ROUTE_TITLES[ui.path] ?? 'Início'} · Controle de gastos`;
  if (scrollTop) window.scrollTo(0, 0);
}

/* ------------------------------------------------------------------ */
/* Componentes compartilhados                                          */
/* ------------------------------------------------------------------ */

function monthSwitcher() {
  const month = ui.viewMonth;
  const year = M.parseMonth(month)?.year ?? '';
  const name = M.monthLabel(month, { includeYear: false });
  return `<div class="month-nav" role="group" aria-label="Navegar por mês">
    <button type="button" class="month-arrow" data-action="month-step" data-delta="-1" aria-label="Mês anterior">${icon('chevron-left', { size: 22 })}</button>
    <button type="button" class="month-trigger" data-action="open-month-picker" aria-label="Escolher mês. ${esc(M.monthLabel(month))}">
      <span class="month-trigger-text"><span class="month-name">${esc(name)}</span><span class="month-year">${esc(year)}</span></span>
      ${icon('chevron-down', { size: 15, className: 'month-caret' })}
    </button>
    <button type="button" class="month-arrow" data-action="month-step" data-delta="1" aria-label="Próximo mês">${icon('chevron-right', { size: 22 })}</button>
  </div>`;
}

function heroAmount(cents) {
  const parts = M.amountParts(cents);
  const digits = parts.integer.replace(/\D/g, '').length;
  let size = 'lg';
  if (digits >= 10) size = 'xs';
  else if (digits >= 8) size = 'sm';
  else if (digits >= 6) size = 'md';
  return `<div class="amount-hero amount-hero--${size}" role="img" aria-label="${esc(M.formatBRL(cents))}">
    <span class="amount-currency" aria-hidden="true">${parts.symbol}</span><span class="amount-int" aria-hidden="true">${parts.integer}</span><span class="amount-cents" aria-hidden="true">,${parts.cents}</span>
  </div>`;
}

/**
 * Linha de lançamento — o mesmo componente em todas as telas.
 * O botão transparente cobre a linha (abre edição); o chip de status fica por cima e alterna Pago/Pendente.
 */
function entryRow(entry) {
  const category = categoryOf(entry);
  const payment = paymentLabelOf(entry);
  const amount = M.formatBRL(entry.amount);
  const meta = entry.description ? `${entry.description} · ${payment}` : payment;
  const editLabel = `Editar ${category.label}: ${amount}${entry.description ? `, ${entry.description}` : ''}`;
  const isMonthly = entry.type === 'mensal';
  const statusLabel = entry.status === 'pago' ? 'Pago' : 'Pendente';
  const toggleLabel = entry.status === 'pago'
    ? `${category.label} está paga. Marcar como pendente`
    : `${category.label} está pendente. Marcar como paga`;

  return `<div class="entry entry--${entry.type}">
    <button type="button" class="entry-hit" data-action="edit-entry" data-id="${esc(entry.id)}" aria-label="${esc(editLabel)}"></button>
    <span class="entry-icon tone--${entry.type}" aria-hidden="true">${icon(category.icon, { size: 21 })}</span>
    <span class="entry-copy" aria-hidden="true">
      <span class="entry-title">${esc(category.label)}</span>
      <span class="entry-meta">${esc(meta)}</span>
    </span>
    <span class="entry-side">
      <span class="entry-amount" aria-hidden="true">${esc(amount)}</span>
      ${isMonthly ? `<button type="button" class="entry-status entry-status--${entry.status}" data-action="toggle-status" data-id="${esc(entry.id)}" aria-label="${esc(toggleLabel)}">${icon(entry.status === 'pago' ? 'check' : 'clock', { size: 13 })}<span>${statusLabel}</span></button>` : ''}
    </span>
  </div>`;
}

function sectionHead(title, meta = '') {
  return `<div class="section-head"><h2 class="section-title">${esc(title)}</h2>${meta ? `<span class="section-meta">${esc(meta)}</span>` : ''}</div>`;
}

/* ------------------------------------------------------------------ */
/* Visão geral                                                         */
/* ------------------------------------------------------------------ */

function renderOverview() {
  const month = ui.viewMonth;
  const totals = M.monthTotals(state.entries, month);
  const monthLower = M.monthLabel(month, { includeYear: false }).toLowerCase();
  const monthShortName = M.monthLabel(month, { includeYear: false });
  const goal = state.settings.monthlyGoal;
  const progress = M.goalProgress(totals.total, goal);
  const reminder = M.backupReminderInfo(state, Date.now());
  const recent = M.recentEntries(state.entries, month, 4);

  let caption;
  if (totals.totalCount === 0) {
    caption = `Nenhum gasto lançado em ${monthLower}.`;
  } else {
    const parts = [];
    if (totals.monthlyCount > 0) parts.push(plural(totals.monthlyCount, 'conta mensal', 'contas mensais'));
    if (totals.dailyCount > 0) parts.push(plural(totals.dailyCount, 'gasto diário', 'gastos diários'));
    caption = `Somando ${joinPt(parts)}.`;
  }

  let splitHtml = '';
  if (totals.total > 0) {
    const paidText = totals.monthlyCount === 0
      ? 'Nenhuma conta'
      : `${totals.paidCount} ${totals.paidCount === 1 ? 'paga' : 'pagas'} de ${totals.monthlyCount}`;
    const dailyText = totals.dailyCount === 0
      ? 'Nenhum gasto'
      : plural(totals.dailyCount, 'lançamento', 'lançamentos');
    splitHtml = `<div class="split-block">
      <div class="split-bar" role="img" aria-label="Mensais: ${esc(M.formatBRL(totals.monthly))}. Diários: ${esc(M.formatBRL(totals.daily))}.">
        ${totals.monthly > 0 ? `<span class="split-seg split-seg--monthly" style="flex-grow:${totals.monthly}"></span>` : ''}
        ${totals.daily > 0 ? `<span class="split-seg split-seg--daily" style="flex-grow:${totals.daily}"></span>` : ''}
      </div>
      <div class="split-legend">
        <div class="split-item">
          <span class="split-label"><span class="legend-dot legend-dot--monthly"></span>Mensais</span>
          <strong class="split-value">${esc(M.formatBRL(totals.monthly))}</strong>
          <span class="split-meta">${esc(paidText)}</span>
        </div>
        <div class="split-item">
          <span class="split-label"><span class="legend-dot legend-dot--daily"></span>Diários</span>
          <strong class="split-value">${esc(M.formatBRL(totals.daily))}</strong>
          <span class="split-meta">${esc(dailyText)}</span>
        </div>
      </div>
    </div>`;
  }

  let pendingHtml = '';
  if (totals.pendingCount > 0) {
    pendingHtml = `<button type="button" class="pending-row" data-action="open-pending" aria-label="Ver contas pendentes: ${esc(M.formatBRL(totals.pending))} em ${esc(plural(totals.pendingCount, 'conta', 'contas'))}">
      <span class="pending-icon pending-icon--warm" aria-hidden="true">${icon('clock', { size: 19 })}</span>
      <span class="pending-copy"><span class="eyebrow">Ainda pendente</span><strong class="pending-amount">${esc(M.formatBRL(totals.pending))}</strong></span>
      <span class="pending-meta">${esc(plural(totals.pendingCount, 'conta', 'contas'))}${icon('arrow-right', { size: 17 })}</span>
    </button>`;
  } else if (totals.monthlyCount > 0) {
    pendingHtml = `<div class="pending-row pending-row--clear">
      <span class="pending-icon pending-icon--accent" aria-hidden="true">${icon('check', { size: 19 })}</span>
      <span class="pending-copy"><span class="eyebrow">Contas mensais</span><strong class="pending-clear">Tudo pago neste mês</strong></span>
    </div>`;
  }

  let goalHtml;
  if (progress) {
    const pctLabel = progress.percent > 999 ? '999+%' : `${progress.percent}%`;
    let note;
    if (progress.remaining > 0) note = `Faltam ${M.formatBRL(progress.remaining)} para alcançar a meta.`;
    else if (progress.remaining === 0) note = 'Você atingiu a meta exatamente.';
    else note = `${M.formatBRL(Math.abs(progress.remaining))} acima da meta.`;
    goalHtml = `<div class="goal-figures">
        <span class="goal-values"><strong>${esc(M.formatBRL(totals.total))}</strong> de ${esc(M.formatBRL(goal))}</span>
        <span class="goal-percent${progress.exceeded ? ' is-over' : ''}">${pctLabel}</span>
      </div>
      <div class="goal-track" role="progressbar" aria-label="Progresso da meta mensal" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(progress.clampedPercent)}">
        <span class="goal-fill${progress.exceeded ? ' is-over' : ''}" style="width:${progress.clampedPercent.toFixed(2)}%"></span>
      </div>
      <p class="goal-note${progress.exceeded ? ' is-over' : ''}">${esc(note)}</p>`;
  } else {
    goalHtml = '<p class="goal-empty">Um teto simples para saber a hora de parar. Você define o valor que fizer sentido.</p>';
  }

  let reminderHtml = '';
  if (reminder.due) {
    const title = reminder.never ? 'Seus dados só existem aqui.' : 'Hora de guardar uma cópia.';
    let text;
    if (reminder.never) {
      text = reminder.daysSince === 1
        ? 'Você ainda não exportou um backup. Faz 1 dia que seus gastos estão só neste aparelho.'
        : `Você ainda não exportou um backup. Já são ${reminder.daysSince} dias de gastos guardados só neste aparelho.`;
    } else {
      text = reminder.daysSince === 1
        ? 'Faz 1 dia desde o último backup. Vale guardar uma cópia nova.'
        : `Já são ${reminder.daysSince} dias desde o último backup. Vale guardar uma cópia nova.`;
    }
    reminderHtml = `<aside class="reminder" aria-label="Lembrete de backup">
      <div class="reminder-top"><span class="reminder-icon" aria-hidden="true">${icon('shield-check', { size: 20 })}</span><p class="reminder-title">${esc(title)}</p></div>
      <p class="reminder-text">${esc(text)}</p>
      <div class="reminder-actions">
        <button type="button" class="btn btn-primary btn--small" data-action="export-backup">${icon('share', { size: 16 })} Fazer backup</button>
        <button type="button" class="btn btn-ghost btn--small" data-action="snooze-backup">Depois</button>
      </div>
    </aside>`;
  }

  const emptyOverview = `<div class="empty empty--compact">
    <p class="empty-title">Um mês em branco.</p>
    <p class="empty-text">Comece por uma conta fixa ou por um gasto do dia a dia.</p>
    <button type="button" class="btn btn-primary" data-action="new-entry" data-type="diario">${icon('plus', { size: 18 })} Lançar primeiro gasto</button>
  </div>`;

  return `<h1 class="sr-only">Visão geral de ${esc(M.monthLabel(month))}</h1>
    ${monthSwitcher()}
    <section class="hero" aria-labelledby="hero-label">
      <p class="eyebrow hero-label" id="hero-label">Total do mês</p>
      ${heroAmount(totals.total)}
      <p class="hero-caption">${esc(caption)}</p>
      ${splitHtml}
    </section>
    ${pendingHtml}
    <section class="section goal-section" aria-labelledby="goal-heading">
      <div class="section-head">
        <h2 class="section-title" id="goal-heading">Meta do mês</h2>
        <button type="button" class="text-btn" data-action="edit-goal">${progress ? 'Editar' : 'Definir meta'}</button>
      </div>
      ${goalHtml}
    </section>
    ${reminderHtml}
    <section class="section recent-section" aria-labelledby="recent-heading">
      <div class="section-head">
        <h2 class="section-title" id="recent-heading">Últimos lançamentos</h2>
        <span class="section-meta">${esc(monthShortName)}</span>
      </div>
      ${recent.length > 0
        ? `<div class="entry-list">${recent.map(entryRow).join('')}</div>`
        : emptyOverview}
    </section>`;
}

/* ------------------------------------------------------------------ */
/* Mensais                                                             */
/* ------------------------------------------------------------------ */

function renderMensais() {
  const month = ui.viewMonth;
  const list = M.monthlyList(state.entries, month, ui.monthlyFilter);
  const monthFull = M.monthLabel(month);
  const monthLower = M.monthLabel(month, { includeYear: false }).toLowerCase();
  const year = M.parseMonth(month)?.year ?? '';

  const filters = M.MONTHLY_FILTERS.map((filter) => `<button type="button" class="seg-btn${ui.monthlyFilter === filter.id ? ' is-active' : ''}" data-action="set-monthly-filter" data-filter="${filter.id}" aria-pressed="${ui.monthlyFilter === filter.id}">${filter.label}<span class="seg-count">${list.counts[filter.id]}</span></button>`).join('');

  let body;
  if (list.counts.todas === 0) {
    body = `<div class="empty">
      <span class="empty-icon" aria-hidden="true">${icon('calendar', { size: 28 })}</span>
      <p class="empty-title">Sem contas fixas em ${esc(monthLower)}.</p>
      <p class="empty-text">Água, luz, internet, aluguel… deixe cada conta do mês anotada em um só lugar.</p>
      <button type="button" class="btn btn-primary" data-action="new-entry" data-type="mensal">${icon('plus', { size: 18 })} Lançar conta mensal</button>
    </div>`;
  } else if (list.entries.length === 0) {
    const isPaidFilter = ui.monthlyFilter === 'pagas';
    body = `<div class="empty empty--compact">
      <span class="empty-icon" aria-hidden="true">${icon(isPaidFilter ? 'check' : 'clock', { size: 26 })}</span>
      <p class="empty-title">${isPaidFilter ? `Nenhuma conta paga em ${esc(monthLower)}.` : `Nenhuma conta pendente em ${esc(monthLower)}.`}</p>
      <p class="empty-text">${isPaidFilter ? 'Quando você marcar uma conta como paga, ela aparece aqui.' : 'Tudo em dia por aqui.'}</p>
      <button type="button" class="btn btn-soft btn--small" data-action="set-monthly-filter" data-filter="todas">Ver todas</button>
    </div>`;
  } else {
    let subtitle;
    if (ui.monthlyFilter === 'pagas') subtitle = plural(list.counts.pagas, 'conta paga', 'contas pagas');
    else if (ui.monthlyFilter === 'pendentes') subtitle = plural(list.counts.pendentes, 'conta pendente', 'contas pendentes');
    else subtitle = `${plural(list.counts.todas, 'conta', 'contas')} · ${list.counts.pagas} ${list.counts.pagas === 1 ? 'paga' : 'pagas'}`;
    body = `<section class="period-group" aria-label="${esc(monthFull)}">
      <div class="period-head">
        <div class="period-copy">
          <h2 class="period-title">${esc(M.monthLabel(month, { includeYear: false }))}<span class="period-year"> ${esc(year)}</span></h2>
          <p class="period-meta">${esc(subtitle)}</p>
        </div>
        <strong class="period-total">${esc(M.formatBRL(list.total))}</strong>
      </div>
      <div class="entry-list">${list.entries.map(entryRow).join('')}</div>
    </section>`;
  }

  return `<header class="screen-head">
      <p class="eyebrow">Contas fixas</p>
      <h1 class="screen-title">Mensais</h1>
    </header>
    ${monthSwitcher()}
    <div class="list-summary">
      <div class="list-summary-copy">
        <p class="eyebrow">Total do mês</p>
        <strong class="summary-amount">${esc(M.formatBRL(list.allTotal))}</strong>
      </div>
      <button type="button" class="btn btn-soft btn--small duplicate-btn" data-action="open-duplicate"${list.counts.todas === 0 ? ' disabled' : ''}>${icon('copy', { size: 17 })}<span>Duplicar</span></button>
    </div>
    <div class="segmented filter-tabs" role="group" aria-label="Filtrar contas mensais">${filters}</div>
    ${body}`;
}

/* ------------------------------------------------------------------ */
/* Diários                                                             */
/* ------------------------------------------------------------------ */

/** Mantém "· quarta-feira" inteiro quando o subtítulo do dia quebra em telas estreitas. */
function daySubtitleHtml(subtitle) {
  const [datePart, weekday] = String(subtitle || '').split(' · ');
  if (!weekday) return esc(subtitle);
  return `${esc(datePart)}<span class="nowrap"> · ${esc(weekday)}</span>`;
}

function renderDiarios() {
  const month = ui.viewMonth;
  const list = M.dailyList(state.entries, month);
  const monthLower = M.monthLabel(month, { includeYear: false }).toLowerCase();
  const todayISO = M.getTodayISO();

  let body;
  if (list.count === 0) {
    body = `<div class="empty">
      <span class="empty-icon" aria-hidden="true">${icon('sun', { size: 28 })}</span>
      <p class="empty-title">Nenhum gasto diário em ${esc(monthLower)}.</p>
      <p class="empty-text">Café, transporte, mercado… registre o que acontece no dia a dia.</p>
      <button type="button" class="btn btn-primary" data-action="new-entry" data-type="diario">${icon('plus', { size: 18 })} Lançar gasto diário</button>
    </div>`;
  } else {
    body = list.groups.map((group) => {
      const labels = M.dayLabels(group.date, todayISO);
      return `<section class="period-group day-group" aria-label="${esc(labels.title)}">
        <div class="period-head">
          <div class="period-copy">
            <h2 class="period-title period-title--day">${esc(labels.title)}</h2>
            <p class="period-meta">${daySubtitleHtml(labels.subtitle)}</p>
          </div>
          <strong class="period-total">${esc(M.formatBRL(group.total))}</strong>
        </div>
        <div class="entry-list">${group.entries.map(entryRow).join('')}</div>
      </section>`;
    }).join('');
  }

  return `<header class="screen-head">
      <p class="eyebrow">Dia a dia</p>
      <h1 class="screen-title">Diários</h1>
    </header>
    ${monthSwitcher()}
    <div class="list-summary">
      <div class="list-summary-copy">
        <p class="eyebrow">Total do mês</p>
        <strong class="summary-amount">${esc(M.formatBRL(list.total))}</strong>
      </div>
      <span class="summary-note">${esc(plural(list.count, 'lançamento', 'lançamentos'))}</span>
    </div>
    ${body}`;
}

/* ------------------------------------------------------------------ */
/* Ajustes                                                             */
/* ------------------------------------------------------------------ */

function renderAjustes() {
  const settings = state.settings;
  const reminder = M.backupReminderInfo(state, Date.now());
  const themeButtons = M.THEMES.map((theme) => `<button type="button" class="seg-btn${settings.theme === theme.id ? ' is-active' : ''}" data-action="set-theme" data-theme="${theme.id}" aria-pressed="${settings.theme === theme.id}">${icon(themeIcon(theme.id), { size: 17 })}<span>${theme.label}</span></button>`).join('');

  let backupStatus = settings.lastBackupAt
    ? `Último backup em ${M.formatDateLong(settings.lastBackupAt)}.`
    : 'Nenhum backup feito ainda.';
  if (reminder.due) {
    backupStatus += reminder.never ? ' Vale fazer o primeiro.' : ' Vale fazer outro.';
  }

  const storageWarning = ui.storageMode === 'localstorage'
    ? `<p class="settings-warning">${icon('info', { size: 16 })}<span>Este navegador está usando o armazenamento básico. Exporte backups com mais frequência.</span></p>`
    : '';

  return `<header class="screen-head">
      <p class="eyebrow">Preferências</p>
      <h1 class="screen-title">Ajustes</h1>
    </header>

    <section class="settings-section" aria-labelledby="settings-theme">
      <h2 class="section-label" id="settings-theme">Aparência</h2>
      <div class="segmented segmented--icons theme-control" role="group" aria-label="Tema do app">${themeButtons}</div>
    </section>

    <section class="settings-section" aria-labelledby="settings-goal">
      <h2 class="section-label" id="settings-goal">Meta mensal</h2>
      <div class="settings-rows">
        <button type="button" class="setting-row" data-action="edit-goal">
          <span class="setting-icon" aria-hidden="true">${icon('target', { size: 21 })}</span>
          <span class="setting-copy">
            <span class="setting-title">${settings.monthlyGoal ? esc(M.formatBRL(settings.monthlyGoal)) : 'Definir uma meta'}</span>
            <span class="setting-sub">${settings.monthlyGoal ? 'Teto de gastos do mês' : 'Um limite para acompanhar o ritmo'}</span>
          </span>
          ${icon('chevron-right', { size: 18, className: 'setting-chevron' })}
        </button>
      </div>
    </section>

    <section class="settings-section" aria-labelledby="settings-backup">
      <h2 class="section-label" id="settings-backup">Backup</h2>
      <p class="settings-note">Os dados ficam somente neste aparelho. Exporte um backup de vez em quando e guarde o arquivo em um lugar seguro.</p>
      <div class="settings-rows">
        <button type="button" class="setting-row" data-action="export-backup">
          <span class="setting-icon setting-icon--accent" aria-hidden="true">${icon('share', { size: 21 })}</span>
          <span class="setting-copy">
            <span class="setting-title">Exportar backup</span>
            <span class="setting-sub">Um arquivo .json para guardar onde quiser</span>
          </span>
          ${icon('chevron-right', { size: 18, className: 'setting-chevron' })}
        </button>
        <button type="button" class="setting-row" data-action="import-backup">
          <span class="setting-icon" aria-hidden="true">${icon('download', { size: 21 })}</span>
          <span class="setting-copy">
            <span class="setting-title">Importar backup</span>
            <span class="setting-sub">Restaura os dados a partir de um arquivo</span>
          </span>
          ${icon('chevron-right', { size: 18, className: 'setting-chevron' })}
        </button>
      </div>
      <p class="backup-status${reminder.due ? ' is-due' : ''}">${reminder.due ? '<span class="status-dot" aria-hidden="true"></span>' : ''}<span>${esc(backupStatus)}</span></p>
    </section>

    <section class="settings-section" aria-labelledby="settings-app">
      <h2 class="section-label" id="settings-app">Aplicativo</h2>
      <div class="settings-rows">
        <button type="button" class="setting-row" data-action="open-install-guide">
          <span class="setting-icon" aria-hidden="true">${icon('smartphone', { size: 21 })}</span>
          <span class="setting-copy">
            <span class="setting-title">Instalar no iPhone</span>
            <span class="setting-sub">Passo a passo para a Tela de Início</span>
          </span>
          ${icon('chevron-right', { size: 18, className: 'setting-chevron' })}
        </button>
      </div>
      ${storageWarning}
    </section>

    <p class="settings-foot">Controle de gastos · versão 1.0<br>Feito para usar offline, com calma.</p>`;
}

/* ------------------------------------------------------------------ */
/* Formulário de lançamento (novo / editar)                            */
/* ------------------------------------------------------------------ */

function defaultDateForMonth(month) {
  const today = M.getTodayISO();
  if (today.startsWith(`${month}-`)) return today;
  return `${month}-01`;
}

function categoryButtonsHtml(draft) {
  return M.categoriesFor(draft.type).map((category) => `<button type="button" class="category-option${draft.category === category.id ? ' is-active' : ''}" data-action="form-category" data-category="${category.id}" aria-pressed="${draft.category === category.id}">
    <span class="category-option-icon" aria-hidden="true">${icon(category.icon, { size: 21 })}</span>
    <span class="category-option-label">${esc(category.label)}</span>
  </button>`).join('');
}

function renderEntryFormHtml({ draft, editing, entry }) {
  const monthly = draft.type === 'mensal';
  return `<section class="sheet sheet--form" role="dialog" aria-modal="true" aria-labelledby="entry-form-title">
    <div class="sheet-grabber" aria-hidden="true"></div>
    <header class="sheet-head">
      <div>
        <p class="eyebrow">${editing ? 'Ajustar lançamento' : 'Novo lançamento'}</p>
        <h2 class="sheet-title" id="entry-form-title">${editing ? 'Editar lançamento' : 'Lançar gasto'}</h2>
      </div>
      <button type="button" class="icon-btn" id="entry-form-close" data-action="close-overlay" aria-label="Fechar">${icon('close', { size: 20 })}</button>
    </header>
    <form id="entry-form" class="entry-form" novalidate autocomplete="off">
      <div class="sheet-scroll form-scroll">
        <div class="field field--type">
          <span class="field-label" id="entry-type-label">Tipo</span>
          <div class="segmented segmented--type" role="group" aria-labelledby="entry-type-label">
            ${['mensal', 'diario'].map((type) => `<button type="button" class="seg-btn${draft.type === type ? ' is-active' : ''}" data-action="form-type" data-type="${type}" aria-pressed="${draft.type === type}">${icon(type === 'mensal' ? 'calendar' : 'sun', { size: 17 })}<span>${typeLabel(type)}</span></button>`).join('')}
          </div>
        </div>

        <div class="field field--amount">
          <label class="field-label" for="entry-amount">Valor</label>
          <div class="amount-field">
            <span class="amount-prefix" aria-hidden="true">R$</span>
            <input class="amount-input" id="entry-amount" name="amount" type="text" inputmode="numeric" autocomplete="off" placeholder="0,00" value="${esc(M.centsToInput(draft.amount))}" ${editing ? '' : 'data-autofocus'} aria-describedby="entry-amount-error" maxlength="15" enterkeyhint="done" />
          </div>
          <p class="field-error" id="entry-amount-error" data-error-for="amount" hidden></p>
        </div>

        <div class="field">
          <span class="field-label" id="category-label">Categoria</span>
          <div class="category-grid" id="category-grid" role="group" aria-labelledby="category-label">${categoryButtonsHtml(draft)}</div>
          <p class="field-error" data-error-for="category" hidden></p>
        </div>

        <div class="field field--date" data-monthly-only${monthly ? '' : ' hidden'}>
          <span class="field-label" id="month-label-form">Mês de referência</span>
          <div class="month-stepper" role="group" aria-labelledby="month-label-form">
            <button type="button" class="stepper-btn" id="form-month-prev" data-action="form-month-step" data-delta="-1" aria-label="Mês anterior">${icon('chevron-left', { size: 20 })}</button>
            <strong class="month-stepper-value" id="form-month-value" aria-live="polite">${esc(M.monthLabel(draft.month))}</strong>
            <button type="button" class="stepper-btn" data-action="form-month-step" data-delta="1" aria-label="Próximo mês">${icon('chevron-right', { size: 20 })}</button>
          </div>
          <p class="field-error" data-error-for="date" data-error-scope="monthly" hidden></p>
        </div>

        <div class="field field--date" data-daily-only${monthly ? ' hidden' : ''}>
          <label class="field-label" for="entry-date">Data</label>
          <input class="input" id="entry-date" name="date" type="date" value="${esc(draft.date)}" aria-describedby="entry-date-error" />
          <p class="field-error" id="entry-date-error" data-error-for="date" data-error-scope="daily" hidden></p>
        </div>

        <div class="field">
          <span class="field-label" id="payment-label">Forma de pagamento</span>
          <div class="chip-grid" id="payment-grid" role="group" aria-labelledby="payment-label">
            ${M.PAYMENT_METHODS.map((payment) => `<button type="button" class="choice-chip${draft.payment === payment.id ? ' is-active' : ''}" data-action="form-payment" data-payment="${payment.id}" aria-pressed="${draft.payment === payment.id}">${esc(payment.label)}</button>`).join('')}
          </div>
          <p class="field-error" data-error-for="payment" hidden></p>
        </div>

        <div class="field">
          <label class="field-label" for="entry-description">Descrição <span class="field-optional">opcional</span></label>
          <input class="input" id="entry-description" name="description" type="text" maxlength="${M.MAX_DESCRIPTION_LENGTH}" placeholder="Ex.: mercado da semana" value="${esc(draft.description)}" autocomplete="off" enterkeyhint="done" aria-describedby="entry-description-error" />
          <p class="field-error" id="entry-description-error" data-error-for="description" hidden></p>
        </div>

        <div class="field" data-monthly-only${monthly ? '' : ' hidden'}>
          <span class="field-label" id="status-label">Status</span>
          <div class="segmented segmented--status" id="status-control" role="group" aria-labelledby="status-label">
            ${M.STATUSES.map((status) => `<button type="button" class="seg-btn${draft.status === status.id ? ' is-active' : ''}" data-action="form-status" data-status="${status.id}" aria-pressed="${draft.status === status.id}">${icon(status.id === 'pago' ? 'check' : 'clock', { size: 16 })}<span>${status.label}</span></button>`).join('')}
          </div>
          <p class="field-error" data-error-for="status" hidden></p>
        </div>

        ${editing && entry ? `<button type="button" class="delete-link" data-action="ask-delete" data-id="${esc(entry.id)}">${icon('trash', { size: 17 })}<span>Excluir lançamento</span></button>` : ''}
      </div>
      <div class="sheet-footer">
        <button type="submit" class="btn btn-primary btn--large btn--block" id="entry-submit">${editing ? 'Salvar alterações' : 'Salvar lançamento'}</button>
      </div>
    </form>
  </section>`;
}

function openEntryForm(entry = null, { type = null } = {}) {
  if (overlayStack.length > 0) return;
  const editing = Boolean(entry);
  let draft;

  if (editing) {
    draft = {
      type: entry.type,
      amount: entry.amount,
      category: entry.category,
      payment: entry.payment,
      description: entry.description,
      month: entry.type === 'mensal' ? entry.month : entry.date.slice(0, 7),
      date: entry.type === 'diario' ? entry.date : defaultDateForMonth(entry.month),
      status: entry.type === 'mensal' ? entry.status : 'pendente',
    };
  } else {
    const nextType = type === 'mensal' ? 'mensal' : 'diario';
    draft = {
      type: nextType,
      amount: 0,
      category: null,
      payment: null,
      description: '',
      month: ui.viewMonth,
      date: defaultDateForMonth(ui.viewMonth),
      status: 'pendente',
    };
  }

  const html = renderEntryFormHtml({ draft, editing, entry });
  const rec = pushOverlay({
    content: html,
    rootClass: 'overlay overlay--sheet',
    dismissible: true,
    initialFocus: editing ? '#entry-form-close' : '#entry-amount',
    onClose: () => {
      activeForm = null;
    },
  });
  activeForm = {
    overlayId: rec.id,
    editing,
    originalId: entry?.id ?? null,
    draft,
  };
}

function clearFormError(field) {
  if (!activeForm) return;
  const form = document.getElementById('entry-form');
  if (!form) return;
  const scope = field === 'date' ? (activeForm.draft.type === 'mensal' ? 'monthly' : 'daily') : null;
  form.querySelectorAll(`[data-error-for="${field}"]`).forEach((node) => {
    if (scope && node.dataset.errorScope !== scope) return;
    node.hidden = true;
    node.textContent = '';
  });
  const control = getErrorControl(field);
  control?.removeAttribute('aria-invalid');
}

function clearFormErrors() {
  const form = document.getElementById('entry-form');
  if (!form) return;
  form.querySelectorAll('.field-error').forEach((node) => {
    node.hidden = true;
    node.textContent = '';
  });
  form.querySelectorAll('[aria-invalid="true"]').forEach((node) => node.removeAttribute('aria-invalid'));
}

function errorScopeFor(field) {
  return field === 'date' ? (activeForm?.draft.type === 'mensal' ? 'monthly' : 'daily') : null;
}

function getErrorElement(field) {
  const form = document.getElementById('entry-form');
  if (!form) return null;
  const nodes = [...form.querySelectorAll(`[data-error-for="${field}"]`)];
  const scope = errorScopeFor(field);
  if (scope) return nodes.find((node) => node.dataset.errorScope === scope) ?? null;
  return nodes[0] ?? null;
}

function getErrorControl(field) {
  const form = document.getElementById('entry-form');
  if (!form || !activeForm) return null;
  switch (field) {
    case 'amount': return form.querySelector('#entry-amount');
    case 'category': return form.querySelector('#category-grid');
    case 'payment': return form.querySelector('#payment-grid');
    case 'date': return activeForm.draft.type === 'mensal'
      ? form.querySelector('#form-month-prev')
      : form.querySelector('#entry-date');
    case 'status': return form.querySelector('#status-control');
    case 'description': return form.querySelector('#entry-description');
    default: return null;
  }
}

function showFormErrors(errors) {
  if (!activeForm) return;
  const form = document.getElementById('entry-form');
  if (!form) return;
  clearFormErrors();
  const order = ['type', 'amount', 'category', 'date', 'payment', 'description', 'status'];
  for (const field of order) {
    if (!errors[field]) continue;
    const errorEl = getErrorElement(field);
    if (errorEl) {
      errorEl.textContent = errors[field];
      errorEl.hidden = false;
    }
    const control = getErrorControl(field);
    if (control) control.setAttribute('aria-invalid', 'true');
  }
  const first = order.find((field) => errors[field]);
  if (!first) return;

  let focusSelector = null;
  let scrollSelector = null;
  if (first === 'amount') {
    focusSelector = '#entry-amount';
    scrollSelector = '#entry-amount';
  } else if (first === 'category') {
    focusSelector = '#category-grid .category-option';
    scrollSelector = '#category-grid';
  } else if (first === 'date') {
    if (activeForm.draft.type === 'mensal') {
      focusSelector = '#form-month-prev';
      scrollSelector = '#form-month-value';
    } else {
      focusSelector = '#entry-date';
      scrollSelector = '#entry-date';
    }
  } else if (first === 'payment') {
    focusSelector = '#payment-grid .choice-chip';
    scrollSelector = '#payment-grid';
  } else if (first === 'description') {
    focusSelector = '#entry-description';
    scrollSelector = '#entry-description';
  } else if (first === 'status') {
    focusSelector = '#status-control .seg-btn';
    scrollSelector = '#status-control';
  }

  const scrollTarget = scrollSelector ? form.querySelector(scrollSelector) : null;
  if (scrollTarget) {
    scrollTarget.scrollIntoView({ block: 'center', inline: 'nearest', behavior: REDUCED_MOTION.matches ? 'auto' : 'smooth' });
  }
  const focusTarget = focusSelector ? form.querySelector(focusSelector) : null;
  if (focusTarget) {
    try {
      focusTarget.focus({ preventScroll: true });
    } catch {
      focusTarget.focus();
    }
  }
}

function setFormType(type) {
  if (!activeForm || !M.categoriesFor(type).length) return;
  const draft = activeForm.draft;
  if (draft.type === type) return;

  draft.type = type;
  if (!M.categoryFor(type, draft.category)) draft.category = null;

  if (type === 'diario') {
    draft.date = defaultDateForMonth(M.isValidMonth(draft.month) ? draft.month : ui.viewMonth);
    draft.month = draft.date.slice(0, 7);
  } else {
    if (M.isValidDateISO(draft.date)) draft.month = draft.date.slice(0, 7);
    if (!M.isValidMonth(draft.month)) draft.month = ui.viewMonth;
    draft.date = defaultDateForMonth(draft.month);
    if (!M.statusFor(draft.status)) draft.status = 'pendente';
  }

  const form = document.getElementById('entry-form');
  if (!form) return;
  form.querySelectorAll('.segmented--type .seg-btn').forEach((button) => {
    const active = button.dataset.type === type;
    button.classList.toggle('is-active', active);
    button.setAttribute('aria-pressed', String(active));
  });
  const grid = form.querySelector('#category-grid');
  if (grid) grid.innerHTML = categoryButtonsHtml(draft);
  form.querySelectorAll('[data-monthly-only]').forEach((node) => { node.hidden = type !== 'mensal'; });
  form.querySelectorAll('[data-daily-only]').forEach((node) => { node.hidden = type !== 'diario'; });
  const monthValue = form.querySelector('#form-month-value');
  if (monthValue) monthValue.textContent = M.monthLabel(draft.month);
  const dateInput = form.querySelector('#entry-date');
  if (dateInput) dateInput.value = draft.date;
  form.querySelectorAll('.segmented--status .seg-btn').forEach((button) => {
    const active = button.dataset.status === draft.status;
    button.classList.toggle('is-active', active);
    button.setAttribute('aria-pressed', String(active));
  });
  clearFormErrors();
}

function syncFormDraftFromInputs() {
  if (!activeForm) return;
  const draft = activeForm.draft;
  const amountEl = document.getElementById('entry-amount');
  if (amountEl) draft.amount = M.inputToCents(amountEl.value);
  if (draft.type === 'diario') {
    const dateEl = document.getElementById('entry-date');
    if (dateEl) draft.date = dateEl.value;
  }
  const descriptionEl = document.getElementById('entry-description');
  if (descriptionEl) draft.description = descriptionEl.value;
}

async function handleEntrySubmit() {
  if (!activeForm) return;
  syncFormDraftFromInputs();
  const draft = { ...activeForm.draft };
  const validation = M.validateEntryDraft(draft);
  if (!validation.ok) {
    showFormErrors(validation.errors);
    return;
  }

  const submitButton = document.getElementById('entry-submit');
  if (submitButton?.disabled) return;
  const idleLabel = activeForm.editing ? 'Salvar alterações' : 'Salvar lançamento';
  if (submitButton) {
    submitButton.disabled = true;
    submitButton.textContent = 'Salvando…';
  }

  const wasEditing = activeForm.editing;
  const originalId = activeForm.originalId;
  const recId = activeForm.overlayId;
  const now = Date.now();
  const result = wasEditing
    ? M.editEntry(state.entries, originalId, draft, { now })
    : M.addEntry(state.entries, draft, { now });

  if (!result.entry) {
    if (submitButton) {
      submitButton.disabled = false;
      submitButton.textContent = idleLabel;
    }
    showToast('Não foi possível salvar. O lançamento não está mais disponível.', { error: true });
    return;
  }

  const entryMonth = M.monthOf(result.entry);
  const sameMonthAsView = entryMonth === ui.viewMonth;
  const saved = await persistAndSet({ ...state, entries: result.entries });
  if (!saved) {
    const button = document.getElementById('entry-submit');
    if (button) {
      button.disabled = false;
      button.textContent = idleLabel;
    }
    return;
  }

  const toastMessage = wasEditing
    ? 'Alterações salvas.'
    : sameMonthAsView
      ? 'Lançamento salvo.'
      : `Lançamento salvo em ${M.monthLabel(entryMonth, { includeYear: false }).toLowerCase()}.`;

  requestCloseOverlay(recId, {
    after: () => {
      if (ui.path !== 'ajustes' && entryMonth !== ui.viewMonth) setViewMonth(entryMonth);
      showToast(toastMessage);
    },
  });
}

/* ------------------------------------------------------------------ */
/* Seletor de mês                                                      */
/* ------------------------------------------------------------------ */

function monthGridHtml() {
  if (!monthPickerState) return '';
  const { year, selected } = monthPickerState;
  const counts = M.monthEntryCounts(state.entries);
  return MONTHS_SHORT.map((name, index) => {
    const month = `${year}-${String(index + 1).padStart(2, '0')}`;
    const active = month === selected;
    const hasEntries = (counts.get(month) ?? 0) > 0;
    const label = `${M.monthLabel(month)}${hasEntries ? `, ${plural(counts.get(month), 'lançamento', 'lançamentos')}` : ''}`;
    return `<button type="button" class="month-cell${active ? ' is-active' : ''}" data-action="pick-month" data-month="${month}" aria-pressed="${active}" aria-label="${esc(label)}">
      <span class="month-cell-name">${name}</span>${hasEntries ? '<span class="month-cell-dot" aria-hidden="true"></span>' : ''}
    </button>`;
  }).join('');
}

function renderMonthPickerHtml() {
  if (!monthPickerState) return '';
  return `<section class="sheet sheet--picker" role="dialog" aria-modal="true" aria-labelledby="month-picker-title">
    <div class="sheet-grabber" aria-hidden="true"></div>
    <header class="sheet-head">
      <div>
        <p class="eyebrow">Navegar por período</p>
        <h2 class="sheet-title" id="month-picker-title">Escolher mês</h2>
      </div>
      <button type="button" class="icon-btn" data-action="close-overlay" aria-label="Fechar">${icon('close', { size: 20 })}</button>
    </header>
    <div class="picker-scroll">
      <div class="year-stepper" role="group" aria-label="Escolher ano">
        <button type="button" class="stepper-btn" data-action="picker-year" data-delta="-1" aria-label="Ano anterior">${icon('chevron-left', { size: 20 })}</button>
        <strong class="year-value" id="picker-year-value" aria-live="polite">${monthPickerState.year}</strong>
        <button type="button" class="stepper-btn" data-action="picker-year" data-delta="1" aria-label="Próximo ano">${icon('chevron-right', { size: 20 })}</button>
      </div>
      <div class="month-grid" id="month-grid">${monthGridHtml()}</div>
      <button type="button" class="btn btn-soft btn--block picker-today" data-action="picker-current-month">Voltar para ${esc(M.monthLabel(todayMonth()))}</button>
    </div>
  </section>`;
}

function openMonthPicker() {
  if (overlayStack.length > 0) return;
  monthPickerState = {
    overlayId: 0,
    year: M.parseMonth(ui.viewMonth)?.year ?? M.parseMonth(todayMonth()).year,
    selected: ui.viewMonth,
  };
  const rec = pushOverlay({
    content: renderMonthPickerHtml(),
    rootClass: 'overlay overlay--sheet',
    dismissible: true,
    initialFocus: '.overlay--sheet .month-cell.is-active, .overlay--sheet .month-cell',
    onClose: () => {
      monthPickerState = null;
    },
  });
  if (monthPickerState) monthPickerState.overlayId = rec.id;
}

function updateMonthPickerDom() {
  if (!monthPickerState) return;
  const yearEl = document.getElementById('picker-year-value');
  const grid = document.getElementById('month-grid');
  if (yearEl) yearEl.textContent = String(monthPickerState.year);
  if (grid) grid.innerHTML = monthGridHtml();
}

function stepPickerYear(delta) {
  if (!monthPickerState) return;
  monthPickerState.year = Math.min(2100, Math.max(2000, monthPickerState.year + delta));
  updateMonthPickerDom();
}

function pickMonth(month) {
  if (!monthPickerState || !M.isValidMonth(month)) return;
  const { overlayId, year } = monthPickerState;
  const target = month;
  monthPickerState.selected = target;
  monthPickerState.year = M.parseMonth(target).year;
  updateMonthPickerDom();
  // Garante que o ano exibido ao fechar seja o do mês escolhido.
  if (year !== monthPickerState.year) updateMonthPickerDom();
  requestCloseOverlay(overlayId, { after: () => setViewMonth(target) });
}

/* ------------------------------------------------------------------ */
/* Duplicar contas fixas                                               */
/* ------------------------------------------------------------------ */

function duplicateSummaryHtml(plan, source, target) {
  if (source === target) {
    return `<p class="duplicate-note duplicate-note--warm">Escolha um mês diferente de ${esc(M.monthLabel(source))}.</p>`;
  }
  if (plan.sourceCount === 0) {
    return `<p class="duplicate-note duplicate-note--warm">Nenhuma conta mensal em ${esc(M.monthLabel(source))} para copiar.</p>`;
  }
  if (plan.createdCount === 0) {
    return `<p class="duplicate-summary"><strong>Tudo já está lá.</strong> As ${esc(plural(plan.sourceCount, 'conta', 'contas'))} de ${esc(M.monthLabel(source, { includeYear: false }).toLowerCase())} já existem em ${esc(M.monthLabel(target, { includeYear: false }).toLowerCase())}.</p>`;
  }
  const skipped = plan.skippedCount > 0
    ? `<p class="duplicate-skipped">${esc(plural(plan.skippedCount, 'conta já existe', 'contas já existem'))} no destino e ${plan.skippedCount === 1 ? 'será ignorada' : 'serão ignoradas'}.</p>`
    : '';
  return `<p class="duplicate-summary"><strong>${esc(plural(plan.createdCount, 'conta será copiada', 'contas serão copiadas'))}</strong> para ${esc(M.monthLabel(target, { includeYear: false }).toLowerCase())}.</p>${skipped}`;
}

function renderDuplicateHtml() {
  if (!duplicateState) return '';
  const { source, target } = duplicateState;
  const plan = M.planDuplicate(state.entries, source, target);
  return `<section class="sheet sheet--duplicate" role="dialog" aria-modal="true" aria-labelledby="duplicate-title">
    <div class="sheet-grabber" aria-hidden="true"></div>
    <header class="sheet-head">
      <div>
        <p class="eyebrow">Contas fixas</p>
        <h2 class="sheet-title" id="duplicate-title">Duplicar mensais</h2>
      </div>
      <button type="button" class="icon-btn" data-action="close-overlay" aria-label="Fechar">${icon('close', { size: 20 })}</button>
    </header>
    <div class="sheet-scroll">
      <p class="sheet-lead">Leve as contas de um mês para outro e ajuste só o que mudar.</p>
      <div class="duplicate-block">
        <p class="eyebrow">Copiar de</p>
        <div class="duplicate-source"><strong>${esc(M.monthLabel(source))}</strong><span>${esc(plural(plan.sourceCount, 'conta mensal', 'contas mensais'))}</span></div>
      </div>
      <div class="duplicate-block duplicate-block--target">
        <p class="eyebrow" id="dup-target-label">Para</p>
        <div class="month-stepper month-stepper--wide" role="group" aria-labelledby="dup-target-label">
          <button type="button" class="stepper-btn" data-action="duplicate-step" data-delta="-1" aria-label="Mês anterior do destino">${icon('chevron-left', { size: 20 })}</button>
          <strong class="month-stepper-value" id="duplicate-target-value" aria-live="polite">${esc(M.monthLabel(target))}</strong>
          <button type="button" class="stepper-btn" data-action="duplicate-step" data-delta="1" aria-label="Próximo mês do destino">${icon('chevron-right', { size: 20 })}</button>
        </div>
      </div>
      <div class="duplicate-preview" id="duplicate-preview" aria-live="polite">${duplicateSummaryHtml(plan, source, target)}</div>
      <p class="duplicate-hint">${icon('info', { size: 15 })}<span>As cópias entram como <strong>Pendente</strong>. Contas iguais já existentes no destino são ignoradas.</span></p>
    </div>
    <div class="sheet-footer">
      <button type="button" class="btn btn-primary btn--large btn--block" id="duplicate-confirm" data-action="confirm-duplicate"${source === target || plan.createdCount === 0 ? ' disabled' : ''}>${esc(duplicateButtonLabel(plan, source, target))}</button>
    </div>
  </section>`;
}

function duplicateButtonLabel(plan, source, target) {
  if (source === target) return 'Escolha outro mês';
  if (plan.createdCount === 0) return 'Nada para copiar';
  return `Copiar ${plural(plan.createdCount, 'conta', 'contas')}`;
}

function openDuplicate() {
  if (overlayStack.length > 0) return;
  const sourceCount = M.planDuplicate(state.entries, ui.viewMonth, ui.viewMonth).sourceCount;
  if (sourceCount === 0) {
    showToast('Não há contas mensais neste mês para duplicar.');
    return;
  }
  duplicateState = {
    overlayId: 0,
    source: ui.viewMonth,
    target: M.shiftMonth(ui.viewMonth, 1),
  };
  const rec = pushOverlay({
    content: renderDuplicateHtml(),
    rootClass: 'overlay overlay--sheet',
    dismissible: true,
    initialFocus: '[data-action="duplicate-step"][data-delta="1"]',
    onClose: () => {
      duplicateState = null;
    },
  });
  if (duplicateState) duplicateState.overlayId = rec.id;
}

function updateDuplicateDom() {
  if (!duplicateState) return;
  const { source, target } = duplicateState;
  const root = document.querySelector(`.overlay[data-overlay-id="${duplicateState.overlayId}"]`);
  if (!root) return;
  const plan = M.planDuplicate(state.entries, source, target);
  const targetValue = root.querySelector('#duplicate-target-value');
  const preview = root.querySelector('#duplicate-preview');
  const confirmButton = root.querySelector('#duplicate-confirm');
  if (targetValue) targetValue.textContent = M.monthLabel(target);
  if (preview) preview.innerHTML = duplicateSummaryHtml(plan, source, target);
  if (confirmButton) {
    confirmButton.disabled = source === target || plan.createdCount === 0;
    confirmButton.textContent = duplicateButtonLabel(plan, source, target);
  }
}

function stepDuplicateTarget(delta) {
  if (!duplicateState) return;
  duplicateState.target = M.shiftMonth(duplicateState.target, delta);
  updateDuplicateDom();
}

async function confirmDuplicate() {
  if (!duplicateState) return;
  const { source, target, overlayId } = duplicateState;
  const confirmButton = document.getElementById('duplicate-confirm');
  if (confirmButton?.disabled) return;
  if (confirmButton) confirmButton.disabled = true;

  const result = M.duplicateMonth(state.entries, source, target, { now: Date.now() });
  if (result.created === 0) {
    updateDuplicateDom();
    return;
  }
  const saved = await persistAndSet({ ...state, entries: result.entries });
  if (!saved) {
    updateDuplicateDom();
    return;
  }

  const targetLower = M.monthLabel(target, { includeYear: false }).toLowerCase();
  let message = `${plural(result.created, 'conta copiada', 'contas copiadas')} para ${targetLower}.`;
  if (result.skipped > 0) {
    message += ` ${result.skipped} ${result.skipped === 1 ? 'já existia' : 'já existiam'} e ${result.skipped === 1 ? 'foi ignorada' : 'foram ignoradas'}.`;
  }
  requestCloseOverlay(overlayId, {
    after: () => {
      navigate('mensais', { mode: 'push', month: target, filter: 'todas' });
      showToast(message);
    },
  });
}

/* ------------------------------------------------------------------ */
/* Meta mensal                                                         */
/* ------------------------------------------------------------------ */

function openGoalSheet() {
  if (overlayStack.length > 0) return;
  const goal = state.settings.monthlyGoal;
  const content = `<section class="sheet sheet--goal" role="dialog" aria-modal="true" aria-labelledby="goal-title">
    <div class="sheet-grabber" aria-hidden="true"></div>
    <header class="sheet-head">
      <div>
        <p class="eyebrow">Meta mensal</p>
        <h2 class="sheet-title" id="goal-title">${goal ? 'Ajustar meta' : 'Definir uma meta'}</h2>
      </div>
      <button type="button" class="icon-btn" data-action="close-overlay" aria-label="Fechar">${icon('close', { size: 20 })}</button>
    </header>
    <form id="goal-form" class="goal-form" novalidate autocomplete="off">
      <div class="sheet-scroll">
        <p class="sheet-lead">Qual é o teto de gastos do mês? O total lançado — mensais e diários — é comparado com esse valor.</p>
        <div class="field field--goal">
          <label class="field-label" for="goal-amount">Valor da meta</label>
          <div class="amount-field amount-field--goal">
            <span class="amount-prefix" aria-hidden="true">R$</span>
            <input class="amount-input amount-input--goal" id="goal-amount" name="goal" type="text" inputmode="numeric" autocomplete="off" placeholder="0,00" value="${esc(M.centsToInput(goal ?? 0))}" data-autofocus maxlength="15" aria-describedby="goal-error" enterkeyhint="done" />
          </div>
          <p class="field-error" id="goal-error" hidden></p>
        </div>
        <p class="goal-tip">${icon('info', { size: 15 })}<span>Você pode mudar ou remover a meta quando quiser.</span></p>
      </div>
      <div class="sheet-footer sheet-footer--stack">
        <button type="submit" class="btn btn-primary btn--large btn--block" id="goal-submit">Salvar meta</button>
        ${goal ? '<button type="button" class="btn btn-ghost btn--block" data-action="remove-goal">Remover meta</button>' : ''}
      </div>
    </form>
  </section>`;
  pushOverlay({
    content,
    rootClass: 'overlay overlay--sheet',
    dismissible: true,
    initialFocus: '#goal-amount',
  });
}

function showGoalError(message) {
  const input = document.getElementById('goal-amount');
  const error = document.getElementById('goal-error');
  if (error) {
    error.textContent = message;
    error.hidden = false;
  }
  if (input) {
    input.setAttribute('aria-invalid', 'true');
    input.focus({ preventScroll: true });
  }
}

function clearGoalError() {
  const input = document.getElementById('goal-amount');
  const error = document.getElementById('goal-error');
  if (error) {
    error.hidden = true;
    error.textContent = '';
  }
  if (input) input.removeAttribute('aria-invalid');
}

async function handleGoalSubmit() {
  const input = document.getElementById('goal-amount');
  if (!input) return;
  const cents = M.inputToCents(input.value);
  if (cents <= 0) {
    showGoalError('Informe um valor maior que zero.');
    return;
  }
  if (cents > M.MAX_AMOUNT_CENTS) {
    showGoalError('Esse valor passa do limite permitido.');
    return;
  }
  const rec = overlayStack[overlayStack.length - 1];
  if (!rec) return;
  const submitButton = document.getElementById('goal-submit');
  if (submitButton?.disabled) return;
  if (submitButton) {
    submitButton.disabled = true;
    submitButton.textContent = 'Salvando…';
  }
  const saved = await persistAndSet({
    ...state,
    settings: { ...state.settings, monthlyGoal: cents },
  });
  if (!saved) {
    const button = document.getElementById('goal-submit');
    if (button) {
      button.disabled = false;
      button.textContent = 'Salvar meta';
    }
    return;
  }
  requestCloseOverlay(rec.id, { after: () => showToast('Meta mensal atualizada.') });
}

async function removeGoal() {
  const rec = overlayStack[overlayStack.length - 1];
  if (!rec) return;
  const saved = await persistAndSet({
    ...state,
    settings: { ...state.settings, monthlyGoal: null },
  });
  if (!saved) return;
  requestCloseOverlay(rec.id, { after: () => showToast('Meta mensal removida.') });
}

/* ------------------------------------------------------------------ */
/* Backup: exportar e importar                                         */
/* ------------------------------------------------------------------ */

function backupFilename(now = Date.now()) {
  return `controle-de-gastos-backup-${M.getTodayISO(now)}.json`;
}

function downloadFile(file, filename) {
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.rel = 'noopener';
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 60000);
}

async function exportBackup() {
  const now = Date.now();
  const filename = backupFilename(now);
  let file;
  try {
    const payload = M.buildBackup(state, now);
    const json = JSON.stringify(payload, null, 2);
    file = new File([json], filename, { type: 'application/json' });
  } catch (error) {
    console.error(error);
    showToast('Não foi possível preparar o backup.', { error: true });
    return;
  }

  const markBackupDone = async () => {
    const saved = await persistAndSet(M.withBackupDone(state, Date.now()));
    if (saved) showToast('Backup exportado.');
  };

  let shared = false;
  try {
    if (typeof navigator.share === 'function'
      && typeof navigator.canShare === 'function'
      && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: 'Backup do Controle de gastos' });
        shared = true;
      } catch (error) {
        if (error?.name === 'AbortError') return; // o usuário cancelou o compartilhamento
        // Qualquer outra falha do compartilhamento cai no download comum.
      }
    }
  } catch {
    /* navigator.canShare pode lançar em alguns contextos */
  }

  if (!shared) downloadFile(file, filename);
  await markBackupDone();
}

function triggerImport() {
  if (!fileInput) {
    showToast('Não foi possível abrir o seletor de arquivos neste navegador.', { error: true });
    return;
  }
  fileInput.value = '';
  fileInput.click();
}

async function handleImportFile(event) {
  const file = event.target?.files?.[0];
  if (event.target) event.target.value = '';
  if (!file) return;
  if (file.size > 10 * 1024 * 1024) {
    showToast('Esse arquivo é grande demais para ser um backup do app.', { error: true });
    return;
  }
  let text;
  try {
    text = await file.text();
  } catch {
    showToast('Não foi possível ler o arquivo escolhido.', { error: true });
    return;
  }
  const parsed = M.parseBackup(text);
  if (!parsed.ok) {
    showToast(parsed.error, { error: true, duration: 5200 });
    return;
  }
  pendingImport = { backup: parsed.backup, overlayId: 0 };
  openImportConfirm();
}

function openImportConfirm() {
  if (!pendingImport) return;
  const { backup } = pendingImport;
  const dateText = backup.exportedAt ? M.formatDateLong(Date.parse(backup.exportedAt)) : 'data não informada';
  const detailParts = [plural(backup.entries.length, 'lançamento', 'lançamentos')];
  if (backup.settings.monthlyGoal) detailParts.push(`meta de ${M.formatBRL(backup.settings.monthlyGoal)}`);
  const content = `<div class="dialog" role="alertdialog" aria-modal="true" aria-labelledby="import-title" aria-describedby="import-desc">
    <span class="dialog-icon dialog-icon--accent" aria-hidden="true">${icon('download', { size: 24 })}</span>
    <h2 class="dialog-title" id="import-title">Importar backup?</h2>
    <p class="dialog-text" id="import-desc">Backup de ${esc(dateText)}<br><strong>${esc(detailParts.join(' · '))}</strong></p>
    <p class="dialog-warning">Isso substitui todos os dados atuais deste aparelho. Não dá para desfazer.</p>
    <div class="dialog-actions">
      <button type="button" class="btn btn-soft" data-action="close-overlay" data-autofocus>Cancelar</button>
      <button type="button" class="btn btn-primary" data-action="confirm-import">Importar</button>
    </div>
  </div>`;
  const rec = pushOverlay({
    content,
    rootClass: 'overlay overlay--center',
    dismissible: true,
    initialFocus: '[data-action="close-overlay"]',
    onClose: () => {
      pendingImport = null;
    },
  });
  if (pendingImport) pendingImport.overlayId = rec.id;
}

async function confirmImport() {
  if (!pendingImport) return;
  const button = document.querySelector('[data-action="confirm-import"]');
  if (button?.disabled) return;
  if (button) button.disabled = true;
  const { backup, overlayId } = pendingImport;
  const next = M.stateFromBackup(backup, state, Date.now());
  const saved = await persistAndSet(next);
  if (!saved) {
    const retryButton = document.querySelector('[data-action="confirm-import"]');
    if (retryButton) retryButton.disabled = false;
    return;
  }
  requestCloseOverlay(overlayId, {
    after: () => {
      navigate('inicio', { mode: 'push', month: todayMonth() });
      showToast('Backup restaurado.');
    },
  });
}

function snoozeBackupReminder() {
  run(async () => {
    const saved = await persistAndSet(M.withBackupSnoozed(state, Date.now()));
    if (saved) showToast('Lembrete adiado por 3 dias.');
  });
}

/* ------------------------------------------------------------------ */
/* Primeira execução e guia de instalação                              */
/* ------------------------------------------------------------------ */

function onboardingWelcomeInnerHtml(canInstall) {
  return `<div class="onboarding-art" aria-hidden="true">
      <span class="art-arc art-arc--one"></span>
      <span class="art-arc art-arc--two"></span>
      <span class="art-dot"></span>
      <span class="onboarding-mark">${brandMark(78)}</span>
    </div>
    <div class="onboarding-body">
      <p class="eyebrow onboarding-eyebrow">Controle de gastos</p>
      <h1 class="onboarding-title" id="onboarding-title">Seus gastos,<br><em>com mais calma.</em></h1>
      <p class="onboarding-text">Contas do mês e gastos do dia a dia em um só lugar — direto, bonito e sem planilha.</p>
      <div class="privacy-note">
        ${icon('shield-check', { size: 22 })}
        <p><strong>Tudo fica só neste aparelho.</strong><span>Sem cadastro, sem nuvem, sem sincronização. Seus dados não saem daqui.</span></p>
      </div>
    </div>
    <div class="onboarding-actions">
      <button type="button" class="btn btn-primary btn--large btn--block" data-action="onboarding-continue" data-autofocus>Começar</button>
      ${canInstall ? `<p class="onboarding-hint">${icon('share', { size: 15 })}<span>Na próxima tela, mostro como deixar o app na Tela de Início.</span></p>` : ''}
      <button type="button" class="btn btn-ghost btn--block" data-action="onboarding-skip">Agora não</button>
    </div>`;
}

function installGuideInnerHtml({ firstRun }) {
  const closeAction = firstRun ? 'onboarding-skip' : 'close-overlay';
  const doneAction = firstRun ? 'onboarding-guide-done' : 'close-overlay';
  const closeLabel = firstRun ? 'Agora não' : 'Fechar';
  return `<header class="guide-top">
      <span class="guide-badge">${icon('smartphone', { size: 15 })} Instalar no iPhone</span>
      <button type="button" class="btn btn-ghost btn--small" data-action="${closeAction}">${closeLabel}</button>
    </header>
    <div class="guide-body">
      <h1 class="guide-title" id="onboarding-title">Três toques e ele fica <em>com cara de app.</em></h1>
      <p class="guide-lead">O Safari não instala apps por conta própria. O caminho é curto:</p>
      <ol class="guide-steps">
        <li class="guide-step">
          <span class="step-num" aria-hidden="true">1</span>
          <div class="step-copy">
            <strong>Toque em Compartilhar</strong>
            <p>Na barra do Safari, é o quadrado com uma seta para cima. Em telas maiores, fica perto da barra de endereço.</p>
          </div>
          <span class="step-glyph" aria-hidden="true">${icon('share', { size: 25 })}</span>
        </li>
        <li class="guide-step">
          <span class="step-num" aria-hidden="true">2</span>
          <div class="step-copy">
            <strong>Deslize e toque em “Adicionar à Tela de Início”</strong>
            <p>Se a opção não aparecer de primeira, role a lista de ações um pouco para cima.</p>
          </div>
          <span class="step-glyph" aria-hidden="true">${icon('plus-square', { size: 25 })}</span>
        </li>
        <li class="guide-step">
          <span class="step-num" aria-hidden="true">3</span>
          <div class="step-copy">
            <strong>Toque em “Adicionar”</strong>
            <p>Pronto: o Controle abre em tela cheia e funciona sem internet, direto da Tela de Início.</p>
          </div>
          <span class="step-glyph" aria-hidden="true">${icon('check', { size: 25 })}</span>
        </li>
      </ol>
      <p class="guide-footnote">${icon('info', { size: 16 })}<span>O app instalado guarda os dados separados dos do Safari. Se você já lançou algo aqui, exporte em <strong>Ajustes → Exportar backup</strong> e importe no app instalado.</span></p>
      <p class="guide-footnote">${icon('info', { size: 16 })}<span>Você pode abrir este guia de novo em <strong>Ajustes → Instalar no iPhone</strong>.</span></p>
    </div>
    <div class="onboarding-actions">
      <button type="button" class="btn btn-primary btn--large btn--block" data-action="${doneAction}" data-autofocus>Entendi</button>
    </div>`;
}

function openOnboarding({ canInstall, startAt = 'welcome' }) {
  if (overlayStack.length > 0) return;
  const stepClass = startAt === 'guide' ? 'sheet--guide' : 'sheet--welcome';
  const inner = startAt === 'guide'
    ? installGuideInnerHtml({ firstRun: true })
    : onboardingWelcomeInnerHtml(canInstall);
  const content = `<section class="sheet sheet--full ${stepClass} onboarding" role="dialog" aria-modal="true" aria-labelledby="onboarding-title">${inner}</section>`;
  onboarding = { canInstall, step: startAt, guideConfirmed: false, recId: 0 };
  const rec = pushOverlay({
    content,
    rootClass: 'overlay overlay--full',
    dismissible: false,
    initialFocus: '[data-autofocus]',
    onClose: () => {
      const session = onboarding;
      onboarding = null;
      if (!session) return;
      saveSettingsSilently({
        welcomeSeen: true,
        ...(session.canInstall && session.guideConfirmed ? { installGuideSeen: true } : {}),
      });
    },
  });
  if (onboarding) onboarding.recId = rec.id;
}

function onboardingContinue() {
  if (!onboarding) return;
  if (!onboarding.canInstall) {
    onboarding.guideConfirmed = true;
    requestCloseOverlay(onboarding.recId);
    return;
  }
  onboarding.step = 'guide';
  onboarding.guideConfirmed = false;
  saveSettingsSilently({ welcomeSeen: true });
  const overlay = document.querySelector(`.overlay[data-overlay-id="${onboarding.recId}"]`);
  const sheet = overlay?.querySelector('.sheet');
  if (!sheet) return;
  sheet.classList.remove('sheet--welcome');
  sheet.classList.add('sheet--guide');
  sheet.innerHTML = installGuideInnerHtml({ firstRun: true });
  sheet.scrollTop = 0;
  const target = sheet.querySelector('[data-autofocus]');
  if (target) {
    try {
      target.focus({ preventScroll: true });
    } catch {
      target.focus();
    }
  }
}

function onboardingSkip() {
  if (!onboarding) return;
  requestCloseOverlay(onboarding.recId);
}

function onboardingGuideDone() {
  if (!onboarding) return;
  onboarding.guideConfirmed = true;
  requestCloseOverlay(onboarding.recId);
}

function openInstallGuideFromSettings() {
  if (overlayStack.length > 0) return;
  const content = `<section class="sheet sheet--full sheet--guide onboarding" role="dialog" aria-modal="true" aria-labelledby="onboarding-title">${installGuideInnerHtml({ firstRun: false })}</section>`;
  pushOverlay({
    content,
    rootClass: 'overlay overlay--full',
    dismissible: true,
    initialFocus: '[data-autofocus]',
    onClose: () => {
      saveSettingsSilently({ welcomeSeen: true, installGuideSeen: true });
    },
  });
}

function maybeShowOnboarding() {
  if (overlayStack.length > 0) return;
  const canInstall = IOS_SAFARI;
  if (!state.settings.welcomeSeen) {
    openOnboarding({ canInstall, startAt: 'welcome' });
    return;
  }
  if (canInstall && !state.settings.installGuideSeen) {
    openOnboarding({ canInstall: true, startAt: 'guide' });
  }
}

/* ------------------------------------------------------------------ */
/* Ações rápidas                                                       */
/* ------------------------------------------------------------------ */

async function toggleStatus(id) {
  const entry = state.entries.find((item) => item.id === id && item.type === 'mensal');
  if (!entry) return;
  const nextStatus = entry.status === 'pago' ? 'pendente' : 'pago';
  const nextEntries = M.setEntryStatus(state.entries, id, nextStatus, Date.now());
  const saved = await persistAndSet({ ...state, entries: nextEntries });
  if (saved) showToast(nextStatus === 'pago' ? 'Conta marcada como paga.' : 'Conta marcada como pendente.');
}

async function setTheme(theme) {
  if (!M.themeFor(theme) || state.settings.theme === theme) return;
  await persistAndSet({ ...state, settings: { ...state.settings, theme } });
}

function askDelete(entryId) {
  const entry = state.entries.find((item) => item.id === entryId);
  if (!entry) return;
  const category = categoryOf(entry);
  const content = `<div class="dialog" role="alertdialog" aria-modal="true" aria-labelledby="delete-title" aria-describedby="delete-desc">
    <span class="dialog-icon dialog-icon--danger" aria-hidden="true">${icon('trash', { size: 23 })}</span>
    <h2 class="dialog-title" id="delete-title">Excluir lançamento?</h2>
    <p class="dialog-text" id="delete-desc"><strong>${esc(category.label)}</strong> · ${esc(M.formatBRL(entry.amount))}<br>Essa ação não pode ser desfeita.</p>
    <div class="dialog-actions">
      <button type="button" class="btn btn-soft" data-action="close-overlay" data-autofocus>Cancelar</button>
      <button type="button" class="btn btn-danger" data-action="confirm-delete" data-id="${esc(entry.id)}">Excluir</button>
    </div>
  </div>`;
  pushOverlay({
    content,
    rootClass: 'overlay overlay--center',
    dismissible: true,
    initialFocus: '[data-action="close-overlay"]',
  });
}

async function confirmDelete(entryId) {
  const button = document.querySelector('[data-action="confirm-delete"]');
  if (button?.disabled) return;
  if (button) button.disabled = true;
  const saved = await persistAndSet({ ...state, entries: M.deleteEntry(state.entries, entryId) });
  if (!saved) {
    const retryButton = document.querySelector('[data-action="confirm-delete"]');
    if (retryButton) retryButton.disabled = false;
    return;
  }
  dismissAllOverlays();
  showToast('Lançamento excluído.');
}

/* ------------------------------------------------------------------ */
/* Eventos delegados                                                   */
/* ------------------------------------------------------------------ */

function handleDocumentClick(event) {
  const target = event.target instanceof Element ? event.target : null;
  if (!target) return;

  // Tocar na aba (ou na marca) já ativa: volta ao topo suavemente.
  const anchor = target.closest('a');
  if (anchor && anchor.getAttribute('href') === location.hash) {
    event.preventDefault();
    window.scrollTo({ top: 0, behavior: REDUCED_MOTION.matches ? 'auto' : 'smooth' });
    return;
  }

  const trigger = target.closest('[data-action]');
  if (!trigger) return;
  const action = trigger.dataset.action;

  switch (action) {
    case 'month-step':
      run(() => setViewMonth(M.shiftMonth(ui.viewMonth, Number(trigger.dataset.delta) || 0)));
      break;
    case 'open-month-picker':
      run(openMonthPicker);
      break;
    case 'picker-year':
      stepPickerYear(Number(trigger.dataset.delta) || 0);
      break;
    case 'pick-month':
      pickMonth(trigger.dataset.month);
      break;
    case 'picker-current-month':
      pickMonth(todayMonth());
      break;
    case 'new-entry':
      run(() => openEntryForm(null, {
        type: trigger.dataset.type || (ui.path === 'mensais' ? 'mensal' : 'diario'),
      }));
      break;
    case 'edit-entry': {
      const entry = state.entries.find((item) => item.id === trigger.dataset.id);
      if (entry) run(() => openEntryForm(entry));
      break;
    }
    case 'toggle-status':
      run(() => toggleStatus(trigger.dataset.id));
      break;
    case 'open-pending':
      navigate('mensais', { mode: 'push', month: ui.viewMonth, filter: 'pendentes' });
      break;
    case 'set-monthly-filter':
      setMonthlyFilter(trigger.dataset.filter);
      break;
    case 'open-duplicate':
      run(openDuplicate);
      break;
    case 'duplicate-step':
      stepDuplicateTarget(Number(trigger.dataset.delta) || 0);
      break;
    case 'confirm-duplicate':
      run(confirmDuplicate);
      break;
    case 'edit-goal':
      run(openGoalSheet);
      break;
    case 'remove-goal':
      run(removeGoal);
      break;
    case 'export-backup':
      run(exportBackup);
      break;
    case 'import-backup':
      triggerImport();
      break;
    case 'snooze-backup':
      snoozeBackupReminder();
      break;
    case 'set-theme':
      run(() => setTheme(trigger.dataset.theme));
      break;
    case 'open-install-guide':
      run(openInstallGuideFromSettings);
      break;
    case 'form-type':
      setFormType(trigger.dataset.type);
      break;
    case 'form-category':
      if (activeForm) {
        activeForm.draft.category = trigger.dataset.category;
        document.querySelectorAll('#category-grid .category-option').forEach((button) => {
          const active = button.dataset.category === activeForm.draft.category;
          button.classList.toggle('is-active', active);
          button.setAttribute('aria-pressed', String(active));
        });
        clearFormError('category');
      }
      break;
    case 'form-payment':
      if (activeForm) {
        activeForm.draft.payment = trigger.dataset.payment;
        document.querySelectorAll('#payment-grid .choice-chip').forEach((button) => {
          const active = button.dataset.payment === activeForm.draft.payment;
          button.classList.toggle('is-active', active);
          button.setAttribute('aria-pressed', String(active));
        });
        clearFormError('payment');
      }
      break;
    case 'form-status':
      if (activeForm) {
        activeForm.draft.status = trigger.dataset.status;
        document.querySelectorAll('#status-control .seg-btn').forEach((button) => {
          const active = button.dataset.status === activeForm.draft.status;
          button.classList.toggle('is-active', active);
          button.setAttribute('aria-pressed', String(active));
        });
        clearFormError('status');
      }
      break;
    case 'form-month-step':
      if (activeForm) {
        activeForm.draft.month = M.shiftMonth(activeForm.draft.month, Number(trigger.dataset.delta) || 0);
        activeForm.draft.date = defaultDateForMonth(activeForm.draft.month);
        const valueEl = document.getElementById('form-month-value');
        if (valueEl) valueEl.textContent = M.monthLabel(activeForm.draft.month);
        clearFormError('date');
      }
      break;
    case 'ask-delete':
      askDelete(trigger.dataset.id);
      break;
    case 'confirm-delete':
      run(() => confirmDelete(trigger.dataset.id));
      break;
    case 'confirm-import':
      run(confirmImport);
      break;
    case 'onboarding-continue':
      onboardingContinue();
      break;
    case 'onboarding-skip':
      onboardingSkip();
      break;
    case 'onboarding-guide-done':
      onboardingGuideDone();
      break;
    case 'close-overlay':
      requestCloseOverlay();
      break;
    case 'overlay-backdrop': {
      const id = Number(trigger.dataset.overlayId);
      const rec = overlayStack.find((item) => item.id === id);
      if (rec?.dismissible) requestCloseOverlay(id);
      break;
    }
    default:
      break;
  }
}

function handleDocumentInput(event) {
  const target = event.target;
  if (!(target instanceof HTMLElement)) return;
  if (target.id === 'entry-amount') {
    if (!activeForm) return;
    const cents = M.inputToCents(target.value);
    target.value = M.centsToInput(cents);
    activeForm.draft.amount = cents;
    clearFormError('amount');
  } else if (target.id === 'goal-amount') {
    const cents = M.inputToCents(target.value);
    target.value = M.centsToInput(cents);
    clearGoalError();
  } else if (target.id === 'entry-date') {
    if (activeForm) {
      activeForm.draft.date = target.value;
      clearFormError('date');
    }
  } else if (target.id === 'entry-description') {
    if (activeForm) {
      activeForm.draft.description = target.value;
      clearFormError('description');
    }
  }
}

function handleDocumentChange(event) {
  const target = event.target;
  if (target instanceof HTMLElement && target.id === 'entry-date' && activeForm) {
    activeForm.draft.date = target.value;
    clearFormError('date');
  }
}

function handleDocumentSubmit(event) {
  if (!(event.target instanceof HTMLElement)) return;
  if (event.target.id === 'entry-form') {
    event.preventDefault();
    run(handleEntrySubmit);
  } else if (event.target.id === 'goal-form') {
    event.preventDefault();
    run(handleGoalSubmit);
  }
}

function handleDocumentKeydown(event) {
  const top = overlayStack[overlayStack.length - 1];
  if (!top) return;
  if (event.key === 'Escape') {
    if (top.dismissible) {
      event.preventDefault();
      requestCloseOverlay(top.id);
    }
    return;
  }
  if (event.key !== 'Tab') return;
  const focusables = [...top.el.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')]
    .filter((element) => element.getClientRects().length > 0);
  if (focusables.length === 0) {
    event.preventDefault();
    return;
  }
  const first = focusables[0];
  const last = focusables[focusables.length - 1];
  const active = document.activeElement;
  if (event.shiftKey) {
    if (active === first || !top.el.contains(active)) {
      event.preventDefault();
      last.focus();
    }
  } else if (active === last || !top.el.contains(active)) {
    event.preventDefault();
    first.focus();
  }
}

/* ------------------------------------------------------------------ */
/* Service worker e inicialização                                      */
/* ------------------------------------------------------------------ */

function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  const secure = location.protocol === 'https:' || ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
  if (!secure) return;
  const register = () => {
    navigator.serviceWorker.register('./sw.js', { scope: './', updateViaCache: 'none' }).catch((error) => {
      console.warn('Service worker não registrado:', error);
    });
  };
  if (document.readyState === 'complete') register();
  else window.addEventListener('load', register, { once: true });
}

async function boot() {
  if (brandMarkEl) brandMarkEl.innerHTML = brandMark(30);

  document.addEventListener('click', handleDocumentClick);
  document.addEventListener('input', handleDocumentInput);
  document.addEventListener('change', handleDocumentChange);
  document.addEventListener('submit', handleDocumentSubmit);
  document.addEventListener('keydown', handleDocumentKeydown);
  window.addEventListener('popstate', (event) => {
    syncOverlaysFromHistory(event.state?.overlay ?? null);
    syncRouteFromLocation();
  });
  window.addEventListener('hashchange', () => syncRouteFromLocation());
  if (fileInput) fileInput.addEventListener('change', (event) => run(() => handleImportFile(event)));

  try {
    ui.storageMode = await storage.initStorage();
  } catch (error) {
    console.error(error);
  }

  let loaded = null;
  try {
    loaded = await storage.loadState(Date.now());
  } catch (error) {
    console.error(error);
  }

  if (loaded) {
    state = loaded;
  } else {
    state = M.createDefaultState(Date.now());
    try {
      await storage.saveState(state);
      ui.storageMode = storage.getStorageMode();
    } catch (error) {
      console.error(error);
    }
  }

  applyTheme();
  try {
    // Qualquer marca de overlay no histórico é de uma sessão anterior.
    history.replaceState({ ...(history.state || {}), overlay: null }, '', location.href);
  } catch {
    /* histórico indisponível em alguns contextos */
  }

  syncRouteFromLocation({ initial: true });
  storage.requestPersistentStorage();
  registerServiceWorker();

  // Deixa a primeira tela pintar antes de abrir boas-vindas/guia.
  window.setTimeout(() => {
    try {
      maybeShowOnboarding();
    } catch (error) {
      handleUnexpectedError(error);
    }
  }, 420);
}

boot().catch((error) => {
  console.error(error);
  showToast('Não foi possível carregar o app. Recarregue a página.', { error: true, duration: 6000 });
  try {
    applyTheme();
    syncRouteFromLocation({ initial: true });
  } catch {
    /* última tentativa */
  }
});

