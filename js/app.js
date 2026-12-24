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

const PATHS = ['inicio', 'mensais', 'diarios', 'comparar', 'ajustes'];
const ROUTE_TITLES = {
  inicio: 'Início',
  mensais: 'Mensais',
  diarios: 'Diários',
  comparar: 'Comparar',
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
  compareA: M.shiftMonth(M.getCurrentMonth(), -1),
  filters: {
    mensais: M.normalizeEntryFilters(),
    diarios: M.normalizeEntryFilters(),
  },
  tools: {
    mensais: { search: false, filters: false },
    diarios: { search: false, filters: false },
  },
};

let activeForm = null;
let monthPickerState = null;
let comparePickerState = null;
let duplicateState = null;
let pendingImport = null;
let onboarding = null;
let recurringManager = null;
let recurrenceEditor = null;
let quickManager = null;
let quickEditor = null;
let incomeEditor = null;
let summaryImageState = null;
let imageExportBusy = false;
let toastAction = null;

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
  toastAction = null;
  toastEl.classList.remove('is-visible', 'toast--action');
  toastEl.innerHTML = '';
}

function showToast(message, { error = false, duration = null, action = null } = {}) {
  if (!toastEl) return;
  window.clearTimeout(toastTimer);
  toastAction = action?.onClick ?? null;
  toastEl.innerHTML = `<span class="toast-message">${esc(message)}</span>${action ? `<button type="button" class="toast-action-btn" data-action="toast-action">${esc(action.label)}</button>` : ''}`;
  toastEl.classList.toggle('toast--error', error);
  toastEl.classList.toggle('toast--action', Boolean(action));
  toastEl.setAttribute('role', error ? 'alert' : 'status');
  toastEl.classList.add('is-visible');
  const ms = duration ?? (action ? 5200 : error ? 4800 : 2700);
  toastTimer = window.setTimeout(() => {
    toastAction = null;
    toastEl.classList.remove('is-visible', 'toast--action');
  }, ms);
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

function overlayFocusFallback(previousFocus) {
  if (!(previousFocus instanceof HTMLElement)) {
    return document.querySelector('.nav-action[data-action="new-entry"]') ?? document.querySelector('main button, main a');
  }
  const action = previousFocus.dataset?.action;
  if (!action) return document.querySelector('.nav-action[data-action="new-entry"]') ?? document.querySelector('main button, main a');
  const candidates = [...document.querySelectorAll(`[data-action="${action}"]`)];
  const id = previousFocus.dataset.id ?? '';
  const list = previousFocus.dataset.list ?? '';
  return candidates.find((element) => (element.dataset.id ?? '') === id && (element.dataset.list ?? '') === list)
    ?? document.querySelector('.nav-action[data-action="new-entry"]')
    ?? document.querySelector('main button, main a');
}

function finishOverlayRemoval(rec) {
  rec.el.remove();
  if (overlayStack.length === 0) unlockBodyScroll();
  let focusTarget = rec.previousFocus && rec.previousFocus.isConnected ? rec.previousFocus : null;
  if (!focusTarget && overlayStack.length === 0) focusTarget = overlayFocusFallback(rec.previousFocus);
  if (focusTarget) {
    try {
      focusTarget.focus({ preventScroll: true });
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
  const compareA = path === 'comparar' && M.isValidMonth(params.get('a')) ? params.get('a') : null;
  return { path, month, filter, compareA };
}

function buildHash(path, month = ui.viewMonth, filter = 'todas', compareA = null) {
  if (path === 'ajustes') return '#/ajustes';
  if (path === 'mensais') {
    const base = `#/mensais/${month}`;
    return filter && filter !== 'todas' ? `${base}?filtro=${filter}` : base;
  }
  if (path === 'comparar') {
    const base = `#/comparar/${month}`;
    if (M.isValidMonth(compareA) && compareA !== M.shiftMonth(month, -1)) return `${base}?a=${compareA}`;
    return base;
  }
  return `#/${path}/${month}`;
}

function hrefFor(path, month = ui.viewMonth, filter = 'todas', compareA = null) {
  return buildHash(path, month, filter, compareA);
}

/** Materializa contas recorrentes ativas para os meses informados, sem duplicar. */
function materializeState(part, months, now = Date.now()) {
  const unique = (months ?? []).filter((month) => M.isValidMonth(month));
  if (unique.length === 0) return part;
  const result = M.materializeForMonths(part.entries, part.recurrences ?? [], unique, { now });
  if (result.created === 0) return part;
  return { ...part, entries: result.entries };
}

/** Salva e materializa se houver contas recorrentes novas para estes meses. */
async function ensureRecurrences(months, { renderNow = false } = {}) {
  const next = materializeState(state, months);
  if (next === state) return true;
  return persistAndSet(next, { renderNow });
}

function syncRouteFromLocation({ initial = false } = {}) {
  const parsed = parseHash(location.hash);
  const month = parsed.month ?? (parsed.path === 'comparar' ? todayMonth() : (ui.viewMonth ?? todayMonth()));
  const { path, filter } = parsed;
  const compareA = path === 'comparar' ? (parsed.compareA ?? M.shiftMonth(month, -1)) : ui.compareA;
  const canonical = buildHash(path, month, filter, path === 'comparar' ? compareA : null);
  if (location.hash !== canonical) {
    history.replaceState({ ...(history.state || {}), overlay: overlayStack.length ? overlayStack[overlayStack.length - 1].id : null }, '', canonical);
  }
  const key = `${path}|${month}|${filter}${path === 'comparar' ? `|${compareA}` : ''}`;
  if (key === ui.routeKey) return;
  ui.path = path;
  ui.viewMonth = month;
  ui.monthlyFilter = filter;
  if (path === 'comparar') ui.compareA = compareA;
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
async function setViewMonth(month, { scrollTop = true } = {}) {
  if (!M.isValidMonth(month)) return;
  const next = materializeState(state, [todayMonth(), month]);
  if (next !== state) {
    const saved = await persistAndSet(next, { renderNow: false });
    if (!saved) return;
  }
  ui.viewMonth = month;
  if (ui.path !== 'ajustes') {
    const filter = ui.path === 'mensais' ? ui.monthlyFilter : 'todas';
    ui.routeKey = `${ui.path}|${month}|${filter}${ui.path === 'comparar' ? `|${ui.compareA}` : ''}`;
    history.replaceState({ ...(history.state || {}), overlay: null }, '', buildHash(ui.path, month, filter, ui.path === 'comparar' ? ui.compareA : null));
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

/** Atualiza a dupla de meses do Comparar e mantém a rota canônica. */
async function applyCompareMonths(side, month) {
  if ((side !== 'a' && side !== 'b') || !M.isValidMonth(month)) return;
  const a = side === 'a' ? month : ui.compareA;
  const b = side === 'b' ? month : ui.viewMonth;
  const next = materializeState(state, [todayMonth(), a, b]);
  if (next !== state) {
    const saved = await persistAndSet(next, { renderNow: false });
    if (!saved) return;
  }
  ui.path = 'comparar';
  ui.compareA = a;
  ui.viewMonth = b;
  ui.monthlyFilter = 'todas';
  ui.routeKey = `comparar|${b}|todas|${a}`;
  history.replaceState({ ...(history.state || {}), overlay: null }, '', buildHash('comparar', b, 'todas', a));
  render({ scrollTop: false });
}

/* ------------------------------------------------------------------ */
/* Chrome: topo, navegação e renderização                              */
/* ------------------------------------------------------------------ */

function renderTopbar() {
  if (brandLink) brandLink.setAttribute('href', hrefFor('inicio'));
}

function navHref(path) {
  if (path === 'comparar') {
    return ui.path === 'comparar'
      ? hrefFor('comparar', ui.viewMonth, 'todas', ui.compareA)
      : hrefFor('comparar', todayMonth(), 'todas', null);
  }
  return hrefFor(path);
}

function renderNav() {
  const item = (path, label, iconName) => {
    const active = ui.path === path;
    return `<a class="nav-item${active ? ' is-active' : ''}" href="${navHref(path)}" data-nav="${path}"${active ? ' aria-current="page"' : ''}>
      <span class="nav-icon">${icon(iconName, { size: 22 })}</span>
      <span class="nav-label">${label}</span>
    </a>`;
  };
  navEl.innerHTML = [
    item('inicio', 'Início', 'home'),
    item('mensais', 'Mensais', 'calendar'),
    item('diarios', 'Diários', 'sun'),
    item('comparar', 'Comparar', 'chart'),
    item('ajustes', 'Ajustes', 'sliders'),
    `<button type="button" class="fab-launch nav-action" data-action="new-entry" aria-label="Lançar novo gasto">
      <span class="fab" aria-hidden="true">${icon('plus', { size: 24 })}</span>
      <span class="nav-label">Lançar</span>
    </button>`,
  ].join('');
}

function render({ scrollTop = false } = {}) {
  let html;
  if (ui.path === 'mensais') html = renderMensais();
  else if (ui.path === 'diarios') html = renderDiarios();
  else if (ui.path === 'comparar') html = renderComparar();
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

function entryDueInfo(entry, todayISO = M.getTodayISO()) {
  const info = M.dueInfo(entry, todayISO);
  if (!info) return null;
  const active = M.isDueAlertActive(info, state.settings.dueAlertsEnabled);
  return { ...info, active };
}

function dueTagHtml(due) {
  if (!due) return '';
  return `<span class="entry-tag entry-tag--due${due.active ? ' is-warm' : ''}">${due.active ? icon('clock', { size: 12 }) : ''}<span>${esc(due.label)}</span></span>`;
}

function repeatTagHtml() {
  return `<span class="entry-tag entry-tag--repeat">${icon('repeat', { size: 12 })}<span>todo mês</span></span>`;
}

/**
 * Linha de lançamento — o mesmo componente em todas as telas.
 * O botão transparente cobre a linha (abre edição); o chip de status fica por cima e alterna Pago/Pendente.
 */
function entryRow(entry, { showMonth = false, todayISO = M.getTodayISO() } = {}) {
  const category = categoryOf(entry);
  const payment = paymentLabelOf(entry);
  const amount = M.formatBRL(entry.amount);
  const meta = entry.description ? `${entry.description} · ${payment}` : payment;
  const due = entry.type === 'mensal' ? entryDueInfo(entry, todayISO) : null;
  const isMonthly = entry.type === 'mensal';
  const statusLabel = entry.status === 'pago' ? 'Pago' : 'Pendente';
  const toggleLabel = entry.status === 'pago'
    ? `${category.label} está paga. Marcar como pendente`
    : `${category.label} está pendente. Marcar como paga`;
  const tags = [];
  if (due && due.hasDue) tags.push(dueTagHtml(due));
  if (entry.recurrenceId) tags.push(repeatTagHtml());
  if (showMonth) tags.push(`<span class="entry-tag entry-tag--month">${esc(M.monthLabel(M.monthOf(entry), { includeYear: false }))}</span>`);
  const editLabel = `Editar ${category.label}: ${amount}${entry.description ? `, ${entry.description}` : ''}${due && due.hasDue ? `, ${due.label}` : ''}${entry.recurrenceId ? ', todo mês' : ''}`;

  return `<div class="entry entry--${entry.type}${due?.active ? ' is-alert' : ''}">
    <button type="button" class="entry-hit" data-action="edit-entry" data-id="${esc(entry.id)}" aria-label="${esc(editLabel)}"></button>
    <span class="entry-icon tone--${entry.type}" aria-hidden="true">${icon(category.icon, { size: 21 })}</span>
    <span class="entry-copy" aria-hidden="true">
      <span class="entry-title">${esc(category.label)}</span>
      <span class="entry-meta">${esc(meta)}</span>
      ${tags.length ? `<span class="entry-tags">${tags.join('')}</span>` : ''}
    </span>
    <span class="entry-side">
      <span class="entry-amount" aria-hidden="true">${esc(amount)}</span>
      ${isMonthly ? `<button type="button" class="entry-status entry-status--${entry.status}" data-action="toggle-status" data-id="${esc(entry.id)}" aria-label="${esc(toggleLabel)}">${icon(entry.status === 'pago' ? 'check' : 'clock', { size: 13 })}<span>${statusLabel}</span></button>` : ''}
    </span>
  </div>`;
}

function payRow(entry, todayISO = M.getTodayISO()) {
  const category = categoryOf(entry);
  const due = entryDueInfo(entry, todayISO);
  const active = Boolean(due?.active);
  const metaParts = [];
  if (entry.description) metaParts.push(entry.description);
  metaParts.push(paymentLabelOf(entry));
  const tags = [dueTagHtml(due)];
  if (entry.recurrenceId) tags.push(repeatTagHtml());
  if (entry.month !== ui.viewMonth) tags.push(`<span class="entry-tag entry-tag--month">${esc(M.monthLabel(entry.month, { includeYear: false }))}</span>`);
  const label = `Editar ${category.label}: ${M.formatBRL(entry.amount)}${entry.description ? `, ${entry.description}` : ''}${due ? `, ${due.label}` : ''}`;
  return `<div class="pay-row${active ? ' is-alert' : ''}">
    <button type="button" class="pay-check" data-action="pay-entry" data-id="${esc(entry.id)}" aria-label="${esc(`Marcar ${category.label} de ${M.monthLabel(entry.month)} como paga`)}">${icon('check', { size: 20 })}</button>
    <button type="button" class="pay-body" data-action="edit-entry" data-id="${esc(entry.id)}" aria-label="${esc(label)}">
      <span class="pay-title">${esc(category.label)}</span>
      <span class="pay-meta">${esc(metaParts.join(' · '))}</span>
      <span class="pay-tags">${tags.join('')}</span>
    </button>
    <span class="pay-side" aria-hidden="true">${esc(M.formatBRL(entry.amount))}</span>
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
  const todayISO = M.getTodayISO();
  const pending = M.pendingToPay(state.entries, month, todayISO);
  if (pending.count > 0) {
    const captionParts = [plural(pending.count, 'conta em aberto', 'contas em aberto')];
    if (pending.overdueCount > 0) captionParts.push(plural(pending.overdueCount, 'atrasada', 'atrasadas'));
    const alertsActive = state.settings.dueAlertsEnabled && pending.alertCount > 0;
    if (alertsActive && pending.alertCount > pending.overdueCount) {
      captionParts.push(plural(pending.alertCount - pending.overdueCount, 'no período de aviso', 'no período de aviso'));
    }
    pendingHtml = `<section class="section pay-section" aria-labelledby="pay-heading">
      <div class="section-head">
        <div>
          <h2 class="section-title" id="pay-heading">Para pagar</h2>
          <p class="section-sub">${esc(captionParts.join(' · '))}</p>
        </div>
        <span class="section-meta section-meta--amount">${esc(M.formatBRL(pending.total))}</span>
      </div>
      <div class="pay-card">${pending.items.map(({ entry }) => payRow(entry, todayISO)).join('')}</div>
    </section>`;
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

function listToolsHtml(kind) {
  const filters = ui.filters[kind];
  const tools = ui.tools[kind];
  const showSearch = tools.search || filters.query.trim() !== '';
  const activeCount = (filters.payment !== 'todos' ? 1 : 0) + (filters.category !== 'todas' ? 1 : 0);
  const anyActive = M.hasActiveEntryFilters(filters);
  const categories = kind === 'mensais' ? M.MONTHLY_CATEGORIES : M.DAILY_CATEGORIES;
  const listLabel = kind === 'mensais' ? 'contas mensais' : 'gastos diários';
  return `<div class="list-tools-wrap">
    <div class="list-tools">
      <button type="button" class="tool-btn${showSearch ? ' is-active' : ''}" data-action="toggle-list-search" data-list="${kind}" aria-expanded="${showSearch}">${icon('search', { size: 16 })}<span>Buscar</span></button>
      <button type="button" class="tool-btn${tools.filters ? ' is-active' : ''}" data-action="toggle-list-filters" data-list="${kind}" aria-expanded="${tools.filters}">${icon('filter', { size: 16 })}<span>Filtros</span>${activeCount ? `<span class="tool-badge">${activeCount}</span>` : ''}</button>
      <button type="button" class="tool-clear" id="list-clear-${kind}" data-action="clear-list-filters" data-list="${kind}"${anyActive ? '' : ' hidden'}>Limpar</button>
    </div>
    ${showSearch ? `<div class="search-field">
      <span class="search-icon" aria-hidden="true">${icon('search', { size: 17 })}</span>
      <input class="search-input" id="list-search-${kind}" data-list-search="${kind}" type="search" inputmode="search" enterkeyhint="search" placeholder="Buscar por descrição ou categoria" value="${esc(filters.query)}" aria-label="Buscar em ${listLabel}" autocomplete="off" maxlength="80">
      <button type="button" class="search-clear" data-action="clear-list-search" data-list="${kind}" aria-label="Limpar busca"${filters.query.trim() ? '' : ' hidden'}>${icon('close', { size: 15 })}</button>
    </div>` : ''}
    ${tools.filters ? `<div class="filter-panel">
      <label class="filter-field" for="list-filter-payment-${kind}"><span>Forma de pagamento</span><select class="input select" id="list-filter-payment-${kind}" data-list-payment="${kind}">
        <option value="todos"${filters.payment === 'todos' ? ' selected' : ''}>Todas</option>
        ${M.PAYMENT_METHODS.map((payment) => `<option value="${payment.id}"${filters.payment === payment.id ? ' selected' : ''}>${esc(payment.label)}</option>`).join('')}
      </select></label>
      <label class="filter-field" for="list-filter-category-${kind}"><span>Categoria</span><select class="input select" id="list-filter-category-${kind}" data-list-category="${kind}">
        <option value="todas"${filters.category === 'todas' ? ' selected' : ''}>Todas</option>
        ${categories.map((category) => `<option value="${category.id}"${filters.category === category.id ? ' selected' : ''}>${esc(category.label)}</option>`).join('')}
      </select></label>
    </div>` : ''}
  </div>`;
}

function filteredMensaisData() {
  const base = M.monthlyList(state.entries, ui.viewMonth, ui.monthlyFilter);
  const filters = ui.filters.mensais;
  const hasFilters = M.hasActiveEntryFilters(filters);
  const entries = hasFilters ? M.filterEntries(base.entries, filters) : base.entries;
  return {
    base,
    entries,
    hasFilters,
    total: entries.reduce((sum, entry) => sum + entry.amount, 0),
  };
}

function filterEmptyHtml(kind) {
  return `<div class="empty empty--compact empty--filter" role="status">
    <span class="empty-icon" aria-hidden="true">${icon('search', { size: 26 })}</span>
    <p class="empty-title">Nenhum lançamento encontrado.</p>
    <p class="empty-text">Tente outro termo ou limpe os filtros.</p>
    <button type="button" class="btn btn-soft btn--small" data-action="clear-list-filters" data-list="${kind}">Limpar filtros</button>
  </div>`;
}

function renderMensaisResultsHtml() {
  const month = ui.viewMonth;
  const monthFull = M.monthLabel(month);
  const monthLower = M.monthLabel(month, { includeYear: false }).toLowerCase();
  const year = M.parseMonth(month)?.year ?? '';
  const data = filteredMensaisData();
  const { base, entries, hasFilters } = data;

  if (base.counts.todas === 0) {
    return `<div class="empty">
      <span class="empty-icon" aria-hidden="true">${icon('calendar', { size: 28 })}</span>
      <p class="empty-title">Sem contas fixas em ${esc(monthLower)}.</p>
      <p class="empty-text">Água, luz, internet, aluguel… deixe cada conta do mês anotada em um só lugar.</p>
      <button type="button" class="btn btn-primary" data-action="new-entry" data-type="mensal">${icon('plus', { size: 18 })} Lançar conta mensal</button>
    </div>`;
  }
  if (entries.length === 0) {
    if (hasFilters && base.entries.length > 0) return filterEmptyHtml('mensais');
    const isPaidFilter = ui.monthlyFilter === 'pagas';
    return `<div class="empty empty--compact">
      <span class="empty-icon" aria-hidden="true">${icon(isPaidFilter ? 'check' : 'clock', { size: 26 })}</span>
      <p class="empty-title">${isPaidFilter ? `Nenhuma conta paga em ${esc(monthLower)}.` : `Nenhuma conta pendente em ${esc(monthLower)}.`}</p>
      <p class="empty-text">${isPaidFilter ? 'Quando você marcar uma conta como paga, ela aparece aqui.' : 'Tudo em dia por aqui.'}</p>
      <button type="button" class="btn btn-soft btn--small" data-action="set-monthly-filter" data-filter="todas">Ver todas</button>
    </div>`;
  }

  let baseSubtitle;
  if (ui.monthlyFilter === 'pagas') baseSubtitle = plural(base.counts.pagas, 'conta paga', 'contas pagas');
  else if (ui.monthlyFilter === 'pendentes') baseSubtitle = plural(base.counts.pendentes, 'conta pendente', 'contas pendentes');
  else baseSubtitle = `${plural(base.counts.todas, 'conta', 'contas')} · ${base.counts.pagas} ${base.counts.pagas === 1 ? 'paga' : 'pagas'}`;
  const subtitle = hasFilters
    ? `Mostrando ${entries.length} de ${base.entries.length} contas`
    : baseSubtitle;

  return `<section class="period-group" aria-label="${esc(monthFull)}">
    <div class="period-head">
      <div class="period-copy">
        <h2 class="period-title">${esc(M.monthLabel(month, { includeYear: false }))}<span class="period-year"> ${esc(year)}</span></h2>
        <p class="period-meta">${esc(subtitle)}</p>
      </div>
      <strong class="period-total">${esc(M.formatBRL(data.total))}</strong>
    </div>
    <div class="entry-list">${entries.map((entry) => entryRow(entry)).join('')}</div>
  </section>`;
}

function renderMensais() {
  const month = ui.viewMonth;
  const base = M.monthlyList(state.entries, month, ui.monthlyFilter);
  const filters = M.MONTHLY_FILTERS.map((filter) => `<button type="button" class="seg-btn${ui.monthlyFilter === filter.id ? ' is-active' : ''}" data-action="set-monthly-filter" data-filter="${filter.id}" aria-pressed="${ui.monthlyFilter === filter.id}">${filter.label}<span class="seg-count">${base.counts[filter.id]}</span></button>`).join('');

  return `<header class="screen-head screen-head--split">
      <div>
        <p class="eyebrow">Contas mensais</p>
        <h1 class="screen-title">Mensais</h1>
      </div>
      <button type="button" class="btn btn-soft btn--small screen-head-btn" data-action="open-recurring">${icon('repeat', { size: 17 })}<span>Contas fixas</span></button>
    </header>
    ${monthSwitcher()}
    <div class="list-summary">
      <div class="list-summary-copy">
        <p class="eyebrow">Total do mês</p>
        <strong class="summary-amount">${esc(M.formatBRL(base.allTotal))}</strong>
      </div>
      <button type="button" class="btn btn-soft btn--small duplicate-btn" data-action="open-duplicate"${base.counts.todas === 0 ? ' disabled' : ''}>${icon('copy', { size: 17 })}<span>Duplicar</span></button>
    </div>
    ${listToolsHtml('mensais')}
    <div class="segmented filter-tabs" role="group" aria-label="Filtrar contas mensais">${filters}</div>
    <div id="list-results">${renderMensaisResultsHtml()}</div>`;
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

function filteredDiariosData() {
  const month = ui.viewMonth;
  const all = M.dailyList(state.entries, month);
  const filters = ui.filters.diarios;
  const hasFilters = M.hasActiveEntryFilters(filters);
  if (!hasFilters) return { all, list: all, hasFilters, total: all.count };
  const monthEntries = state.entries.filter((entry) => entry.type === 'diario' && entry.date.startsWith(`${month}-`));
  const filtered = M.filterEntries(monthEntries, filters);
  return { all, list: M.dailyList(filtered, month), hasFilters, total: monthEntries.length };
}

function renderDiariosResultsHtml() {
  const month = ui.viewMonth;
  const todayISO = M.getTodayISO();
  const data = filteredDiariosData();
  const { all, list, hasFilters } = data;
  if (all.count === 0) {
    const monthLower = M.monthLabel(month, { includeYear: false }).toLowerCase();
    return `<div class="empty">
      <span class="empty-icon" aria-hidden="true">${icon('sun', { size: 28 })}</span>
      <p class="empty-title">Nenhum gasto diário em ${esc(monthLower)}.</p>
      <p class="empty-text">Café, transporte, mercado… registre o que acontece no dia a dia.</p>
      <button type="button" class="btn btn-primary" data-action="new-entry" data-type="diario">${icon('plus', { size: 18 })} Lançar gasto diário</button>
    </div>`;
  }
  if (list.count === 0 && hasFilters) return filterEmptyHtml('diarios');

  const note = hasFilters
    ? `<p class="filter-result-note" role="status">Mostrando ${list.count} de ${all.count} lançamentos</p>`
    : '';
  const groups = list.groups.map((group) => {
    const labels = M.dayLabels(group.date, todayISO);
    return `<section class="period-group day-group" aria-label="${esc(labels.title)}">
      <div class="period-head">
        <div class="period-copy">
          <h2 class="period-title period-title--day">${esc(labels.title)}</h2>
          <p class="period-meta">${daySubtitleHtml(labels.subtitle)}</p>
        </div>
        <strong class="period-total">${esc(M.formatBRL(group.total))}</strong>
      </div>
      <div class="entry-list">${group.entries.map((entry) => entryRow(entry)).join('')}</div>
    </section>`;
  }).join('');
  return `${note}${groups}`;
}

function renderDiarios() {
  const month = ui.viewMonth;
  const list = M.dailyList(state.entries, month);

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
    ${listToolsHtml('diarios')}
    <div id="list-results">${renderDiariosResultsHtml()}</div>`;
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

    <section class="settings-section" aria-labelledby="settings-alerts">
      <h2 class="section-label" id="settings-alerts">Avisos de vencimento</h2>
      <div class="settings-rows">
        <label class="setting-row switch-row" for="setting-due-alerts">
          <span class="setting-icon" aria-hidden="true">${icon('clock', { size: 21 })}</span>
          <span class="setting-copy">
            <span class="setting-title">Avisos no app</span>
            <span class="setting-sub">Destaca contas vencendo e atrasadas</span>
          </span>
          <span class="switch">
            <input type="checkbox" id="setting-due-alerts" data-setting="due-alerts"${settings.dueAlertsEnabled ? ' checked' : ''}>
            <span class="switch-track" aria-hidden="true"></span>
          </span>
        </label>
      </div>
      <p class="settings-note settings-note--compact">O aviso aparece dentro do app, enquanto ele estiver aberto. Não há notificação com o app fechado.</p>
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

    <section class="settings-section" aria-labelledby="settings-quick">
      <h2 class="section-label" id="settings-quick">Lançamento rápido</h2>
      <p class="settings-note">Protótipo em teste: crie atalhos de gastos diários para preencher o lançamento em um toque.</p>
      <div class="settings-rows">
        <button type="button" class="setting-row" data-action="open-quick-manager">
          <span class="setting-icon" aria-hidden="true">${icon('plus-square', { size: 21 })}</span>
          <span class="setting-copy">
            <span class="setting-title">Atalhos de lançamento</span>
            <span class="setting-sub">${state.quickTemplates.length === 0 ? 'Crie atalhos para gastos frequentes' : `${state.quickTemplates.length} de ${M.MAX_QUICK_TEMPLATES} atalhos configurados`}</span>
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

    <p class="settings-foot">Controle de gastos · versão 2.0<br>Feito para usar offline, com calma.</p>`;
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

function renderQuickBarHtml() {
  const templates = state.quickTemplates;
  const cards = templates.map((template) => `<button type="button" class="quick-chip" data-action="apply-quick-template" data-id="${esc(template.id)}" aria-label="Usar atalho ${esc(template.name)}: ${esc(M.formatBRL(template.amount))}">
    <strong>${esc(template.name)}</strong><span>${esc(M.formatBRL(template.amount))}</span>
  </button>`).join('');
  return `<div class="quick-bar" id="quick-bar">
    <div class="quick-bar-head">
      <div>
        <p class="eyebrow">Lançamento rápido <span class="quick-badge">em teste</span></p>
        <p class="quick-bar-sub">${templates.length ? 'Toque para preencher um gasto diário.' : 'Crie atalhos para gastos frequentes.'}</p>
      </div>
      <button type="button" class="text-btn" data-action="open-quick-manager">${templates.length ? 'Gerenciar' : 'Criar atalho'}</button>
    </div>
    ${templates.length ? `<div class="quick-chips">${cards}</div>` : ''}
  </div>`;
}

function alertOptionsHtml(selected) {
  const current = M.normalizeAlertLead(selected);
  return M.DUE_ALERT_OPTIONS.map((option) => `<option value="${option.id}"${Number(option.id) === current ? ' selected' : ''}>${esc(option.label)}</option>`).join('');
}

function renderEntryFormHtml({ draft, editing, entry, recurrenceRule = null, canScope = false, scope = 'future' }) {
  const monthly = draft.type === 'mensal';
  const isRecurringEdit = Boolean(editing && entry?.recurrenceId);
  const showScope = monthly && isRecurringEdit && canScope;
  const showRepeat = monthly && !isRecurringEdit;
  const repeatHint = `Cria esta conta automaticamente nos próximos meses a partir de ${M.monthLabel(draft.month, { includeYear: false }).toLowerCase()}. Você pode pular um mês ou encerrar quando quiser.`;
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
        ${!editing ? renderQuickBarHtml() : ''}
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

        <div class="field" data-monthly-only${monthly ? '' : ' hidden'}>
          <label class="field-label" for="entry-due-day">Dia de vencimento <span class="field-optional">opcional</span></label>
          <input class="input input--short" id="entry-due-day" name="dueDay" type="text" inputmode="numeric" pattern="[0-9]*" maxlength="2" placeholder="Ex.: 10" value="${esc(draft.dueDay ?? '')}" autocomplete="off" aria-describedby="entry-due-day-hint entry-due-day-error" />
          <p class="field-hint" id="entry-due-day-hint">De 1 a 31. Em meses mais curtos, cai no último dia do mês.</p>
          <p class="field-error" id="entry-due-day-error" data-error-for="dueDay" hidden></p>
        </div>

        <div class="field" data-monthly-only${monthly ? '' : ' hidden'}>
          <label class="field-label" for="entry-alert-lead">Aviso de vencimento</label>
          <div class="select-wrap">
            <select class="input select" id="entry-alert-lead" name="alertLead" aria-describedby="entry-alert-lead-hint entry-alert-lead-error">${alertOptionsHtml(draft.alertLead)}</select>
            ${icon('chevron-down', { size: 16, className: 'select-caret' })}
          </div>
          <p class="field-hint" id="entry-alert-lead-hint">O destaque no app começa no período escolhido e continua até marcar como pago. Vale só com o app aberto e quando há dia de vencimento.</p>
          <p class="field-error" id="entry-alert-lead-error" data-error-for="alertLead" hidden></p>
        </div>

        <div class="field" data-monthly-only data-repeat-field${monthly && showRepeat ? '' : ' hidden'}>
          <label class="repeat-toggle" for="entry-repeat">
            <span class="repeat-copy">
              <span class="field-label">Repetir todo mês</span>
              <span class="field-hint" id="entry-repeat-hint">${esc(repeatHint)}</span>
            </span>
            <span class="switch">
              <input type="checkbox" id="entry-repeat" name="repeat"${draft.repeat && showRepeat ? ' checked' : ''}>
              <span class="switch-track" aria-hidden="true"></span>
            </span>
          </label>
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

        ${isRecurringEdit ? `<div class="form-note" data-monthly-only data-recurrence-note${monthly ? '' : ' hidden'}>${icon('repeat', { size: 16 })}<span>${showScope ? 'Conta recorrente. Escolha se a mudança vale só para este mês ou também para os próximos.' : 'Conta recorrente. Neste lançamento, a mudança fica só neste mês.'}</span></div>` : ''}

        <div class="field field--scope" data-monthly-only data-scope-field${showScope ? '' : ' hidden'}>
          <span class="field-label" id="form-scope-label">Aplicar alteração</span>
          <div class="segmented segmented--scope" role="group" aria-labelledby="form-scope-label">
            <button type="button" class="seg-btn${scope !== 'only' ? ' is-active' : ''}" data-action="form-scope" data-scope="future" aria-pressed="${scope !== 'only'}">Este mês e os próximos</button>
            <button type="button" class="seg-btn${scope === 'only' ? ' is-active' : ''}" data-action="form-scope" data-scope="only" aria-pressed="${scope === 'only'}">Só este mês</button>
          </div>
          <p class="field-hint" id="form-scope-hint">${scope === 'only' ? 'Só este lançamento muda; a conta fixa continua igual nos outros meses.' : 'Atualiza a conta fixa e os próximos meses ainda pendentes. Meses já pagos ficam como estão.'}</p>
        </div>

        ${editing && entry ? `<button type="button" class="delete-link" data-action="ask-delete" data-id="${esc(entry.id)}">${icon('trash', { size: 17 })}<span>${isRecurringEdit ? 'Excluir ou pular lançamento' : 'Excluir lançamento'}</span></button>` : ''}
      </div>
      <div class="sheet-footer">
        <button type="submit" class="btn btn-primary btn--large btn--block" id="entry-submit">${editing ? 'Salvar alterações' : 'Salvar lançamento'}</button>
      </div>
    </form>
  </section>`;
}

function openEntryForm(entry = null, { type = null, month = null } = {}) {
  if (overlayStack.length > 0) {
    dismissAllOverlays({ after: () => openEntryForm(entry, { type, month }) });
    return;
  }
  const editing = Boolean(entry);
  const baseMonth = M.isValidMonth(month) ? month : ui.viewMonth;
  let draft;
  let recurrenceRule = null;
  let canScope = false;
  let scope = 'future';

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
      dueDay: entry.type === 'mensal' ? (entry.dueDay ?? '') : '',
      alertLead: entry.type === 'mensal' ? M.normalizeAlertLead(entry.alertLead) : 1,
      repeat: false,
    };
    if (entry.type === 'mensal' && entry.recurrenceId) {
      recurrenceRule = state.recurrences.find((recurrence) => recurrence.id === entry.recurrenceId) ?? null;
      canScope = Boolean(recurrenceRule && recurrenceRule.status === 'active' && entry.month >= todayMonth());
      scope = canScope ? 'future' : 'only';
    }
  } else {
    const nextType = type === 'mensal' ? 'mensal' : 'diario';
    draft = {
      type: nextType,
      amount: 0,
      category: null,
      payment: null,
      description: '',
      month: baseMonth,
      date: defaultDateForMonth(baseMonth),
      status: 'pendente',
      dueDay: '',
      alertLead: 1,
      repeat: false,
    };
  }

  const html = renderEntryFormHtml({ draft, editing, entry, recurrenceRule, canScope, scope });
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
    canScope,
    scope,
    recurrenceRule,
    isRecurringEdit: Boolean(editing && entry?.recurrenceId),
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
    case 'dueDay': return form.querySelector('#entry-due-day');
    case 'alertLead': return form.querySelector('#entry-alert-lead');
    default: return null;
  }
}

function showFormErrors(errors) {
  if (!activeForm) return;
  const form = document.getElementById('entry-form');
  if (!form) return;
  clearFormErrors();
  const order = ['type', 'amount', 'category', 'date', 'payment', 'dueDay', 'alertLead', 'description', 'status'];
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
  } else if (first === 'dueDay') {
    focusSelector = '#entry-due-day';
    scrollSelector = '#entry-due-day';
  } else if (first === 'alertLead') {
    focusSelector = '#entry-alert-lead';
    scrollSelector = '#entry-alert-lead';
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

function syncEntryFormDom() {
  if (!activeForm) return;
  const form = document.getElementById('entry-form');
  if (!form) return;
  const draft = activeForm.draft;
  form.querySelectorAll('.segmented--type .seg-btn').forEach((button) => {
    const active = button.dataset.type === draft.type;
    button.classList.toggle('is-active', active);
    button.setAttribute('aria-pressed', String(active));
  });
  form.querySelectorAll('.segmented--status .seg-btn').forEach((button) => {
    const active = button.dataset.status === draft.status;
    button.classList.toggle('is-active', active);
    button.setAttribute('aria-pressed', String(active));
  });
  form.querySelectorAll('#payment-grid .choice-chip').forEach((button) => {
    const active = button.dataset.payment === draft.payment;
    button.classList.toggle('is-active', active);
    button.setAttribute('aria-pressed', String(active));
  });
  const grid = form.querySelector('#category-grid');
  if (grid) grid.innerHTML = categoryButtonsHtml(draft);
  const amountEl = form.querySelector('#entry-amount');
  if (amountEl) amountEl.value = M.centsToInput(draft.amount);
  const descriptionEl = form.querySelector('#entry-description');
  if (descriptionEl) descriptionEl.value = draft.description ?? '';
  const dateInput = form.querySelector('#entry-date');
  if (dateInput) dateInput.value = draft.date;
  const monthValue = form.querySelector('#form-month-value');
  if (monthValue) monthValue.textContent = M.monthLabel(draft.month);
  const dueInput = form.querySelector('#entry-due-day');
  if (dueInput) dueInput.value = draft.dueDay ?? '';
  const alertSelect = form.querySelector('#entry-alert-lead');
  if (alertSelect) alertSelect.value = String(M.normalizeAlertLead(draft.alertLead));
  const repeatInput = form.querySelector('#entry-repeat');
  if (repeatInput) repeatInput.checked = Boolean(draft.repeat);
  const repeatHint = form.querySelector('#entry-repeat-hint');
  if (repeatHint) repeatHint.textContent = `Cria esta conta automaticamente nos próximos meses a partir de ${M.monthLabel(draft.month, { includeYear: false }).toLowerCase()}. Você pode pular um mês ou encerrar quando quiser.`;
  form.querySelectorAll('[data-monthly-only]').forEach((node) => { node.hidden = draft.type !== 'mensal'; });
  form.querySelectorAll('[data-daily-only]').forEach((node) => { node.hidden = draft.type !== 'diario'; });
  const repeatField = form.querySelector('[data-repeat-field]');
  if (repeatField) repeatField.hidden = draft.type !== 'mensal' || activeForm.isRecurringEdit;
  const scopeField = form.querySelector('[data-scope-field]');
  if (scopeField) scopeField.hidden = draft.type !== 'mensal' || !(activeForm.isRecurringEdit && activeForm.canScope);
  const noteField = form.querySelector('[data-recurrence-note]');
  if (noteField) noteField.hidden = draft.type !== 'mensal' || !activeForm.isRecurringEdit;
  form.querySelectorAll('.segmented--scope .seg-btn').forEach((button) => {
    const active = button.dataset.scope === (activeForm.scope === 'only' ? 'only' : 'future');
    button.classList.toggle('is-active', active);
    button.setAttribute('aria-pressed', String(active));
  });
  const scopeHint = form.querySelector('#form-scope-hint');
  if (scopeHint) {
    scopeHint.textContent = activeForm.scope === 'only'
      ? 'Só este lançamento muda; a conta fixa continua igual nos outros meses.'
      : 'Atualiza a conta fixa e os próximos meses ainda pendentes. Meses já pagos ficam como estão.';
  }
}

function setFormType(type) {
  if (!activeForm || !M.categoriesFor(type).length) return;
  const draft = activeForm.draft;
  if (draft.type === type) return;

  draft.type = type;
  if (!M.categoryFor(type, draft.category)) draft.category = null;
  if (type === 'diario') {
    draft.repeat = false;
    draft.date = defaultDateForMonth(M.isValidMonth(draft.month) ? draft.month : ui.viewMonth);
    draft.month = draft.date.slice(0, 7);
  } else {
    if (M.isValidDateISO(draft.date)) draft.month = draft.date.slice(0, 7);
    if (!M.isValidMonth(draft.month)) draft.month = ui.viewMonth;
    draft.date = defaultDateForMonth(draft.month);
    if (!M.statusFor(draft.status)) draft.status = 'pendente';
    if (!M.dueAlertOptionFor(Number(draft.alertLead))) draft.alertLead = 1;
  }
  syncEntryFormDom();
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
    draft.repeat = false;
  } else {
    const dueEl = document.getElementById('entry-due-day');
    if (dueEl) draft.dueDay = dueEl.value.trim();
    const alertEl = document.getElementById('entry-alert-lead');
    if (alertEl) draft.alertLead = Number(alertEl.value);
    const repeatEl = document.getElementById('entry-repeat');
    if (repeatEl && !activeForm.isRecurringEdit) draft.repeat = Boolean(repeatEl.checked);
  }
  const descriptionEl = document.getElementById('entry-description');
  if (descriptionEl) draft.description = descriptionEl.value;
}

function applyQuickTemplate(templateId) {
  if (!activeForm || activeForm.editing) return;
  const template = state.quickTemplates.find((item) => item.id === templateId);
  if (!template) return;
  const draft = activeForm.draft;
  if (draft.type !== 'diario') {
    draft.type = 'diario';
    draft.repeat = false;
    if (!M.categoryFor('diario', draft.category)) draft.category = null;
    if (!M.isValidDateISO(draft.date)) draft.date = defaultDateForMonth(M.isValidMonth(draft.month) ? draft.month : ui.viewMonth);
    draft.month = draft.date.slice(0, 7);
  }
  draft.amount = template.amount;
  draft.category = template.category;
  draft.payment = template.payment;
  draft.description = template.description;
  syncEntryFormDom();
  clearFormErrors();
  const submit = document.getElementById('entry-submit');
  if (!submit) return;
  submit.scrollIntoView({ block: 'center', inline: 'nearest', behavior: REDUCED_MOTION.matches ? 'auto' : 'smooth' });
  window.setTimeout(() => {
    try {
      submit.focus({ preventScroll: true });
    } catch {
      submit.focus();
    }
  }, REDUCED_MOTION.matches ? 0 : 260);
}

async function handleEntrySubmit() {
  if (!activeForm) return;
  syncFormDraftFromInputs();
  const draft = { ...activeForm.draft };
  if (draft.type !== 'mensal') draft.repeat = false;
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
  const restoreButton = () => {
    const button = document.getElementById('entry-submit');
    if (button) {
      button.disabled = false;
      button.textContent = idleLabel;
    }
  };

  const wasEditing = activeForm.editing;
  const originalId = activeForm.originalId;
  const recId = activeForm.overlayId;
  const original = wasEditing ? state.entries.find((entry) => entry.id === originalId) : null;
  const now = Date.now();
  let nextState = state;
  let savedEntry = null;
  let createdRule = false;
  let toastMessage = 'Alterações salvas.';

  if (wasEditing) {
    if (!original) {
      restoreButton();
      showToast('Não foi possível salvar. O lançamento não está mais disponível.', { error: true });
      return;
    }
    if (original.recurrenceId) {
      const scope = draft.type === 'mensal' && activeForm.canScope && activeForm.scope !== 'only' ? 'future' : 'only';
      const result = M.editRecurringEntry(state, originalId, draft, { scope, now });
      if (!result.entry) {
        restoreButton();
        showToast('Não foi possível salvar. O lançamento não está mais disponível.', { error: true });
        return;
      }
      nextState = { ...state, entries: result.entries, recurrences: result.recurrences };
      savedEntry = result.entry;
      if (draft.type === 'diario') toastMessage = 'Lançamento virou diário. A recorrência pula este mês.';
      else if (scope === 'future') toastMessage = 'Alterações salvas para este mês e os próximos.';
      else toastMessage = 'Alterações salvas só neste mês.';
    } else {
      const result = M.editEntry(state.entries, originalId, draft, { now });
      if (!result.entry) {
        restoreButton();
        showToast('Não foi possível salvar. O lançamento não está mais disponível.', { error: true });
        return;
      }
      let entries = result.entries;
      let recurrences = state.recurrences;
      if (draft.type === 'mensal' && draft.repeat) {
        const rule = M.createRecurrence(draft, { now });
        recurrences = [...recurrences, rule];
        entries = M.attachRecurrenceToEntry(entries, originalId, rule.id, now);
        createdRule = true;
        toastMessage = 'Conta fixa criada e repetida todo mês.';
      }
      nextState = { ...state, entries, recurrences };
      savedEntry = entries.find((entry) => entry.id === originalId) ?? result.entry;
    }
  } else if (draft.type === 'mensal' && draft.repeat) {
    const rule = M.createRecurrence(draft, { now });
    const result = M.addEntry(state.entries, draft, { now, recurrenceId: rule.id });
    nextState = { ...state, entries: result.entries, recurrences: [...state.recurrences, rule] };
    savedEntry = result.entry;
    createdRule = true;
    toastMessage = 'Conta fixa criada.';
  } else {
    const result = M.addEntry(state.entries, draft, { now });
    nextState = { ...state, entries: result.entries };
    savedEntry = result.entry;
    const entryMonthNow = M.monthOf(result.entry);
    toastMessage = entryMonthNow === ui.viewMonth
      ? 'Lançamento salvo.'
      : `Lançamento salvo em ${M.monthLabel(entryMonthNow, { includeYear: false }).toLowerCase()}.`;
  }

  if (!savedEntry) {
    restoreButton();
    showToast('Não foi possível salvar. O lançamento não está mais disponível.', { error: true });
    return;
  }

  if (createdRule) {
    nextState = materializeState(nextState, [todayMonth(), ui.viewMonth, M.monthOf(savedEntry)], now);
  }

  const saved = await persistAndSet(nextState);
  if (!saved) {
    restoreButton();
    return;
  }

  const entryMonth = M.monthOf(savedEntry);
  requestCloseOverlay(recId, {
    after: () => {
      if (ui.path !== 'ajustes' && ui.path !== 'comparar' && entryMonth !== ui.viewMonth) {
        run(() => setViewMonth(entryMonth));
      }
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
  requestCloseOverlay(overlayId, { after: () => run(() => setViewMonth(target)) });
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

async function payEntry(id) {
  const entry = state.entries.find((item) => item.id === id && item.type === 'mensal');
  if (!entry || entry.status === 'pago') return;
  const saved = await persistAndSet({ ...state, entries: M.setEntryStatus(state.entries, id, 'pago', Date.now()) });
  if (!saved) return;
  showToast('Conta marcada como paga.', {
    duration: 5200,
    action: { label: 'Desfazer', onClick: () => run(() => undoPayEntry(id)) },
  });
}

async function undoPayEntry(id) {
  const entry = state.entries.find((item) => item.id === id && item.type === 'mensal');
  if (!entry || entry.status !== 'pago') return;
  const saved = await persistAndSet({ ...state, entries: M.setEntryStatus(state.entries, id, 'pendente', Date.now()) });
  if (saved) showToast('Conta voltou para pendente.');
}

async function setTheme(theme) {
  if (!M.themeFor(theme) || state.settings.theme === theme) return;
  await persistAndSet({ ...state, settings: { ...state.settings, theme } });
}

async function setDueAlerts(enabled) {
  const input = document.getElementById('setting-due-alerts');
  if (input) input.disabled = true;
  const saved = await persistAndSet({
    ...state,
    settings: { ...state.settings, dueAlertsEnabled: Boolean(enabled) },
  });
  if (saved) {
    showToast(enabled ? 'Avisos de vencimento ativados.' : 'Avisos de vencimento desativados.');
  } else {
    const retryInput = document.getElementById('setting-due-alerts');
    if (retryInput) {
      retryInput.disabled = false;
      retryInput.checked = Boolean(state.settings.dueAlertsEnabled);
    }
  }
}

/* --- Busca e filtros das listas ----------------------------------- */

function updateListResults(kind) {
  const container = document.getElementById('list-results');
  if (!container) return;
  const filters = ui.filters[kind];
  if (!filters) return;
  container.innerHTML = kind === 'mensais' ? renderMensaisResultsHtml() : renderDiariosResultsHtml();
  const clearAll = document.getElementById(`list-clear-${kind}`);
  if (clearAll) clearAll.hidden = !M.hasActiveEntryFilters(filters);
  const searchClear = document.querySelector(`[data-action="clear-list-search"][data-list="${kind}"]`);
  if (searchClear) searchClear.hidden = filters.query.trim() === '';
  const filterButton = document.querySelector(`[data-action="toggle-list-filters"][data-list="${kind}"]`);
  if (filterButton) {
    const activeCount = (filters.payment !== 'todos' ? 1 : 0) + (filters.category !== 'todas' ? 1 : 0);
    let badge = filterButton.querySelector('.tool-badge');
    if (activeCount > 0) {
      if (!badge) {
        badge = document.createElement('span');
        badge.className = 'tool-badge';
        filterButton.appendChild(badge);
      }
      badge.textContent = String(activeCount);
    } else if (badge) {
      badge.remove();
    }
  }
}

function handleListSearchInput(target) {
  const kind = target.dataset.listSearch;
  if (!kind || !ui.filters[kind]) return;
  ui.filters[kind] = { ...ui.filters[kind], query: target.value.slice(0, 80) };
  updateListResults(kind);
}

function toggleListSearch(kind) {
  if (!ui.tools[kind]) return;
  const willOpen = !ui.tools[kind].search;
  ui.tools[kind].search = willOpen;
  if (!willOpen) ui.filters[kind] = { ...ui.filters[kind], query: '' };
  render({ scrollTop: false });
  if (willOpen) document.getElementById(`list-search-${kind}`)?.focus({ preventScroll: true });
}

function toggleListFilters(kind) {
  if (!ui.tools[kind]) return;
  ui.tools[kind].filters = !ui.tools[kind].filters;
  render({ scrollTop: false });
  if (ui.tools[kind].filters) document.getElementById(`list-filter-payment-${kind}`)?.focus({ preventScroll: true });
}

function clearListSearch(kind) {
  if (!ui.filters[kind]) return;
  ui.filters[kind] = { ...ui.filters[kind], query: '' };
  const input = document.getElementById(`list-search-${kind}`);
  if (input) {
    input.value = '';
    input.focus({ preventScroll: true });
  }
  updateListResults(kind);
}

function clearListFilters(kind, { closeTools = true } = {}) {
  if (!ui.filters[kind]) return;
  ui.filters[kind] = M.normalizeEntryFilters();
  if (closeTools && ui.tools[kind]) {
    ui.tools[kind].filters = false;
    ui.tools[kind].search = false;
  }
  render({ scrollTop: false });
}

/* --- Exclusão de lançamentos (avulsos e recorrentes) -------------- */

function askDelete(entryId) {
  const entry = state.entries.find((item) => item.id === entryId);
  if (!entry) return;
  const category = categoryOf(entry);
  const recurrence = entry.recurrenceId
    ? state.recurrences.find((rule) => rule.id === entry.recurrenceId)
    : null;

  if (entry.recurrenceId && recurrence?.status === 'active') {
    const monthName = M.monthLabel(entry.month, { includeYear: false }).toLowerCase();
    const content = `<section class="sheet sheet--choice" role="dialog" aria-modal="true" aria-labelledby="delete-recurring-title">
      <div class="sheet-grabber" aria-hidden="true"></div>
      <header class="sheet-head">
        <div>
          <p class="eyebrow">Conta recorrente</p>
          <h2 class="sheet-title" id="delete-recurring-title">Excluir lançamento</h2>
        </div>
        <button type="button" class="icon-btn" data-action="close-overlay" aria-label="Fechar">${icon('close', { size: 20 })}</button>
      </header>
      <div class="sheet-scroll">
        <p class="sheet-lead"><strong>${esc(category.label)}</strong> · ${esc(M.formatBRL(entry.amount))}<br>Em ${esc(M.monthLabel(entry.month).toLowerCase())}.</p>
        <div class="choice-list">
          <button type="button" class="choice-card" data-action="confirm-delete-recurring" data-id="${esc(entry.id)}" data-mode="skip" data-autofocus>
            <span class="choice-icon" aria-hidden="true">${icon('repeat', { size: 20 })}</span>
            <span class="choice-copy"><strong>Pular só este mês</strong><span>Remove ${esc(monthName)} do histórico. A conta fixa continua nos próximos meses.</span></span>
          </button>
          <button type="button" class="choice-card choice-card--danger" data-action="confirm-delete-recurring" data-id="${esc(entry.id)}" data-mode="end">
            <span class="choice-icon" aria-hidden="true">${icon('trash', { size: 20 })}</span>
            <span class="choice-copy"><strong>Encerrar recorrência</strong><span>Exclui esta e as próximas contas ainda pendentes. Meses anteriores e contas já pagas ficam no histórico.</span></span>
          </button>
        </div>
      </div>
      <div class="sheet-footer">
        <button type="button" class="btn btn-ghost btn--block" data-action="close-overlay">Cancelar</button>
      </div>
    </section>`;
    pushOverlay({
      content,
      rootClass: 'overlay overlay--sheet',
      dismissible: true,
      initialFocus: '[data-action="confirm-delete-recurring"][data-mode="skip"]',
    });
    return;
  }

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

async function confirmDeleteRecurring(entryId, mode) {
  const button = document.querySelector(`[data-action="confirm-delete-recurring"][data-mode="${mode}"]`);
  if (button?.disabled) return;
  document.querySelectorAll('[data-action="confirm-delete-recurring"]').forEach((item) => { item.disabled = true; });
  const result = M.deleteRecurringEntry(state, entryId, mode, Date.now());
  const saved = await persistAndSet({ ...state, entries: result.entries, recurrences: result.recurrences });
  if (!saved) {
    document.querySelectorAll('[data-action="confirm-delete-recurring"]').forEach((item) => { item.disabled = false; });
    return;
  }
  dismissAllOverlays();
  showToast(mode === 'skip' ? 'Conta pulada só neste mês.' : 'Recorrência encerrada.');
}

/* ------------------------------------------------------------------ */
/* Lançamento rápido (atalhos)                                         */
/* ------------------------------------------------------------------ */

function quickTemplateRowHtml(template) {
  const category = M.categoryFor('diario', template.category) ?? { label: 'Outros', icon: 'dots' };
  const payment = M.paymentFor(template.payment)?.label ?? template.payment;
  const meta = [category.label, payment, template.description].filter(Boolean).join(' · ');
  return `<div class="manage-row">
    <span class="manage-icon" aria-hidden="true">${icon(category.icon, { size: 20 })}</span>
    <span class="manage-copy">
      <strong class="manage-title">${esc(template.name)}</strong>
      <span class="manage-meta">${esc(meta)}</span>
    </span>
    <span class="manage-amount">${esc(M.formatBRL(template.amount))}</span>
    <span class="manage-row-actions">
      <button type="button" class="icon-btn icon-btn--small" data-action="quick-edit" data-id="${esc(template.id)}" aria-label="Editar atalho ${esc(template.name)}">${icon('edit', { size: 17 })}</button>
      <button type="button" class="icon-btn icon-btn--small" data-action="quick-delete" data-id="${esc(template.id)}" aria-label="Excluir atalho ${esc(template.name)}">${icon('trash', { size: 17 })}</button>
    </span>
  </div>`;
}

function renderQuickManagerSheetHtml() {
  const templates = state.quickTemplates;
  const canAdd = templates.length < M.MAX_QUICK_TEMPLATES;
  return `<section class="sheet sheet--manager" id="quick-manager-sheet" role="dialog" aria-modal="true" aria-labelledby="quick-manager-title">
    <div class="sheet-grabber" aria-hidden="true"></div>
    <header class="sheet-head">
      <div>
        <p class="eyebrow">Lançamento rápido</p>
        <h2 class="sheet-title" id="quick-manager-title">Atalhos</h2>
      </div>
      <button type="button" class="icon-btn" data-action="close-overlay" aria-label="Fechar">${icon('close', { size: 20 })}</button>
    </header>
    <div class="sheet-scroll">
      <p class="sheet-lead">Até ${M.MAX_QUICK_TEMPLATES} atalhos para preencher gastos diários com um toque. Eles entram no backup.</p>
      ${templates.length > 0
    ? `<div class="manage-list">${templates.map(quickTemplateRowHtml).join('')}</div>`
    : `<div class="empty empty--compact">
        <span class="empty-icon" aria-hidden="true">${icon('plus-square', { size: 26 })}</span>
        <p class="empty-title">Nenhum atalho ainda.</p>
        <p class="empty-text">Crie, por exemplo, “Café” ou “Ônibus”.</p>
      </div>`}
      <p class="settings-note settings-note--compact">Protótipo em teste: o atalho preenche o formulário de lançamento; você ainda confere e salva.</p>
    </div>
    <div class="sheet-footer sheet-footer--stack">
      ${canAdd
    ? `<button type="button" class="btn btn-primary btn--block" data-action="quick-new">${icon('plus', { size: 18 })} Novo atalho</button>`
    : `<p class="limit-note">Limite de ${M.MAX_QUICK_TEMPLATES} atalhos atingido.</p>`}
      <button type="button" class="btn btn-ghost btn--block" data-action="close-overlay">Fechar</button>
    </div>
  </section>`;
}

function refreshQuickManagerDom({ focus = false } = {}) {
  if (!quickManager) return;
  const sheet = quickManager.el.querySelector('.sheet');
  if (!sheet) return;
  sheet.outerHTML = renderQuickManagerSheetHtml();
  if (focus) {
    const target = quickManager.el.querySelector('.sheet-head .icon-btn');
    try {
      target?.focus({ preventScroll: true });
    } catch {
      /* foco é apenas um extra */
    }
  }
}

function refreshQuickBarInForm() {
  if (!activeForm || activeForm.editing) return;
  const bar = document.getElementById('quick-bar');
  if (!bar) return;
  const holder = document.createElement('div');
  holder.innerHTML = renderQuickBarHtml();
  const next = holder.firstElementChild;
  if (next) bar.replaceWith(next);
}

function openQuickManager() {
  const rec = pushOverlay({
    content: renderQuickManagerSheetHtml(),
    rootClass: 'overlay overlay--sheet',
    dismissible: true,
    initialFocus: state.quickTemplates.length > 0 ? '[data-action="quick-edit"]' : '[data-action="quick-new"]',
    onClose: () => {
      quickManager = null;
      refreshQuickBarInForm();
    },
  });
  quickManager = { overlayId: rec.id, el: rec.el };
}

function quickCategoryButtonsHtml(draft) {
  return M.DAILY_CATEGORIES.map((category) => `<button type="button" class="category-option${draft.category === category.id ? ' is-active' : ''}" data-action="quick-category" data-category="${category.id}" aria-pressed="${draft.category === category.id}">
    <span class="category-option-icon" aria-hidden="true">${icon(category.icon, { size: 21 })}</span>
    <span class="category-option-label">${esc(category.label)}</span>
  </button>`).join('');
}

function renderQuickEditorHtml({ draft, editing }) {
  return `<section class="sheet sheet--form sheet--quick" role="dialog" aria-modal="true" aria-labelledby="quick-editor-title">
    <div class="sheet-grabber" aria-hidden="true"></div>
    <header class="sheet-head">
      <div>
        <p class="eyebrow">Lançamento rápido</p>
        <h2 class="sheet-title" id="quick-editor-title">${editing ? 'Editar atalho' : 'Novo atalho'}</h2>
      </div>
      <button type="button" class="icon-btn" data-action="close-overlay" aria-label="Fechar">${icon('close', { size: 20 })}</button>
    </header>
    <form id="quick-form" class="entry-form" novalidate autocomplete="off">
      <div class="sheet-scroll form-scroll">
        <p class="form-alert" id="quick-form-error" role="alert" hidden></p>
        <div class="field">
          <label class="field-label" for="quick-name">Nome do atalho</label>
          <input class="input" id="quick-name" type="text" maxlength="${M.MAX_TEMPLATE_NAME_LENGTH}" placeholder="Ex.: Café" value="${esc(draft.name)}" autocomplete="off" enterkeyhint="next" />
        </div>
        <div class="field">
          <label class="field-label" for="quick-amount">Valor</label>
          <div class="amount-field">
            <span class="amount-prefix" aria-hidden="true">R$</span>
            <input class="amount-input" id="quick-amount" type="text" inputmode="numeric" autocomplete="off" placeholder="0,00" value="${esc(M.centsToInput(draft.amount))}" maxlength="15" enterkeyhint="done" />
          </div>
        </div>
        <div class="field">
          <span class="field-label" id="quick-category-label">Categoria</span>
          <div class="category-grid" id="quick-category-grid" role="group" aria-labelledby="quick-category-label">${quickCategoryButtonsHtml(draft)}</div>
        </div>
        <div class="field">
          <span class="field-label" id="quick-payment-label">Forma de pagamento</span>
          <div class="chip-grid" id="quick-payment-grid" role="group" aria-labelledby="quick-payment-label">
            ${M.PAYMENT_METHODS.map((payment) => `<button type="button" class="choice-chip${draft.payment === payment.id ? ' is-active' : ''}" data-action="quick-payment" data-payment="${payment.id}" aria-pressed="${draft.payment === payment.id}">${esc(payment.label)}</button>`).join('')}
          </div>
        </div>
        <div class="field">
          <label class="field-label" for="quick-description">Descrição padrão <span class="field-optional">opcional</span></label>
          <input class="input" id="quick-description" type="text" maxlength="${M.MAX_DESCRIPTION_LENGTH}" placeholder="Ex.: café da manhã" value="${esc(draft.description)}" autocomplete="off" enterkeyhint="done" />
        </div>
        <p class="field-hint">O atalho sempre lança um gasto diário; você pode ajustar os dados antes de salvar.</p>
      </div>
      <div class="sheet-footer">
        <button type="submit" class="btn btn-primary btn--large btn--block" id="quick-submit">${editing ? 'Salvar atalho' : 'Criar atalho'}</button>
      </div>
    </form>
  </section>`;
}

function openQuickEditor(templateId = null) {
  if (!quickManager) return;
  const template = templateId ? state.quickTemplates.find((item) => item.id === templateId) : null;
  if (templateId && !template) return;
  const draft = template
    ? {
      name: template.name,
      amount: template.amount,
      category: template.category,
      payment: template.payment,
      description: template.description,
    }
    : { name: '', amount: 0, category: null, payment: 'pix', description: '' };
  quickEditor = { overlayId: 0, editingId: templateId, draft };
  const rec = pushOverlay({
    content: renderQuickEditorHtml({ draft, editing: Boolean(templateId) }),
    rootClass: 'overlay overlay--sheet',
    dismissible: true,
    initialFocus: '#quick-name',
    onClose: () => {
      quickEditor = null;
    },
  });
  if (quickEditor) quickEditor.overlayId = rec.id;
}

function showQuickError(message) {
  const el = document.getElementById('quick-form-error');
  if (!el) return;
  el.textContent = message;
  el.hidden = false;
}

function clearQuickError() {
  const el = document.getElementById('quick-form-error');
  if (!el) return;
  el.hidden = true;
  el.textContent = '';
}

async function handleQuickSubmit() {
  if (!quickEditor) return;
  const draft = { ...quickEditor.draft };
  const nameEl = document.getElementById('quick-name');
  const amountEl = document.getElementById('quick-amount');
  const descriptionEl = document.getElementById('quick-description');
  if (nameEl) draft.name = nameEl.value;
  if (amountEl) draft.amount = M.inputToCents(amountEl.value);
  if (descriptionEl) draft.description = descriptionEl.value;

  const validation = M.validateQuickTemplateDraft(draft);
  if (!validation.ok) {
    showQuickError(Object.values(validation.errors)[0]);
    return;
  }
  const submit = document.getElementById('quick-submit');
  if (submit?.disabled) return;
  const wasEditing = Boolean(quickEditor.editingId);
  const editingId = quickEditor.editingId;
  const overlayId = quickEditor.overlayId;
  const idleLabel = wasEditing ? 'Salvar atalho' : 'Criar atalho';
  if (submit) {
    submit.disabled = true;
    submit.textContent = 'Salvando…';
  }
  const result = wasEditing
    ? M.editQuickTemplate(state.quickTemplates, editingId, draft)
    : M.addQuickTemplate(state.quickTemplates, draft);
  if (result.error || !result.template) {
    if (submit) {
      submit.disabled = false;
      submit.textContent = idleLabel;
    }
    showQuickError(result.error ?? 'Não foi possível salvar o atalho.');
    return;
  }
  const saved = await persistAndSet({ ...state, quickTemplates: result.templates });
  if (!saved) {
    const retry = document.getElementById('quick-submit');
    if (retry) {
      retry.disabled = false;
      retry.textContent = idleLabel;
    }
    return;
  }
  requestCloseOverlay(overlayId, {
    after: () => {
      refreshQuickManagerDom({ focus: true });
      refreshQuickBarInForm();
      showToast(wasEditing ? 'Atalho atualizado.' : 'Atalho criado.');
    },
  });
}

async function deleteQuickTemplateById(templateId) {
  const index = state.quickTemplates.findIndex((item) => item.id === templateId);
  if (index === -1) return;
  const removed = state.quickTemplates[index];
  const saved = await persistAndSet({ ...state, quickTemplates: M.deleteQuickTemplate(state.quickTemplates, templateId) });
  if (!saved) return;
  refreshQuickManagerDom({ focus: true });
  refreshQuickBarInForm();
  showToast('Atalho excluído.', {
    action: {
      label: 'Desfazer',
      onClick: () => run(async () => {
        if (state.quickTemplates.some((item) => item.id === removed.id) || state.quickTemplates.length >= M.MAX_QUICK_TEMPLATES) return;
        const restored = state.quickTemplates.slice();
        restored.splice(Math.min(index, restored.length), 0, removed);
        const ok = await persistAndSet({ ...state, quickTemplates: restored });
        if (ok) {
          refreshQuickManagerDom({ focus: true });
          refreshQuickBarInForm();
          showToast('Atalho restaurado.');
        }
      }),
    },
  });
}

/* ------------------------------------------------------------------ */
/* Contas fixas (recorrências)                                         */
/* ------------------------------------------------------------------ */

function recurrenceRowHtml(rule) {
  const category = M.categoryFor('mensal', rule.category) ?? { label: 'Outros', icon: 'dots' };
  const payment = M.paymentFor(rule.payment)?.label ?? rule.payment;
  const dueText = rule.dueDay ? `vence dia ${rule.dueDay}` : 'sem dia de vencimento';
  const meta = [M.formatBRL(rule.amount), payment, dueText].join(' · ');
  const ended = rule.status === 'ended';
  return `<article class="manage-card${ended ? ' manage-card--ended' : ''}">
    <div class="manage-main">
      <span class="manage-icon" aria-hidden="true">${icon(category.icon, { size: 20 })}</span>
      <span class="manage-copy">
        <strong class="manage-title">${esc(category.label)}</strong>
        ${rule.description ? `<span class="manage-desc">${esc(rule.description)}</span>` : ''}
        <span class="manage-meta">${esc(meta)}</span>
        <span class="manage-tags">${ended ? `<span class="entry-tag entry-tag--month">Encerrada${rule.endedFromMonth ? ` em ${esc(M.monthLabel(rule.endedFromMonth, { includeYear: false }).toLowerCase())}` : ''}</span>` : repeatTagHtml()}</span>
      </span>
    </div>
    <div class="manage-actions">
      ${ended
    ? `<button type="button" class="btn btn-soft btn--small" data-action="recurrence-reactivate" data-id="${esc(rule.id)}">Reativar</button>`
    : `<button type="button" class="btn btn-soft btn--small" data-action="recurrence-edit" data-id="${esc(rule.id)}">Editar</button>
       <button type="button" class="btn btn-ghost btn--small" data-action="recurrence-end" data-id="${esc(rule.id)}">Encerrar</button>`}
    </div>
  </article>`;
}

function renderRecurringManagerSheetHtml() {
  const active = state.recurrences
    .filter((rule) => rule.status === 'active')
    .sort((a, b) => (a.createdAt - b.createdAt) || a.id.localeCompare(b.id));
  const ended = state.recurrences
    .filter((rule) => rule.status === 'ended')
    .sort((a, b) => {
      const monthA = a.endedFromMonth ?? '';
      const monthB = b.endedFromMonth ?? '';
      if (monthA !== monthB) return monthA < monthB ? 1 : -1;
      return b.updatedAt - a.updatedAt;
    });
  return `<section class="sheet sheet--manager" id="recurring-manager-sheet" role="dialog" aria-modal="true" aria-labelledby="recurring-manager-title">
    <div class="sheet-grabber" aria-hidden="true"></div>
    <header class="sheet-head">
      <div>
        <p class="eyebrow">Contas fixas</p>
        <h2 class="sheet-title" id="recurring-manager-title">Todo mês</h2>
      </div>
      <button type="button" class="icon-btn" data-action="close-overlay" aria-label="Fechar">${icon('close', { size: 20 })}</button>
    </header>
    <div class="sheet-scroll">
      <p class="sheet-lead">Contas que se repetem automaticamente. Você pode editar, pular um mês ou encerrar uma recorrência.</p>
      <div class="manager-block">
        <h3 class="manager-subtitle">Ativas <span class="manager-count">${active.length}</span></h3>
        ${active.length > 0
    ? `<div class="manage-list">${active.map(recurrenceRowHtml).join('')}</div>`
    : `<div class="empty empty--compact empty--manager">
          <span class="empty-icon" aria-hidden="true">${icon('repeat', { size: 26 })}</span>
          <p class="empty-title">Nenhuma conta fixa ativa.</p>
          <p class="empty-text">Ao lançar uma conta mensal, ative “Repetir todo mês” para criá-la aqui.</p>
        </div>`}
      </div>
      ${ended.length > 0 ? `<div class="manager-block manager-block--ended">
        <h3 class="manager-subtitle">Encerradas <span class="manager-count">${ended.length}</span></h3>
        <div class="manage-list">${ended.map(recurrenceRowHtml).join('')}</div>
      </div>` : ''}
    </div>
    <div class="sheet-footer sheet-footer--stack">
      <button type="button" class="btn btn-primary btn--block" data-action="recurrence-new">${icon('plus', { size: 18 })} Nova conta fixa</button>
      <button type="button" class="btn btn-ghost btn--block" data-action="close-overlay">Fechar</button>
    </div>
  </section>`;
}

function refreshRecurringManagerDom({ focus = false } = {}) {
  if (!recurringManager) return;
  const sheet = recurringManager.el.querySelector('#recurring-manager-sheet');
  if (!sheet) return;
  sheet.outerHTML = renderRecurringManagerSheetHtml();
  if (focus) {
    const target = recurringManager.el.querySelector('.sheet-head .icon-btn');
    try {
      target?.focus({ preventScroll: true });
    } catch {
      /* foco é apenas um extra */
    }
  }
}

function openRecurringManager() {
  const rec = pushOverlay({
    content: renderRecurringManagerSheetHtml(),
    rootClass: 'overlay overlay--sheet',
    dismissible: true,
    initialFocus: state.recurrences.length > 0 ? '[data-action="recurrence-edit"]' : '[data-action="recurrence-new"]',
    onClose: () => {
      recurringManager = null;
    },
  });
  recurringManager = { overlayId: rec.id, el: rec.el };
}

function ruleCategoryButtonsHtml(draft) {
  return M.MONTHLY_CATEGORIES.map((category) => `<button type="button" class="category-option${draft.category === category.id ? ' is-active' : ''}" data-action="rule-category" data-category="${category.id}" aria-pressed="${draft.category === category.id}">
    <span class="category-option-icon" aria-hidden="true">${icon(category.icon, { size: 21 })}</span>
    <span class="category-option-label">${esc(category.label)}</span>
  </button>`).join('');
}

function renderRecurrenceEditorHtml() {
  if (!recurrenceEditor) return '';
  const { draft, editingId, originalStartMonth } = recurrenceEditor;
  const editing = Boolean(editingId);
  return `<section class="sheet sheet--form sheet--rule" role="dialog" aria-modal="true" aria-labelledby="rule-editor-title">
    <div class="sheet-grabber" aria-hidden="true"></div>
    <header class="sheet-head">
      <div>
        <p class="eyebrow">Contas fixas</p>
        <h2 class="sheet-title" id="rule-editor-title">${editing ? 'Editar conta fixa' : 'Nova conta fixa'}</h2>
      </div>
      <button type="button" class="icon-btn" data-action="close-overlay" aria-label="Fechar">${icon('close', { size: 20 })}</button>
    </header>
    <form id="recurrence-form" class="entry-form" novalidate autocomplete="off">
      <div class="sheet-scroll form-scroll">
        <p class="form-alert" id="recurrence-form-error" role="alert" hidden></p>
        <div class="field">
          <label class="field-label" for="rule-amount">Valor</label>
          <div class="amount-field">
            <span class="amount-prefix" aria-hidden="true">R$</span>
            <input class="amount-input" id="rule-amount" type="text" inputmode="numeric" autocomplete="off" placeholder="0,00" value="${esc(M.centsToInput(draft.amount))}" maxlength="15" enterkeyhint="done" />
          </div>
        </div>
        <div class="field">
          <span class="field-label" id="rule-category-label">Categoria</span>
          <div class="category-grid" id="rule-category-grid" role="group" aria-labelledby="rule-category-label">${ruleCategoryButtonsHtml(draft)}</div>
        </div>
        <div class="field">
          <span class="field-label" id="rule-payment-label">Forma de pagamento</span>
          <div class="chip-grid" id="rule-payment-grid" role="group" aria-labelledby="rule-payment-label">
            ${M.PAYMENT_METHODS.map((payment) => `<button type="button" class="choice-chip${draft.payment === payment.id ? ' is-active' : ''}" data-action="rule-payment" data-payment="${payment.id}" aria-pressed="${draft.payment === payment.id}">${esc(payment.label)}</button>`).join('')}
          </div>
        </div>
        <div class="field">
          <label class="field-label" for="rule-description">Descrição <span class="field-optional">opcional</span></label>
          <input class="input" id="rule-description" type="text" maxlength="${M.MAX_DESCRIPTION_LENGTH}" placeholder="Ex.: conta de luz" value="${esc(draft.description)}" autocomplete="off" enterkeyhint="done" />
        </div>
        <div class="field">
          <label class="field-label" for="rule-due-day">Dia de vencimento <span class="field-optional">opcional</span></label>
          <input class="input input--short" id="rule-due-day" type="text" inputmode="numeric" pattern="[0-9]*" maxlength="2" placeholder="Ex.: 10" value="${esc(draft.dueDay ?? '')}" autocomplete="off" aria-describedby="rule-due-day-hint" />
          <p class="field-hint" id="rule-due-day-hint">De 1 a 31. Em meses mais curtos, cai no último dia do mês.</p>
        </div>
        <div class="field">
          <label class="field-label" for="rule-alert-lead">Aviso de vencimento</label>
          <div class="select-wrap">
            <select class="input select" id="rule-alert-lead" aria-describedby="rule-alert-hint">${alertOptionsHtml(draft.alertLead)}</select>
            ${icon('chevron-down', { size: 16, className: 'select-caret' })}
          </div>
          <p class="field-hint" id="rule-alert-hint">O destaque no app começa no período escolhido e continua até marcar como pago.</p>
        </div>
        <div class="field">
          <span class="field-label" id="rule-month-label">${editing ? 'Início da recorrência' : 'Começar em'}</span>
          ${editing
    ? `<p class="form-static" id="rule-month-value">${esc(M.monthLabel(originalStartMonth))}</p>`
    : `<div class="month-stepper" role="group" aria-labelledby="rule-month-label">
            <button type="button" class="stepper-btn" data-action="rule-month-step" data-delta="-1" aria-label="Mês anterior">${icon('chevron-left', { size: 20 })}</button>
            <strong class="month-stepper-value" id="rule-month-value" aria-live="polite">${esc(M.monthLabel(draft.month))}</strong>
            <button type="button" class="stepper-btn" data-action="rule-month-step" data-delta="1" aria-label="Próximo mês">${icon('chevron-right', { size: 20 })}</button>
          </div>`}
        </div>
        ${editing ? `<div class="form-note">${icon('info', { size: 16 })}<span>As mudanças valem a partir de ${esc(M.monthLabel(ui.viewMonth).toLowerCase())} e atualizam os lançamentos pendentes. Meses já pagos ficam como estão.</span></div>
        <button type="button" class="delete-link" data-action="ask-delete-rule" data-id="${esc(editingId)}">${icon('trash', { size: 17 })}<span>Excluir conta fixa do gerenciamento</span></button>` : ''}
      </div>
      <div class="sheet-footer">
        <button type="submit" class="btn btn-primary btn--large btn--block" id="rule-submit">${editing ? 'Salvar conta fixa' : 'Criar conta fixa'}</button>
      </div>
    </form>
  </section>`;
}

function openRecurrenceEditor(ruleId = null) {
  if (overlayStack.length === 0) return;
  const rule = ruleId ? state.recurrences.find((item) => item.id === ruleId) : null;
  if (ruleId && (!rule || rule.status !== 'active')) return;
  const draft = rule
    ? {
      amount: rule.amount,
      category: rule.category,
      payment: rule.payment,
      description: rule.description,
      dueDay: rule.dueDay ?? '',
      alertLead: M.normalizeAlertLead(rule.alertLead),
      month: rule.startMonth,
    }
    : {
      amount: 0,
      category: null,
      payment: 'pix',
      description: '',
      dueDay: '',
      alertLead: 1,
      month: ui.viewMonth,
    };
  recurrenceEditor = {
    overlayId: 0,
    editingId: ruleId,
    originalStartMonth: rule?.startMonth ?? null,
    draft,
  };
  const rec = pushOverlay({
    content: renderRecurrenceEditorHtml(),
    rootClass: 'overlay overlay--sheet',
    dismissible: true,
    initialFocus: '#rule-amount',
    onClose: () => {
      recurrenceEditor = null;
    },
  });
  if (recurrenceEditor) recurrenceEditor.overlayId = rec.id;
}

function showRecurrenceError(message) {
  const el = document.getElementById('recurrence-form-error');
  if (!el) return;
  el.textContent = message;
  el.hidden = false;
}

function clearRecurrenceError() {
  const el = document.getElementById('recurrence-form-error');
  if (!el) return;
  el.hidden = true;
  el.textContent = '';
}

function stepRuleMonth(delta) {
  if (!recurrenceEditor || recurrenceEditor.editingId) return;
  recurrenceEditor.draft.month = M.shiftMonth(recurrenceEditor.draft.month, delta);
  const value = document.getElementById('rule-month-value');
  if (value) value.textContent = M.monthLabel(recurrenceEditor.draft.month);
  clearRecurrenceError();
}

async function handleRecurrenceSubmit() {
  if (!recurrenceEditor) return;
  const draft = { ...recurrenceEditor.draft };
  const amountEl = document.getElementById('rule-amount');
  const descriptionEl = document.getElementById('rule-description');
  const dueEl = document.getElementById('rule-due-day');
  const alertEl = document.getElementById('rule-alert-lead');
  if (amountEl) draft.amount = M.inputToCents(amountEl.value);
  if (descriptionEl) draft.description = descriptionEl.value;
  if (dueEl) draft.dueDay = dueEl.value.trim();
  if (alertEl) draft.alertLead = Number(alertEl.value);

  const validation = M.validateEntryDraft({
    type: 'mensal',
    amount: draft.amount,
    category: draft.category,
    payment: draft.payment,
    description: draft.description,
    month: recurrenceEditor.editingId ? (recurrenceEditor.originalStartMonth ?? ui.viewMonth) : draft.month,
    status: 'pendente',
    dueDay: draft.dueDay,
    alertLead: draft.alertLead,
  });
  if (!validation.ok) {
    showRecurrenceError(Object.values(validation.errors)[0]);
    return;
  }

  const submit = document.getElementById('rule-submit');
  if (submit?.disabled) return;
  const wasEditing = Boolean(recurrenceEditor.editingId);
  const editingId = recurrenceEditor.editingId;
  const overlayId = recurrenceEditor.overlayId;
  const idleLabel = wasEditing ? 'Salvar conta fixa' : 'Criar conta fixa';
  if (submit) {
    submit.disabled = true;
    submit.textContent = 'Salvando…';
  }
  const now = Date.now();
  let nextState;
  let months = [todayMonth(), ui.viewMonth];
  if (wasEditing) {
    const existing = state.recurrences.find((rule) => rule.id === editingId);
    if (!existing) {
      if (submit) {
        submit.disabled = false;
        submit.textContent = idleLabel;
      }
      showRecurrenceError('Essa conta fixa não está mais disponível.');
      return;
    }
    const result = M.updateRecurrenceRule(
      state,
      editingId,
      { ...draft, startMonth: existing.startMonth },
      { fromMonth: ui.viewMonth, now },
    );
    nextState = { ...state, entries: result.entries, recurrences: result.recurrences };
  } else {
    const rule = M.createRecurrence({ ...draft, month: draft.month }, { now });
    nextState = { ...state, recurrences: [...state.recurrences, rule] };
    months = [todayMonth(), ui.viewMonth, draft.month];
  }
  nextState = materializeState(nextState, months, now);
  const saved = await persistAndSet(nextState);
  if (!saved) {
    const retry = document.getElementById('rule-submit');
    if (retry) {
      retry.disabled = false;
      retry.textContent = idleLabel;
    }
    return;
  }
  requestCloseOverlay(overlayId, {
    after: () => {
      refreshRecurringManagerDom({ focus: true });
      showToast(wasEditing ? 'Conta fixa atualizada.' : 'Conta fixa criada.');
    },
  });
}

function askEndRecurrence(ruleId) {
  const rule = state.recurrences.find((item) => item.id === ruleId && item.status === 'active');
  if (!rule) return;
  const category = M.categoryFor('mensal', rule.category) ?? { label: 'Conta fixa' };
  const fromMonth = todayMonth();
  const content = `<div class="dialog" role="alertdialog" aria-modal="true" aria-labelledby="end-recurrence-title" aria-describedby="end-recurrence-desc">
    <span class="dialog-icon dialog-icon--warm" aria-hidden="true">${icon('repeat', { size: 23 })}</span>
    <h2 class="dialog-title" id="end-recurrence-title">Encerrar recorrência?</h2>
    <p class="dialog-text" id="end-recurrence-desc"><strong>${esc(category.label)}</strong> · ${esc(M.formatBRL(rule.amount))}<br>A conta deixa de ser criada a partir de ${esc(M.monthLabel(fromMonth).toLowerCase())}. Os lançamentos anteriores ficam no histórico e os pendentes de meses futuros são removidos.</p>
    <div class="dialog-actions">
      <button type="button" class="btn btn-soft" data-action="close-overlay" data-autofocus>Cancelar</button>
      <button type="button" class="btn btn-danger" data-action="confirm-end-recurrence" data-id="${esc(rule.id)}">Encerrar</button>
    </div>
  </div>`;
  pushOverlay({
    content,
    rootClass: 'overlay overlay--center',
    dismissible: true,
    initialFocus: '[data-action="close-overlay"]',
  });
}

async function confirmEndRecurrence(ruleId) {
  const button = document.querySelector('[data-action="confirm-end-recurrence"]');
  if (button?.disabled) return;
  if (button) button.disabled = true;
  const result = M.endRecurrence(state, ruleId, todayMonth(), Date.now());
  const saved = await persistAndSet({ ...state, entries: result.entries, recurrences: result.recurrences });
  if (!saved) {
    const retry = document.querySelector('[data-action="confirm-end-recurrence"]');
    if (retry) retry.disabled = false;
    return;
  }
  const editorForRule = Boolean(recurrenceEditor && recurrenceEditor.editingId === ruleId);
  requestCloseOverlay(undefined, {
    after: () => {
      const finish = () => {
        refreshRecurringManagerDom({ focus: true });
        showToast('Recorrência encerrada.');
      };
      if (editorForRule && recurrenceEditor?.editingId === ruleId) {
        requestCloseOverlay(recurrenceEditor.overlayId, { after: finish });
      } else {
        finish();
      }
    },
  });
}

async function reactivateRecurrenceById(ruleId) {
  const rule = state.recurrences.find((item) => item.id === ruleId);
  if (!rule || rule.status !== 'ended') return;
  const now = Date.now();
  const fromMonth = todayMonth();
  let nextState = { ...state, ...M.reactivateRecurrence(state, ruleId, fromMonth, now) };
  nextState = materializeState(nextState, [todayMonth(), ui.viewMonth], now);
  const saved = await persistAndSet(nextState);
  if (!saved) return;
  refreshRecurringManagerDom({ focus: true });
  showToast('Recorrência reativada.');
}

function askDeleteRule(ruleId) {
  const rule = state.recurrences.find((item) => item.id === ruleId);
  if (!rule) return;
  const category = M.categoryFor('mensal', rule.category) ?? { label: 'Conta fixa' };
  const content = `<div class="dialog" role="alertdialog" aria-modal="true" aria-labelledby="delete-rule-title" aria-describedby="delete-rule-desc">
    <span class="dialog-icon dialog-icon--danger" aria-hidden="true">${icon('trash', { size: 23 })}</span>
    <h2 class="dialog-title" id="delete-rule-title">Excluir conta fixa?</h2>
    <p class="dialog-text" id="delete-rule-desc"><strong>${esc(category.label)}</strong> · ${esc(M.formatBRL(rule.amount))}<br>A regra de repetição será removida. Os lançamentos já criados continuam no histórico como lançamentos avulsos.</p>
    <div class="dialog-actions">
      <button type="button" class="btn btn-soft" data-action="close-overlay" data-autofocus>Cancelar</button>
      <button type="button" class="btn btn-danger" data-action="confirm-delete-rule" data-id="${esc(rule.id)}">Excluir</button>
    </div>
  </div>`;
  pushOverlay({
    content,
    rootClass: 'overlay overlay--center',
    dismissible: true,
    initialFocus: '[data-action="close-overlay"]',
  });
}

async function confirmDeleteRule(ruleId) {
  const button = document.querySelector('[data-action="confirm-delete-rule"]');
  if (button?.disabled) return;
  if (button) button.disabled = true;
  const result = M.deleteRecurrenceRule(state, ruleId);
  const saved = await persistAndSet({ ...state, entries: result.entries, recurrences: result.recurrences });
  if (!saved) {
    const retry = document.querySelector('[data-action="confirm-delete-rule"]');
    if (retry) retry.disabled = false;
    return;
  }
  const editorForRule = Boolean(recurrenceEditor && recurrenceEditor.editingId === ruleId);
  requestCloseOverlay(undefined, {
    after: () => {
      const finish = () => {
        refreshRecurringManagerDom({ focus: true });
        showToast('Conta fixa excluída do gerenciamento.');
      };
      if (editorForRule && recurrenceEditor?.editingId === ruleId) {
        requestCloseOverlay(recurrenceEditor.overlayId, { after: finish });
      } else {
        finish();
      }
    },
  });
}

/* ------------------------------------------------------------------ */
/* Comparar meses                                                      */
/* ------------------------------------------------------------------ */

const COMPACT_BRL = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
  notation: 'compact',
  maximumFractionDigits: 1,
});

function formatCompactBRL(cents) {
  try {
    return COMPACT_BRL.format((Number(cents) || 0) / 100).replace(/\u00a0/g, ' ');
  } catch {
    return M.formatBRL(cents);
  }
}

function comparePickerMonthGridHtml() {
  if (!comparePickerState) return '';
  const { year, side } = comparePickerState;
  const selected = side === 'a' ? ui.compareA : ui.viewMonth;
  const current = todayMonth();
  return MONTHS_SHORT.map((name, index) => {
    const month = `${year}-${String(index + 1).padStart(2, '0')}`;
    const active = month === selected;
    const isCurrent = month === current;
    const label = `${M.monthLabel(month)}${isCurrent ? ', mês atual' : ''}`;
    return `<button type="button" class="month-cell${active ? ' is-active' : ''}" data-action="compare-pick-month" data-month="${month}" aria-pressed="${active}" aria-label="${esc(label)}">
      <span class="month-cell-name">${name}</span>${active ? '<span class="month-cell-dot" aria-hidden="true"></span>' : ''}
    </button>`;
  }).join('');
}

function renderComparePickerHtml() {
  if (!comparePickerState) return '';
  const isA = comparePickerState.side === 'a';
  return `<section class="sheet sheet--picker" role="dialog" aria-modal="true" aria-labelledby="compare-picker-title">
    <div class="sheet-grabber" aria-hidden="true"></div>
    <header class="sheet-head">
      <div>
        <p class="eyebrow">Comparar meses</p>
        <h2 class="sheet-title" id="compare-picker-title">${isA ? 'Mês de referência' : 'Mês comparado'}</h2>
      </div>
      <button type="button" class="icon-btn" data-action="close-overlay" aria-label="Fechar">${icon('close', { size: 20 })}</button>
    </header>
    <div class="picker-scroll">
      <p class="picker-lead">${isA ? 'A base para comparar o mês principal.' : 'O mês exibido no resumo e nos detalhes.'}</p>
      <div class="year-stepper" role="group" aria-label="Escolher ano">
        <button type="button" class="stepper-btn" data-action="compare-picker-year" data-delta="-1" aria-label="Ano anterior">${icon('chevron-left', { size: 20 })}</button>
        <strong class="year-value" id="compare-picker-year-value" aria-live="polite">${comparePickerState.year}</strong>
        <button type="button" class="stepper-btn" data-action="compare-picker-year" data-delta="1" aria-label="Próximo ano">${icon('chevron-right', { size: 20 })}</button>
      </div>
      <div class="month-grid" id="compare-month-grid">${comparePickerMonthGridHtml()}</div>
      <button type="button" class="btn btn-soft btn--block picker-today" data-action="compare-picker-current">Escolher ${esc(M.monthLabel(todayMonth()))}</button>
    </div>
  </section>`;
}

function openComparePicker(side) {
  if (overlayStack.length > 0 || (side !== 'a' && side !== 'b')) return;
  const selected = side === 'a' ? ui.compareA : ui.viewMonth;
  comparePickerState = {
    side,
    overlayId: 0,
    year: M.parseMonth(selected)?.year ?? M.parseMonth(todayMonth()).year,
  };
  const rec = pushOverlay({
    content: renderComparePickerHtml(),
    rootClass: 'overlay overlay--sheet',
    dismissible: true,
    initialFocus: '.overlay--sheet .month-cell.is-active, .overlay--sheet .month-cell',
    onClose: () => {
      comparePickerState = null;
    },
  });
  if (comparePickerState) comparePickerState.overlayId = rec.id;
}

function updateComparePickerDom() {
  if (!comparePickerState) return;
  const yearEl = document.getElementById('compare-picker-year-value');
  const grid = document.getElementById('compare-month-grid');
  if (yearEl) yearEl.textContent = String(comparePickerState.year);
  if (grid) grid.innerHTML = comparePickerMonthGridHtml();
}

function stepComparePickerYear(delta) {
  if (!comparePickerState) return;
  comparePickerState.year = Math.min(2100, Math.max(2000, comparePickerState.year + delta));
  updateComparePickerDom();
}

function pickCompareMonthFromPicker(month) {
  if (!comparePickerState || !M.isValidMonth(month)) return;
  const { overlayId, side } = comparePickerState;
  comparePickerState.year = M.parseMonth(month).year;
  updateComparePickerDom();
  requestCloseOverlay(overlayId, {
    after: () => run(() => applyCompareMonths(side, month)),
  });
}

function compareDeltaParts(delta, referenceLabel) {
  if (!delta || delta.diff === 0) {
    return { diff: 0, tone: 'flat', main: 'Sem diferença', sub: `Igual a ${referenceLabel}` };
  }
  const isUp = delta.diff > 0;
  const direction = isUp ? 'mais' : 'menos';
  const sign = isUp ? '+' : '−';
  let sub;
  const referenceLower = referenceLabel.toLowerCase();
  if (delta.isNew) sub = `Sem gastos em ${referenceLower}`;
  else if (delta.percent !== null && delta.percent !== 0) sub = `${Math.abs(delta.percent)}% ${direction} que em ${referenceLower}`;
  else sub = `${direction} que em ${referenceLower}`;
  return {
    diff: delta.diff,
    tone: isUp ? 'up' : 'down',
    main: `${sign} ${M.formatBRL(Math.abs(delta.diff))}`,
    sub,
  };
}

function rhythmChartHtml(comparison) {
  const { rhythm, labels } = comparison;
  const maxDay = Math.max(1, rhythm.endDayB, rhythm.endDayA);
  const maxValue = Math.max(1, rhythm.maxValue);
  const left = 52;
  const right = 304;
  const top = 18;
  const bottom = 154;
  const plotW = right - left;
  const plotH = bottom - top;
  const xFor = (day) => left + (maxDay <= 1 ? 0 : ((day - 1) / (maxDay - 1)) * plotW);
  const yFor = (amount) => bottom - (Math.max(0, Math.min(1, amount / maxValue)) * plotH);
  const pathFor = (series) => (series ?? [])
    .map((point, index) => `${index === 0 ? 'M' : 'L'} ${xFor(point.day).toFixed(1)} ${yFor(point.amount).toFixed(1)}`)
    .join(' ');
  const pathA = pathFor(rhythm.a);
  const pathB = pathFor(rhythm.b);
  const lastA = rhythm.a?.[rhythm.a.length - 1];
  const lastB = rhythm.b?.[rhythm.b.length - 1];
  const areaB = pathB && lastB
    ? `${pathB} L ${xFor(lastB.day).toFixed(1)} ${bottom} L ${xFor(1).toFixed(1)} ${bottom} Z`
    : '';
  const gridLines = [0, 0.5, 1].map((ratio) => {
    const y = yFor(maxValue * ratio);
    return `<line x1="${left}" y1="${y.toFixed(1)}" x2="${right}" y2="${y.toFixed(1)}" stroke="var(--line)" stroke-width="1" />
      <text x="${left - 8}" y="${(y + 3).toFixed(1)}" text-anchor="end" font-size="9" fill="var(--ink-faint)">${esc(formatCompactBRL(maxValue * ratio))}</text>`;
  }).join('');
  const dayMarks = [...new Set([1, Math.max(1, Math.ceil(maxDay / 2)), maxDay])];
  const dayLabels = dayMarks.map((day) => {
    const anchor = day === 1 ? 'start' : day === maxDay ? 'end' : 'middle';
    return `<text x="${xFor(day).toFixed(1)}" y="174" text-anchor="${anchor}" font-size="10" fill="var(--ink-faint)">${day === 1 ? 'Dia 1' : `Dia ${day}`}</text>`;
  }).join('');
  const desc = rhythm.mode === 'today'
    ? `Até o dia ${rhythm.sharedDay}, ${labels.b.toLowerCase()} acumulou ${M.formatBRL(rhythm.bCompared)} e ${labels.a.toLowerCase()}, ${M.formatBRL(rhythm.aCompared)}.`
    : `${labels.b.toLowerCase()} terminou em ${M.formatBRL(comparison.totals.b.total)} e ${labels.a.toLowerCase()}, em ${M.formatBRL(comparison.totals.a.total)}.`;
  return `<figure class="compare-card chart-card">
    <div class="chart-head">
      <div>
        <h3 class="chart-title" id="rhythm-chart-title">Ritmo acumulado</h3>
        <p class="chart-sub">${rhythm.mode === 'today' ? `Até o dia ${rhythm.sharedDay} nos dois meses` : 'Meses completos, dia a dia'}</p>
      </div>
    </div>
    <div class="chart-legend" aria-hidden="true">
      <span class="legend-item"><span class="legend-swatch legend-swatch--b"></span><span><strong>${esc(labels.b)}</strong> ${esc(M.formatBRL(comparison.totals.b.total))}</span></span>
      <span class="legend-item"><span class="legend-swatch legend-swatch--a"></span><span><strong>${esc(labels.a)}</strong> ${esc(M.formatBRL(comparison.totals.a.total))}</span></span>
    </div>
    <svg class="rhythm-svg" viewBox="0 0 320 184" role="img" aria-labelledby="rhythm-chart-title rhythm-chart-desc" preserveAspectRatio="xMidYMid meet">
      <title id="rhythm-chart-title">Ritmo acumulado de gastos</title>
      <desc id="rhythm-chart-desc">${esc(desc)}</desc>
      ${gridLines}
      ${areaB ? `<path d="${areaB}" fill="var(--accent-soft)" opacity="0.65" />` : ''}
      ${pathA ? `<path d="${pathA}" fill="none" stroke="var(--warm)" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="4 5" />` : ''}
      ${pathB ? `<path d="${pathB}" fill="none" stroke="var(--accent)" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" />` : ''}
      ${lastA ? `<circle cx="${xFor(lastA.day).toFixed(1)}" cy="${yFor(lastA.amount).toFixed(1)}" r="3.6" fill="var(--surface)" stroke="var(--warm)" stroke-width="2.2" />` : ''}
      ${lastB ? `<circle cx="${xFor(lastB.day).toFixed(1)}" cy="${yFor(lastB.amount).toFixed(1)}" r="3.8" fill="var(--surface)" stroke="var(--accent)" stroke-width="2.4" />` : ''}
      ${dayLabels}
    </svg>
    <figcaption class="chart-caption">${rhythm.mode === 'today' ? `Comparação justa: os dois meses entram até o dia ${rhythm.sharedDay}.` : 'Os dois meses estão completos.'}</figcaption>
  </figure>`;
}

function compareGoalSectionHtml(comparison) {
  const { goal, totals, labels, bIsCurrent } = comparison;
  const value = goal.value;
  const progress = goal.progress;
  const projection = goal.projection;
  let goalHtml;
  if (value && progress) {
    const barWidth = Math.max(0, Math.min(100, progress.clampedPercent));
    const caption = progress.exceeded
      ? `Passou ${M.formatBRL(Math.abs(progress.remaining))} da meta.`
      : progress.met
        ? 'Meta atingida neste mês.'
        : `Faltam ${M.formatBRL(progress.remaining)} para a meta (${progress.percent}% usado).`;
    goalHtml = `<div class="goal-block">
      <div class="goal-line"><span>Meta de ${esc(labels.b.toLowerCase())}</span><strong>${esc(M.formatBRL(value))}</strong></div>
      <div class="progress-track" role="progressbar" aria-label="Progresso em relação à meta" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(barWidth)}" aria-valuetext="${esc(`${M.formatBRL(totals.b.total)} de ${M.formatBRL(value)}, ${progress.percent}%`)}"><span class="progress-fill${progress.exceeded ? ' progress-fill--warm' : ''}" style="width:${barWidth.toFixed(1)}%"></span></div>
      <p class="goal-caption">${esc(caption)}</p>
    </div>`;
  } else {
    goalHtml = `<div class="goal-empty">
      <p class="compare-empty-line">Nenhuma meta mensal definida.</p>
      <button type="button" class="btn btn-soft btn--small" data-action="edit-goal">Definir uma meta</button>
    </div>`;
  }
  let projectionHtml = '';
  if (projection) {
    let projectionNote = `Com base no ritmo dos ${projection.elapsedDays} primeiros dias do mês.`;
    if (projection.goal) {
      const diff = projection.projectedTotal - projection.goal;
      projectionNote += diff > 0
        ? ` No ritmo atual, ficaria ${M.formatBRL(diff)} acima da meta.`
        : diff < 0
          ? ` No ritmo atual, ficaria ${M.formatBRL(Math.abs(diff))} abaixo da meta.`
          : ' No ritmo atual, fecharia exatamente na meta.';
    }
    projectionHtml = `<div class="projection-block">
      <div class="projection-line"><span>Projeção até o fim do mês</span><strong>${esc(M.formatBRL(projection.projectedTotal))}</strong></div>
      <p class="field-hint">${esc(projectionNote)}</p>
    </div>`;
  }
  return `<section class="section" aria-labelledby="compare-goal-title">
    <div class="section-head">
      <h2 class="section-title" id="compare-goal-title">Meta e projeção</h2>
      ${value ? '<button type="button" class="text-btn" data-action="edit-goal">Editar meta</button>' : ''}
    </div>
    <div class="compare-card goal-card">
      ${goalHtml}
      ${projectionHtml}
      ${!bIsCurrent && !value ? `<p class="field-hint">Escolha o mês atual como comparado para ver a projeção do ritmo.</p>` : ''}
    </div>
  </section>`;
}

function compareCategoriesSectionHtml(comparison) {
  const categories = M.groupTopCategories(comparison.categories.b, 5);
  const body = categories.length > 0
    ? `<div class="cat-list">${categories.map((category) => {
      const barWidth = Math.max(2, Math.round(category.share * 100));
      const diffHtml = category.diff === 0
        ? '<span class="cat-diff">sem mudança</span>'
        : `<span class="cat-diff cat-diff--${category.diff > 0 ? 'up' : 'down'}">${category.diff > 0 ? '+' : '−'}${esc(M.formatBRL(Math.abs(category.diff)))}</span>`;
      const othersNote = category.isOthers ? `<span class="cat-others">${plural(category.partsCount, 'categoria', 'categorias')}</span>` : '';
      return `<button type="button" class="cat-row" data-action="open-category-detail" data-category="${esc(category.id)}" data-others="${category.isOthers ? '1' : '0'}" aria-label="${esc(`Ver lançamentos de ${category.label}: ${M.formatBRL(category.amount)}, ${category.sharePercent}% do mês`)}">
        <span class="cat-row-top">
          <span class="cat-name"><span class="entry-icon tone--${category.isOthers ? 'others' : 'category'}" aria-hidden="true">${icon(category.icon, { size: 19 })}</span><strong>${esc(category.label)}</strong>${othersNote}</span>
          <span class="cat-amount">${esc(M.formatBRL(category.amount))}</span>
        </span>
        <span class="cat-bar" aria-hidden="true"><span style="width:${barWidth}%"></span></span>
        <span class="cat-meta"><span>${category.sharePercent}% do mês</span>${diffHtml}</span>
      </button>`;
    }).join('')}</div>`
    : '<p class="compare-empty-line">Sem gastos categorizados neste mês.</p>';
  return `<section class="section" aria-labelledby="compare-cat-title">
    <div class="section-head">
      <h2 class="section-title" id="compare-cat-title">Categorias em ${esc(M.monthLabel(comparison.b, { includeYear: false }).toLowerCase())}</h2>
      <span class="section-meta">${esc(plural(comparison.totals.b.totalCount, 'lançamento', 'lançamentos'))}</span>
    </div>
    <div class="compare-card cat-card">
      ${body}
      <p class="chart-caption">Toque em uma categoria para ver os lançamentos do mês.</p>
    </div>
  </section>`;
}

function comparePaymentsSectionHtml(comparison) {
  const { payments, labels, totals } = comparison;
  const total = totals.b.total;
  const rows = payments.b.map((payment) => {
    const fill = payment.amount > 0 ? Math.max(2, Math.round(payment.share * 100)) : 0;
    const countText = plural(payment.count, 'lançamento', 'lançamentos');
    return `<div class="pay-method-row">
      <div class="pay-method-head">
        <span class="pay-method-name">${esc(payment.label)}</span>
        <strong class="pay-method-value">${esc(M.formatBRL(payment.amount))}</strong>
      </div>
      <span class="pay-method-bar" aria-hidden="true"><span style="width:${fill}%"></span></span>
      <span class="pay-method-meta">${esc(countText)} · ${payment.sharePercent}% do total</span>
    </div>`;
  }).join('');
  const summary = payments.summary;
  const caption = total === 0
    ? `Sem gastos em ${labels.b.toLowerCase()}.`
    : `À vista (Pix e Débito): ${M.formatBRL(summary.nowTotal)} em ${plural(summary.nowCount, 'lançamento', 'lançamentos')}. No Crédito: ${M.formatBRL(summary.creditTotal)} em ${plural(summary.creditCount, 'lançamento', 'lançamentos')}.`;
  return `<section class="section" aria-labelledby="compare-payment-title">
    <div class="section-head">
      <h2 class="section-title" id="compare-payment-title">Formas de pagamento</h2>
      <span class="section-meta">${esc(labels.b)}</span>
    </div>
    <div class="compare-card pay-card">
      <div class="pay-method-list">${rows}</div>
      <p class="pay-caption">${esc(caption)}</p>
    </div>
  </section>`;
}

function compareSixMonthsSectionHtml(comparison) {
  const months = comparison.months.slice().reverse();
  const maxTotal = Math.max(1, ...comparison.months.map((month) => month.total));
  const rows = months.map((month) => {
    const selected = month.month === comparison.b;
    const fill = month.total > 0 ? Math.max(2, Math.round((month.total / maxTotal) * 100)) : 0;
    const [year, monthNumber] = month.month.split('-');
    const shortYear = year.slice(2);
    return `<button type="button" class="six-row${selected ? ' is-selected' : ''}" data-action="jump-compare-month" data-month="${month.month}" aria-label="${esc(`${month.label}: ${M.formatBRL(month.total)}${selected ? '. Mês comparado' : '. Usar como mês comparado'}`)}">
      <span class="six-label">${esc(M.monthShort(month.month))}<span class="six-year">${esc(shortYear)}</span></span>
      <span class="six-bar" aria-hidden="true"><span style="width:${fill}%"></span></span>
      <span class="six-value">${esc(M.formatBRL(month.total))}</span>
    </button>`;
  }).join('');
  return `<section class="section" aria-labelledby="compare-six-title">
    <div class="section-head">
      <h2 class="section-title" id="compare-six-title">Últimos 6 meses</h2>
      <span class="section-meta">até ${esc(M.monthLabel(comparison.b, { includeYear: false }).toLowerCase())}</span>
    </div>
    <div class="compare-card six-card">
      <div class="six-list">${rows}</div>
      <p class="chart-caption">Toque em um mês para usá-lo como mês comparado.</p>
    </div>
  </section>`;
}

function compareIncomeSectionHtml(comparison) {
  const { income, totals, labels } = comparison;
  let body;
  if (income.b !== null) {
    const left = income.leftB;
    const caption = left >= 0
      ? `Você usou ${income.spentPercentB}% da renda e sobraram ${M.formatBRL(left)}.`
      : `Os gastos passaram da renda em ${M.formatBRL(Math.abs(left))}.`;
    const compareText = income.a !== null && income.leftA !== null
      ? ` Em ${labels.a.toLowerCase()}, a sobra foi ${M.formatBRL(income.leftA)}.`
      : '';
    body = `<div class="income-lines">
      <div class="income-line"><span>Renda de ${esc(M.monthLabel(comparison.b, { includeYear: false }).toLowerCase())}</span><strong>${esc(M.formatBRL(income.b))}</strong></div>
      <div class="income-line"><span>Gastos do mês</span><span>${esc(M.formatBRL(totals.b.total))}</span></div>
      <div class="income-line income-line--total"><span>Sobra</span><strong class="${left < 0 ? 'is-negative' : ''}">${esc(M.formatBRL(left))}</strong></div>
    </div>
    <p class="field-hint">${esc(caption + compareText)}</p>`;
  } else {
    body = `<p class="compare-empty-line">Renda de ${esc(M.monthLabel(comparison.b, { includeYear: false }).toLowerCase())} não informada.</p>
      <p class="field-hint">Opcional: informe a renda do mês para ver quanto sobrou. Ela fica guardada só neste aparelho.</p>`;
  }
  return `<section class="section" aria-labelledby="compare-income-title">
    <div class="section-head">
      <h2 class="section-title" id="compare-income-title">Renda e sobra</h2>
      <span class="section-meta">${esc(labels.b)}</span>
    </div>
    <div class="compare-card income-card">
      ${body}
      <button type="button" class="btn btn-soft btn--small" data-action="open-income-editor">${income.b !== null ? 'Editar renda' : 'Informar renda'}</button>
    </div>
  </section>`;
}

function renderComparar() {
  const monthA = ui.compareA;
  const monthB = ui.viewMonth;
  const comparison = M.compareMonths(state, monthA, monthB, { todayISO: M.getTodayISO() });
  const { labels, rhythm, goal, hasData } = comparison;
  const pick = (side, label, month) => {
    const parsed = M.parseMonth(month);
    const name = M.monthLabel(month, { includeYear: false });
    const full = M.monthLabel(month);
    return `<button type="button" class="compare-pick" data-action="open-compare-picker" data-side="${side}" aria-label="${esc(`${label}: ${full}. Toque para trocar.`)}">
      <span class="compare-pick-label">${label}</span>
      <span class="compare-pick-value"><strong>${esc(name)}</strong><span class="compare-pick-year">${esc(parsed?.year ?? '')}</span></span>
      ${icon('chevron-down', { size: 16, className: 'compare-pick-caret' })}
    </button>`;
  };

  let content = '';
  if (comparison.sameMonth) {
    content += `<div class="compare-warning" role="status">${icon('info', { size: 18 })}<span>Você escolheu o mesmo mês nos dois lados. Troque um deles para comparar meses diferentes.</span></div>`;
  }
  if (!hasData.any) {
    content += `<div class="empty compare-empty">
      <span class="empty-icon" aria-hidden="true">${icon('chart', { size: 28 })}</span>
      <p class="empty-title">Sem lançamentos nesses meses.</p>
      <p class="empty-text">Lance um gasto ou escolha outros meses para comparar.</p>
      <button type="button" class="btn btn-primary" data-action="new-entry" data-type="diario">${icon('plus', { size: 18 })} Lançar gasto</button>
    </div>`;
  } else {
    const heroDelta = comparison.sameMonth
      ? { diff: 0, tone: 'flat', main: 'Mesmo mês', sub: 'Escolha meses diferentes para comparar' }
      : compareDeltaParts(rhythm.deltaCompared, labels.a);
    const compareNote = rhythm.mode === 'today'
      ? `Mesmo período: até o dia ${rhythm.sharedDay} nos dois meses. Em ${labels.a.toLowerCase()}, esse período soma ${M.formatBRL(rhythm.aCompared)}.`
      : `Meses completos. Em ${labels.a.toLowerCase()}, o total foi ${M.formatBRL(rhythm.aCompared)}.`;
    const pendingNote = comparison.pending.count > 0
      ? ` ${plural(comparison.pending.count, 'conta mensal pendente', 'contas mensais pendentes')} em ${labels.b.toLowerCase()} (${M.formatBRL(comparison.pending.amount)}).`
      : '';
    content += `<section class="compare-hero" aria-labelledby="compare-hero-title">
      <div class="compare-hero-top">
        <div>
          <p class="eyebrow">${rhythm.mode === 'today' ? `Ritmo até o dia ${rhythm.endDayB}` : 'Mês fechado'}</p>
          <h2 class="compare-hero-title" id="compare-hero-title">${esc(labels.b)}</h2>
        </div>
        <span class="compare-delta-pill compare-delta-pill--${heroDelta.tone}">${esc(heroDelta.main)}</span>
      </div>
      <p class="compare-hero-amount">${esc(M.formatBRL(rhythm.bCompared))}</p>
      <p class="compare-hero-delta"><strong class="compare-delta-main compare-delta-main--${heroDelta.tone}">${heroDelta.diff === 0 ? '' : icon(heroDelta.diff > 0 ? 'arrow-up' : 'arrow-down', { size: 15 })}${esc(heroDelta.main)}</strong><span>${esc(heroDelta.sub)}</span></p>
      <p class="compare-hero-note">${esc(compareNote + pendingNote)}</p>
    </section>
    ${compareGoalSectionHtml(comparison)}
    <section class="section" aria-labelledby="compare-rhythm-title">
      <div class="section-head">
        <h2 class="section-title" id="compare-rhythm-title">Ritmo no mês</h2>
        <span class="section-meta">acumulado</span>
      </div>
      ${rhythmChartHtml(comparison)}
    </section>
    ${compareCategoriesSectionHtml(comparison)}
    ${comparePaymentsSectionHtml(comparison)}
    ${compareSixMonthsSectionHtml(comparison)}
    ${compareIncomeSectionHtml(comparison)}
    <section class="section compare-export-section" aria-labelledby="compare-export-title">
      <div class="compare-export">
        <div class="export-copy">
          <span class="export-icon" aria-hidden="true">${icon('image', { size: 22 })}</span>
          <div>
            <h2 class="export-title" id="compare-export-title">Resumo do mês em imagem</h2>
            <p class="export-text">Gere um PNG 1080 × 1350 px com os principais números de ${esc(M.monthLabel(monthB, { includeYear: false }).toLowerCase())} para compartilhar ou guardar.</p>
          </div>
        </div>
        <button type="button" class="btn btn-primary btn--block" id="export-summary-btn" data-action="export-summary-image"${imageExportBusy ? ' disabled' : ''}>${imageExportBusy ? 'Gerando imagem…' : `${icon('image', { size: 18 })} Exportar imagem`}</button>
      </div>
    </section>`;
  }

  return `<header class="screen-head">
      <p class="eyebrow">Ritmo e comparação</p>
      <h1 class="screen-title">Comparar</h1>
    </header>
    <div class="compare-pickers" aria-label="Meses comparados">
      ${pick('a', 'Referência', monthA)}
      <span class="compare-vs" aria-hidden="true">${icon('arrow-right', { size: 16 })}</span>
      ${pick('b', 'Comparado', monthB)}
    </div>
    ${content}`;
}

function openCategoryDetail(categoryId, isOthers = false) {
  const month = ui.viewMonth;
  const comparison = M.compareMonths(state, ui.compareA, month, { todayISO: M.getTodayISO() });
  let title = 'Categoria';
  let entries = [];
  let total = 0;
  let iconName = 'dots';
  if (isOthers) {
    const grouped = M.groupTopCategories(comparison.categories.b, 5);
    const topIds = new Set(grouped.filter((category) => !category.isOthers).map((category) => category.id));
    entries = state.entries
      .filter((entry) => M.monthOf(entry) === month && !topIds.has(entry.category))
      .sort((a, b) => {
        const dateA = a.type === 'diario' ? a.date : `${a.month}-01`;
        const dateB = b.type === 'diario' ? b.date : `${b.month}-01`;
        if (dateA !== dateB) return dateA < dateB ? 1 : -1;
        return b.createdAt - a.createdAt;
      });
    title = 'Outras';
    total = entries.reduce((sum, entry) => sum + entry.amount, 0);
  } else {
    const category = comparison.categories.b.find((item) => item.id === categoryId);
    title = category?.label
      ?? M.categoryFor('mensal', categoryId)?.label
      ?? M.categoryFor('diario', categoryId)?.label
      ?? 'Categoria';
    iconName = category?.icon ?? 'dots';
    entries = M.entriesByCategory(state.entries, month, categoryId);
    total = entries.reduce((sum, entry) => sum + entry.amount, 0);
  }
  const todayISO = M.getTodayISO();
  const content = `<section class="sheet sheet--detail" role="dialog" aria-modal="true" aria-labelledby="category-detail-title">
    <div class="sheet-grabber" aria-hidden="true"></div>
    <header class="sheet-head">
      <div>
        <p class="eyebrow">${esc(M.monthLabel(month))}</p>
        <h2 class="sheet-title" id="category-detail-title"><span class="detail-title-icon" aria-hidden="true">${icon(iconName, { size: 21 })}</span>${esc(title)}</h2>
      </div>
      <button type="button" class="icon-btn" data-action="close-overlay" aria-label="Fechar">${icon('close', { size: 20 })}</button>
    </header>
    <div class="sheet-scroll">
      <div class="detail-summary">
        <span>${esc(plural(entries.length, 'lançamento', 'lançamentos'))}</span>
        <strong>${esc(M.formatBRL(total))}</strong>
      </div>
      ${entries.length > 0
    ? `<div class="entry-list">${entries.map((entry) => entryRow(entry, { todayISO })).join('')}</div>`
    : `<div class="empty empty--compact"><span class="empty-icon" aria-hidden="true">${icon(iconName, { size: 26 })}</span><p class="empty-title">Nenhum lançamento aqui.</p></div>`}
    </div>
    <div class="sheet-footer">
      <button type="button" class="btn btn-ghost btn--block" data-action="close-overlay">Fechar</button>
    </div>
  </section>`;
  pushOverlay({
    content,
    rootClass: 'overlay overlay--sheet',
    dismissible: true,
    initialFocus: '.sheet-head .icon-btn',
  });
}

function renderIncomeEditorHtml() {
  if (!incomeEditor) return '';
  const { month, draft } = incomeEditor;
  const hasExisting = state.incomes?.[month] > 0;
  return `<section class="sheet sheet--form sheet--income" role="dialog" aria-modal="true" aria-labelledby="income-editor-title">
    <div class="sheet-grabber" aria-hidden="true"></div>
    <header class="sheet-head">
      <div>
        <p class="eyebrow">Renda do mês</p>
        <h2 class="sheet-title" id="income-editor-title">${esc(M.monthLabel(month))}</h2>
      </div>
      <button type="button" class="icon-btn" data-action="close-overlay" aria-label="Fechar">${icon('close', { size: 20 })}</button>
    </header>
    <form id="income-form" class="entry-form" novalidate autocomplete="off">
      <div class="sheet-scroll form-scroll">
        <p class="form-alert" id="income-form-error" role="alert" hidden></p>
        <p class="sheet-lead">Opcional. A renda fica guardada só neste aparelho e é usada para mostrar quanto sobrou no mês.</p>
        <div class="field">
          <label class="field-label" for="income-amount">Renda de ${esc(M.monthLabel(month, { includeYear: false }).toLowerCase())}</label>
          <div class="amount-field">
            <span class="amount-prefix" aria-hidden="true">R$</span>
            <input class="amount-input" id="income-amount" type="text" inputmode="numeric" autocomplete="off" placeholder="0,00" value="${esc(M.centsToInput(draft.amount))}" maxlength="15" enterkeyhint="done" />
          </div>
          <p class="field-hint">Deixe em branco ou zero para remover a renda deste mês.</p>
        </div>
      </div>
      <div class="sheet-footer sheet-footer--stack">
        <button type="submit" class="btn btn-primary btn--large btn--block" id="income-submit">Salvar renda</button>
        ${hasExisting ? `<button type="button" class="btn btn-ghost btn--block" data-action="remove-income">Remover renda</button>` : ''}
      </div>
    </form>
  </section>`;
}

function openIncomeEditor() {
  if (overlayStack.length > 0) return;
  const month = ui.viewMonth;
  incomeEditor = {
    overlayId: 0,
    month,
    draft: { amount: state.incomes?.[month] ?? 0 },
  };
  const rec = pushOverlay({
    content: renderIncomeEditorHtml(),
    rootClass: 'overlay overlay--sheet',
    dismissible: true,
    initialFocus: '#income-amount',
    onClose: () => {
      incomeEditor = null;
    },
  });
  if (incomeEditor) incomeEditor.overlayId = rec.id;
}

function showIncomeError(message) {
  const el = document.getElementById('income-form-error');
  if (!el) return;
  el.textContent = message;
  el.hidden = false;
}

function clearIncomeError() {
  const el = document.getElementById('income-form-error');
  if (!el) return;
  el.hidden = true;
  el.textContent = '';
}

async function handleIncomeSubmit() {
  if (!incomeEditor) return;
  const amountEl = document.getElementById('income-amount');
  const cents = M.inputToCents(amountEl?.value ?? '');
  if (cents > M.MAX_AMOUNT_CENTS) {
    showIncomeError('Esse valor passa do limite permitido.');
    return;
  }
  const { month, overlayId } = incomeEditor;
  const submit = document.getElementById('income-submit');
  if (submit?.disabled) return;
  if (submit) {
    submit.disabled = true;
    submit.textContent = 'Salvando…';
  }
  const nextIncomes = M.setMonthlyIncome(state.incomes, month, cents > 0 ? cents : null);
  const saved = await persistAndSet({ ...state, incomes: nextIncomes });
  if (!saved) {
    const retry = document.getElementById('income-submit');
    if (retry) {
      retry.disabled = false;
      retry.textContent = 'Salvar renda';
    }
    return;
  }
  requestCloseOverlay(overlayId, {
    after: () => showToast(cents > 0 ? 'Renda do mês salva.' : 'Renda do mês removida.'),
  });
}

async function removeIncome() {
  if (!incomeEditor) return;
  const { month, overlayId } = incomeEditor;
  const button = document.querySelector('[data-action="remove-income"]');
  if (button?.disabled) return;
  if (button) button.disabled = true;
  const saved = await persistAndSet({
    ...state,
    incomes: M.setMonthlyIncome(state.incomes, month, null),
  });
  if (!saved) {
    const retry = document.querySelector('[data-action="remove-income"]');
    if (retry) retry.disabled = false;
    return;
  }
  requestCloseOverlay(overlayId, { after: () => showToast('Renda do mês removida.') });
}

/* ------------------------------------------------------------------ */
/* Resumo do mês em imagem (PNG 1080 × 1350)                           */
/* ------------------------------------------------------------------ */

const SUMMARY_PALETTE = Object.freeze({
  bg: '#F3EFE5',
  surface: '#FBF8F2',
  track: '#E3DCCF',
  ink: '#1D211B',
  soft: '#5D6157',
  faint: '#7D8075',
  accent: '#2D624B',
  accentSoft: '#DCE8DC',
  warm: '#B15C3D',
  warmSoft: '#F2DED2',
  daily: '#B4905B',
  dailySoft: '#EDE2CE',
  onAccent: '#FBF8F1',
  line: 'rgba(29, 33, 27, 0.12)',
});

function canvasRoundRectPath(ctx, x, y, width, height, radius) {
  const r = Math.max(0, Math.min(radius, width / 2, height / 2));
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + width - r, y);
  ctx.quadraticCurveTo(x + width, y, x + width, y + r);
  ctx.lineTo(x + width, y + height - r);
  ctx.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
  ctx.lineTo(x + r, y + height);
  ctx.quadraticCurveTo(x, y + height, x, y + height - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function canvasSetFont(ctx, { weight = 500, size = 32, family = 'ui' } = {}) {
  const stack = family === 'display'
    ? '"Fraunces Variable", Georgia, "Times New Roman", serif'
    : '"DM Sans Variable", "Segoe UI", Arial, sans-serif';
  ctx.font = `${weight} ${size}px ${stack}`;
}

function canvasFitFont(ctx, text, maxWidth, { weight = 500, size = 32, minSize = 18, family = 'ui' } = {}) {
  let current = size;
  while (current > minSize) {
    canvasSetFont(ctx, { weight, size: current, family });
    if (ctx.measureText(text).width <= maxWidth) return current;
    current -= 2;
  }
  canvasSetFont(ctx, { weight, size: minSize, family });
  return minSize;
}

function canvasLetterSpacing(ctx, value) {
  if ('letterSpacing' in ctx) {
    try {
      ctx.letterSpacing = value;
    } catch {
      /* recurso visual extra */
    }
  }
}

function drawSummaryBrandMark(ctx, x, y, size) {
  const P = SUMMARY_PALETTE;
  ctx.save();
  canvasRoundRectPath(ctx, x, y, size, size, size * 0.3);
  ctx.fillStyle = P.accent;
  ctx.fill();
  ctx.strokeStyle = P.onAccent;
  ctx.lineWidth = size * 0.11;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(x + size * 0.5, y + size * 0.5, size * 0.25, -0.93, 0.93, true);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(x + size * 0.73, y + size * 0.5, size * 0.075, 0, Math.PI * 2);
  ctx.fillStyle = P.warm;
  ctx.fill();
  ctx.restore();
}

async function buildSummaryCanvas(month) {
  const requested = M.isValidMonth(month) ? month : ui.viewMonth;
  const comparison = M.compareMonths(state, ui.compareA, requested, { todayISO: M.getTodayISO() });
  if (document.fonts?.load) {
    try {
      await Promise.all([
        document.fonts.load('600 88px "Fraunces Variable"'),
        document.fonts.load('600 40px "Fraunces Variable"'),
        document.fonts.load('500 30px "DM Sans Variable"'),
        document.fonts.load('700 30px "DM Sans Variable"'),
      ]);
    } catch {
      /* segue com as fontes de reserva */
    }
  }
  const canvas = document.createElement('canvas');
  canvas.width = 1080;
  canvas.height = 1350;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas indisponível');
  const P = SUMMARY_PALETTE;
  const totals = comparison.totals.b;
  const goalValue = comparison.goal.value;
  const progress = comparison.goal.progress;
  const categories = comparison.categories.b.slice(0, 3);

  ctx.fillStyle = P.bg;
  ctx.fillRect(0, 0, 1080, 1350);
  ctx.save();
  ctx.beginPath();
  ctx.arc(1030, 30, 250, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(45, 98, 75, 0.055)';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(20, 1340, 210, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(177, 92, 61, 0.045)';
  ctx.fill();
  ctx.restore();

  // Marca no topo
  drawSummaryBrandMark(ctx, 84, 70, 64);
  canvasSetFont(ctx, { weight: 700, size: 30 });
  ctx.fillStyle = P.ink;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('Controle de gastos', 168, 102);
  canvasSetFont(ctx, { weight: 700, size: 21 });
  canvasLetterSpacing(ctx, '2.4px');
  ctx.fillStyle = P.faint;
  ctx.textAlign = 'right';
  ctx.fillText('RESUMO DO MÊS', 996, 102);
  canvasLetterSpacing(ctx, '0px');

  // Mês em Fraunces
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  const monthText = M.monthLabel(requested);
  canvasFitFont(ctx, monthText, 912, { weight: 600, size: 80, minSize: 44, family: 'display' });
  ctx.fillStyle = P.ink;
  ctx.fillText(monthText, 84, 230);

  // Total grande
  canvasSetFont(ctx, { weight: 700, size: 22 });
  canvasLetterSpacing(ctx, '2.5px');
  ctx.fillStyle = P.soft;
  ctx.fillText('TOTAL DO MÊS', 84, 302);
  canvasLetterSpacing(ctx, '0px');
  const totalText = M.formatBRL(totals.total);
  canvasFitFont(ctx, totalText, 912, { weight: 600, size: 112, minSize: 50, family: 'display' });
  ctx.fillStyle = P.ink;
  ctx.fillText(totalText, 84, 414);

  // Card: mensais x diárias; pago x pendente
  canvasRoundRectPath(ctx, 84, 458, 912, 286, 40);
  ctx.fillStyle = P.surface;
  ctx.fill();
  const colOne = 132;
  const colTwo = 556;
  const colWidth = 392;
  const drawPair = (label, value, x, labelY, valueY, { color = P.ink, weight = 600 } = {}) => {
    canvasSetFont(ctx, { weight: 500, size: 24 });
    ctx.fillStyle = P.soft;
    ctx.textAlign = 'left';
    ctx.fillText(label, x, labelY);
    canvasFitFont(ctx, value, colWidth, { weight, size: 42, minSize: 24 });
    ctx.fillStyle = color;
    ctx.fillText(value, x, valueY);
  };
  drawPair('Mensais', M.formatBRL(totals.monthly), colOne, 518, 572);
  drawPair('Diárias', M.formatBRL(totals.daily), colTwo, 518, 572);
  ctx.strokeStyle = P.line;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(colOne, 606);
  ctx.lineTo(948, 606);
  ctx.stroke();
  drawPair('Pago', M.formatBRL(totals.paidMonthly), colOne, 654, 706);
  drawPair(
    'Pendente',
    M.formatBRL(totals.pending),
    colTwo,
    654,
    706,
    { color: totals.pending > 0 ? P.warm : P.faint, weight: 600 },
  );

  // Meta (se houver)
  let categoriesTitleY = 878;
  if (goalValue && progress) {
    canvasSetFont(ctx, { weight: 700, size: 26 });
    ctx.fillStyle = P.soft;
    ctx.textAlign = 'left';
    ctx.fillText('Meta do mês', 84, 806);
    const metaRight = `${M.formatBRL(goalValue)} · ${progress.percent}% usado`;
    canvasFitFont(ctx, metaRight, 680, { weight: 700, size: 24, minSize: 17 });
    ctx.fillStyle = P.ink;
    ctx.textAlign = 'right';
    ctx.fillText(metaRight, 996, 806);
    ctx.textAlign = 'left';

    canvasRoundRectPath(ctx, 84, 828, 912, 14, 7);
    ctx.fillStyle = P.track;
    ctx.fill();
    const barWidth = Math.max(0, Math.min(100, progress.clampedPercent)) / 100 * 912;
    if (barWidth > 0) {
      canvasRoundRectPath(ctx, 84, 828, barWidth, 14, 7);
      ctx.fillStyle = progress.exceeded ? P.warm : P.accent;
      ctx.fill();
    }
    let goalNote;
    if (progress.exceeded) goalNote = `Passou ${M.formatBRL(Math.abs(progress.remaining))} da meta.`;
    else if (progress.met) goalNote = 'Meta atingida neste mês.';
    else goalNote = `Restam ${M.formatBRL(progress.remaining)} para a meta.`;
    canvasSetFont(ctx, { weight: 500, size: 24 });
    ctx.fillStyle = P.soft;
    ctx.fillText(goalNote, 84, 882);
    categoriesTitleY = 940;
  }

  // Top 3 categorias com barrinhas finas
  canvasSetFont(ctx, { weight: 700, size: 28 });
  ctx.fillStyle = P.ink;
  ctx.textAlign = 'left';
  ctx.fillText('Principais categorias', 84, categoriesTitleY);
  if (categories.length === 0) {
    canvasSetFont(ctx, { weight: 500, size: 26 });
    ctx.fillStyle = P.soft;
    ctx.fillText('Sem gastos categorizados neste mês.', 84, categoriesTitleY + 58);
  } else {
    let baseline = categoriesTitleY + 58;
    const rowStep = 76;
    const barX = 84;
    const barWidthFull = 912;
    for (const category of categories) {
      ctx.beginPath();
      ctx.arc(92, baseline - 9, 8, 0, Math.PI * 2);
      ctx.fillStyle = P.accent;
      ctx.fill();

      canvasSetFont(ctx, { weight: 500, size: 29 });
      ctx.fillStyle = P.ink;
      ctx.textAlign = 'left';
      ctx.fillText(category.label, 116, baseline);

      const amountText = M.formatBRL(category.amount);
      canvasFitFont(ctx, amountText, 340, { weight: 600, size: 29, minSize: 19 });
      ctx.fillStyle = P.ink;
      ctx.textAlign = 'right';
      ctx.fillText(amountText, 996, baseline);

      canvasRoundRectPath(ctx, barX, baseline + 16, barWidthFull, 10, 5);
      ctx.fillStyle = P.track;
      ctx.fill();
      const share = Math.max(0, Math.min(1, category.share));
      if (share > 0) {
        const width = Math.max(10, barWidthFull * share);
        canvasRoundRectPath(ctx, barX, baseline + 16, width, 10, 5);
        ctx.fillStyle = P.accent;
        ctx.fill();
      }
      baseline += rowStep;
    }
  }

  // Rodapé
  ctx.strokeStyle = P.line;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(84, 1238);
  ctx.lineTo(996, 1238);
  ctx.stroke();
  canvasSetFont(ctx, { weight: 500, size: 22 });
  ctx.fillStyle = P.faint;
  ctx.textAlign = 'center';
  ctx.fillText('Controle de gastos · dados só neste aparelho', 540, 1282);

  return { canvas, comparison };
}

function canvasToBlob(canvas) {
  return new Promise((resolve, reject) => {
    if (typeof canvas.toBlob === 'function') {
      canvas.toBlob((blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Não foi possível gerar o PNG.'));
      }, 'image/png');
      return;
    }
    try {
      const dataUrl = canvas.toDataURL('image/png');
      const binary = atob(dataUrl.split(',')[1] ?? '');
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
      resolve(new Blob([bytes], { type: 'image/png' }));
    } catch (error) {
      reject(error);
    }
  });
}

function renderSummaryImageSheetHtml() {
  if (!summaryImageState) return '';
  const { url, filename, month, alt } = summaryImageState;
  return `<section class="sheet sheet--image" role="dialog" aria-modal="true" aria-labelledby="summary-image-title">
    <div class="sheet-grabber" aria-hidden="true"></div>
    <header class="sheet-head">
      <div>
        <p class="eyebrow">Resumo do mês</p>
        <h2 class="sheet-title" id="summary-image-title">Imagem pronta</h2>
      </div>
      <button type="button" class="icon-btn" data-action="close-overlay" aria-label="Fechar">${icon('close', { size: 20 })}</button>
    </header>
    <div class="sheet-scroll image-scroll">
      <div class="image-preview-frame">
        <img class="image-preview" src="${esc(url)}" width="1080" height="1350" alt="${esc(alt)}" decoding="async" />
      </div>
      <p class="image-caption">PNG 1080 × 1350 px · ${esc(filename)}</p>
      <p class="field-hint image-hint">O resumo mostra só ${esc(M.monthLabel(month).toLowerCase())}; os meses usados na comparação não aparecem na imagem.</p>
    </div>
    <div class="sheet-footer sheet-footer--stack">
      <button type="button" class="btn btn-primary btn--large btn--block" id="summary-share-btn" data-action="share-summary-image">${icon('share', { size: 18 })} Compartilhar</button>
      <button type="button" class="btn btn-soft btn--block" id="summary-save-btn" data-action="save-summary-image">${icon('download', { size: 18 })} Salvar imagem</button>
      <button type="button" class="btn btn-ghost btn--block" data-action="close-overlay">Fechar</button>
    </div>
  </section>`;
}

function openSummaryImageSheet({ file, url, filename, month, alt }) {
  if (summaryImageState?.url) {
    try {
      URL.revokeObjectURL(summaryImageState.url);
    } catch {
      /* nada a limpar */
    }
  }
  summaryImageState = {
    overlayId: 0,
    file,
    url,
    filename,
    month,
    alt,
    sharing: false,
  };
  const rec = pushOverlay({
    content: renderSummaryImageSheetHtml(),
    rootClass: 'overlay overlay--sheet',
    dismissible: true,
    initialFocus: '#summary-share-btn',
    onClose: () => {
      if (summaryImageState?.url) {
        try {
          URL.revokeObjectURL(summaryImageState.url);
        } catch {
          /* nada a limpar */
        }
      }
      summaryImageState = null;
    },
  });
  if (summaryImageState) summaryImageState.overlayId = rec.id;
}

function setSummaryImageBusyUi() {
  if (!summaryImageState) return;
  const shareBtn = document.getElementById('summary-share-btn');
  const saveBtn = document.getElementById('summary-save-btn');
  if (shareBtn) {
    shareBtn.disabled = summaryImageState.sharing;
    shareBtn.innerHTML = summaryImageState.sharing
      ? 'Compartilhando…'
      : `${icon('share', { size: 18 })} Compartilhar`;
  }
  if (saveBtn) saveBtn.disabled = summaryImageState.sharing;
}

async function exportSummaryImage() {
  if (imageExportBusy) return;
  const month = ui.viewMonth;
  if (!M.isValidMonth(month)) return;
  imageExportBusy = true;
  updateExportSummaryButton();
  try {
    const { canvas, comparison } = await buildSummaryCanvas(month);
    const blob = await canvasToBlob(canvas);
    const filename = `resumo-controle-${month}.png`;
    const file = new File([blob], filename, { type: 'image/png' });
    const url = URL.createObjectURL(blob);
    const alt = `Resumo de ${M.monthLabel(month)}: total de ${M.formatBRL(comparison.totals.b.total)}.`;
    openSummaryImageSheet({ file, blob, url, filename, month, alt });
  } catch (error) {
    console.error(error);
    showToast('Não foi possível gerar a imagem.', { error: true });
  } finally {
    imageExportBusy = false;
    updateExportSummaryButton();
  }
}

function updateExportSummaryButton() {
  const button = document.getElementById('export-summary-btn');
  if (!button) return;
  button.disabled = imageExportBusy;
  button.innerHTML = imageExportBusy ? 'Gerando imagem…' : `${icon('image', { size: 18 })} Exportar imagem`;
}

async function shareSummaryImage() {
  if (!summaryImageState || summaryImageState.sharing) return;
  const current = summaryImageState;
  current.sharing = true;
  setSummaryImageBusyUi();
  try {
    let canUseShare = false;
    try {
      canUseShare = typeof navigator.share === 'function'
        && typeof navigator.canShare === 'function'
        && navigator.canShare({ files: [current.file] });
    } catch {
      canUseShare = false;
    }
    if (canUseShare) {
      try {
        await navigator.share({
          files: [current.file],
          title: `Resumo de ${M.monthLabel(current.month)}`,
          text: 'Resumo do mês no Controle de gastos',
        });
        return;
      } catch (error) {
        if (error?.name === 'AbortError') return;
      }
    }
    downloadFile(current.file, current.filename);
    showToast('Imagem baixada.');
  } catch (error) {
    console.error(error);
    showToast('Não foi possível compartilhar a imagem.', { error: true });
  } finally {
    if (summaryImageState === current) {
      current.sharing = false;
      setSummaryImageBusyUi();
    }
  }
}

function saveSummaryImage() {
  if (!summaryImageState) return;
  downloadFile(summaryImageState.file, summaryImageState.filename);
  showToast('Imagem salva.');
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
    case 'toast-action': {
      const action = toastAction;
      hideToast();
      if (action) run(action);
      break;
    }
    case 'pay-entry':
      run(() => payEntry(trigger.dataset.id));
      break;
    case 'open-recurring':
      run(openRecurringManager);
      break;
    case 'open-quick-manager':
      run(openQuickManager);
      break;
    case 'toggle-list-search':
      toggleListSearch(trigger.dataset.list);
      break;
    case 'toggle-list-filters':
      toggleListFilters(trigger.dataset.list);
      break;
    case 'clear-list-search':
      clearListSearch(trigger.dataset.list);
      break;
    case 'clear-list-filters':
      clearListFilters(trigger.dataset.list);
      break;
    case 'form-scope':
      if (activeForm) {
        syncFormDraftFromInputs();
        activeForm.scope = trigger.dataset.scope === 'only' ? 'only' : 'future';
        syncEntryFormDom();
        clearFormErrors();
      }
      break;
    case 'apply-quick-template':
      run(() => applyQuickTemplate(trigger.dataset.id));
      break;
    case 'quick-new':
      openQuickEditor();
      break;
    case 'quick-edit':
      openQuickEditor(trigger.dataset.id);
      break;
    case 'quick-delete':
      run(() => deleteQuickTemplateById(trigger.dataset.id));
      break;
    case 'quick-category':
      if (quickEditor) {
        quickEditor.draft.category = trigger.dataset.category;
        document.querySelectorAll('#quick-category-grid .category-option').forEach((button) => {
          const active = button.dataset.category === quickEditor.draft.category;
          button.classList.toggle('is-active', active);
          button.setAttribute('aria-pressed', String(active));
        });
        clearQuickError();
      }
      break;
    case 'quick-payment':
      if (quickEditor) {
        quickEditor.draft.payment = trigger.dataset.payment;
        document.querySelectorAll('#quick-payment-grid .choice-chip').forEach((button) => {
          const active = button.dataset.payment === quickEditor.draft.payment;
          button.classList.toggle('is-active', active);
          button.setAttribute('aria-pressed', String(active));
        });
        clearQuickError();
      }
      break;
    case 'recurrence-new':
      openRecurrenceEditor();
      break;
    case 'recurrence-edit':
      openRecurrenceEditor(trigger.dataset.id);
      break;
    case 'recurrence-end':
      askEndRecurrence(trigger.dataset.id);
      break;
    case 'confirm-end-recurrence':
      run(() => confirmEndRecurrence(trigger.dataset.id));
      break;
    case 'recurrence-reactivate':
      run(() => reactivateRecurrenceById(trigger.dataset.id));
      break;
    case 'ask-delete-rule':
      askDeleteRule(trigger.dataset.id);
      break;
    case 'confirm-delete-rule':
      run(() => confirmDeleteRule(trigger.dataset.id));
      break;
    case 'confirm-delete-recurring':
      run(() => confirmDeleteRecurring(trigger.dataset.id, trigger.dataset.mode));
      break;
    case 'rule-category':
      if (recurrenceEditor) {
        recurrenceEditor.draft.category = trigger.dataset.category;
        document.querySelectorAll('#rule-category-grid .category-option').forEach((button) => {
          const active = button.dataset.category === recurrenceEditor.draft.category;
          button.classList.toggle('is-active', active);
          button.setAttribute('aria-pressed', String(active));
        });
        clearRecurrenceError();
      }
      break;
    case 'rule-payment':
      if (recurrenceEditor) {
        recurrenceEditor.draft.payment = trigger.dataset.payment;
        document.querySelectorAll('#rule-payment-grid .choice-chip').forEach((button) => {
          const active = button.dataset.payment === recurrenceEditor.draft.payment;
          button.classList.toggle('is-active', active);
          button.setAttribute('aria-pressed', String(active));
        });
        clearRecurrenceError();
      }
      break;
    case 'rule-month-step':
      stepRuleMonth(Number(trigger.dataset.delta) || 0);
      break;
    case 'open-compare-picker':
      run(() => openComparePicker(trigger.dataset.side));
      break;
    case 'compare-picker-year':
      stepComparePickerYear(Number(trigger.dataset.delta) || 0);
      break;
    case 'compare-pick-month':
      pickCompareMonthFromPicker(trigger.dataset.month);
      break;
    case 'compare-picker-current':
      pickCompareMonthFromPicker(todayMonth());
      break;
    case 'jump-compare-month':
      run(() => applyCompareMonths('b', trigger.dataset.month));
      break;
    case 'open-category-detail':
      run(() => openCategoryDetail(trigger.dataset.category, trigger.dataset.others === '1'));
      break;
    case 'open-income-editor':
      run(openIncomeEditor);
      break;
    case 'remove-income':
      run(removeIncome);
      break;
    case 'export-summary-image':
      run(exportSummaryImage);
      break;
    case 'share-summary-image':
      run(shareSummaryImage);
      break;
    case 'save-summary-image':
      saveSummaryImage();
      break;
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
  } else if (target.id === 'entry-due-day') {
    if (!activeForm) return;
    const digits = target.value.replace(/\D/g, '').slice(0, 2);
    if (target.value !== digits) target.value = digits;
    activeForm.draft.dueDay = digits;
    clearFormError('dueDay');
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
  } else if (target.id === 'quick-amount') {
    if (!quickEditor) return;
    const cents = M.inputToCents(target.value);
    target.value = M.centsToInput(cents);
    quickEditor.draft.amount = cents;
    clearQuickError();
  } else if (target.id === 'quick-name') {
    if (quickEditor) quickEditor.draft.name = target.value;
    clearQuickError();
  } else if (target.id === 'quick-description') {
    if (quickEditor) quickEditor.draft.description = target.value;
    clearQuickError();
  } else if (target.id === 'rule-amount') {
    if (!recurrenceEditor) return;
    const cents = M.inputToCents(target.value);
    target.value = M.centsToInput(cents);
    recurrenceEditor.draft.amount = cents;
    clearRecurrenceError();
  } else if (target.id === 'rule-due-day') {
    if (!recurrenceEditor) return;
    const digits = target.value.replace(/\D/g, '').slice(0, 2);
    if (target.value !== digits) target.value = digits;
    recurrenceEditor.draft.dueDay = digits;
    clearRecurrenceError();
  } else if (target.id === 'rule-description') {
    if (recurrenceEditor) recurrenceEditor.draft.description = target.value;
    clearRecurrenceError();
  } else if (target.id === 'income-amount') {
    const cents = M.inputToCents(target.value);
    target.value = M.centsToInput(cents);
    clearIncomeError();
  } else if (target.dataset?.listSearch) {
    handleListSearchInput(target);
  }
}

function handleDocumentChange(event) {
  const target = event.target;
  if (!(target instanceof HTMLElement)) return;
  if (target.id === 'entry-date' && activeForm) {
    activeForm.draft.date = target.value;
    clearFormError('date');
  } else if (target.id === 'entry-alert-lead' && activeForm) {
    activeForm.draft.alertLead = Number(target.value);
    clearFormError('alertLead');
  } else if (target.id === 'entry-repeat' && activeForm) {
    activeForm.draft.repeat = Boolean(target.checked);
  } else if (target.id === 'setting-due-alerts') {
    run(() => setDueAlerts(Boolean(target.checked)));
  } else if (target.id === 'rule-alert-lead' && recurrenceEditor) {
    recurrenceEditor.draft.alertLead = Number(target.value);
    clearRecurrenceError();
  } else if (target.dataset?.listPayment) {
    const kind = target.dataset.listPayment;
    if (ui.filters[kind]) {
      ui.filters[kind] = { ...ui.filters[kind], payment: target.value };
      updateListResults(kind);
    }
  } else if (target.dataset?.listCategory) {
    const kind = target.dataset.listCategory;
    if (ui.filters[kind]) {
      ui.filters[kind] = { ...ui.filters[kind], category: target.value };
      updateListResults(kind);
    }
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
  } else if (event.target.id === 'quick-form') {
    event.preventDefault();
    run(handleQuickSubmit);
  } else if (event.target.id === 'recurrence-form') {
    event.preventDefault();
    run(handleRecurrenceSubmit);
  } else if (event.target.id === 'income-form') {
    event.preventDefault();
    run(handleIncomeSubmit);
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

  // Contas fixas são criadas sob demanda: garante o mês atual e os meses da rota inicial.
  try {
    const initialRoute = parseHash(location.hash);
    const routeMonth = initialRoute.month ?? ui.viewMonth;
    const monthsToEnsure = [todayMonth(), routeMonth];
    if (initialRoute.path === 'comparar') {
      const routeA = initialRoute.compareA ?? M.shiftMonth(routeMonth, -1);
      monthsToEnsure.push(routeA);
    }
    const prepared = materializeState(state, monthsToEnsure);
    if (prepared !== state) {
      state = prepared;
      try {
        await storage.saveState(state);
        ui.storageMode = storage.getStorageMode();
      } catch (error) {
        console.error(error);
      }
    }
  } catch (error) {
    console.error(error);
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

