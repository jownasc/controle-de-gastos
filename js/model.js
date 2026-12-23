/**
 * Regras de negócio, validação e formatação do Controle de gastos.
 * Módulo puro (sem DOM) — usado pelo app e pelos testes em Node.
 */

export const APP_ID = 'controle-de-gastos';
export const SCHEMA_VERSION = 1;
export const MAX_AMOUNT_CENTS = 99999999999; // R$ 999.999.999,99
export const MAX_DESCRIPTION_LENGTH = 80;
export const MAX_ENTRIES_PER_BACKUP = 100000;
export const BACKUP_REMINDER_DAYS = 14;
export const BACKUP_SNOOZE_DAYS = 3;

const DAY_MS = 24 * 60 * 60 * 1000;

export const THEMES = Object.freeze([
  { id: 'system', label: 'Sistema' },
  { id: 'light', label: 'Claro' },
  { id: 'dark', label: 'Escuro' },
]);

export const MONTHLY_CATEGORIES = Object.freeze([
  { id: 'agua', label: 'Água', icon: 'droplet' },
  { id: 'luz', label: 'Luz', icon: 'bolt' },
  { id: 'internet', label: 'Internet', icon: 'wifi' },
  { id: 'telefone', label: 'Telefone', icon: 'phone' },
  { id: 'aluguel', label: 'Aluguel', icon: 'key' },
  { id: 'condominio', label: 'Condomínio', icon: 'building' },
  { id: 'iptu', label: 'IPTU', icon: 'landmark' },
  { id: 'seguro', label: 'Seguro', icon: 'shield' },
  { id: 'streaming', label: 'Streaming', icon: 'play' },
  { id: 'academia', label: 'Academia', icon: 'dumbbell' },
  { id: 'outros', label: 'Outros', icon: 'dots' },
]);

export const DAILY_CATEGORIES = Object.freeze([
  { id: 'alimentacao', label: 'Alimentação', icon: 'utensils' },
  { id: 'transporte', label: 'Transporte', icon: 'car' },
  { id: 'lazer', label: 'Lazer', icon: 'ticket' },
  { id: 'compras', label: 'Compras', icon: 'bag' },
  { id: 'saude', label: 'Saúde', icon: 'heart' },
  { id: 'farmacia', label: 'Farmácia', icon: 'pill' },
  { id: 'presentes', label: 'Presentes', icon: 'gift' },
  { id: 'outros', label: 'Outros', icon: 'dots' },
]);

export const PAYMENT_METHODS = Object.freeze([
  { id: 'pix', label: 'Pix' },
  { id: 'debito', label: 'Débito' },
  { id: 'credito', label: 'Crédito' },
  { id: 'dinheiro', label: 'Dinheiro' },
  { id: 'boleto', label: 'Boleto' },
  { id: 'transferencia', label: 'Transferência' },
]);

export const STATUSES = Object.freeze([
  { id: 'pendente', label: 'Pendente' },
  { id: 'pago', label: 'Pago' },
]);

export const MONTHLY_FILTERS = Object.freeze([
  { id: 'todas', label: 'Todas' },
  { id: 'pagas', label: 'Pagas' },
  { id: 'pendentes', label: 'Pendentes' },
]);

const MONTH_NAMES = [
  'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
  'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro',
];
const MONTH_SHORT = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
const WEEKDAYS = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];

/* ------------------------------------------------------------------ */
/* Utilidades gerais                                                   */
/* ------------------------------------------------------------------ */

function isPlainObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function capitalize(text) {
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : text;
}

function toTimestamp(value) {
  if (value instanceof Date) return value.getTime();
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  return Date.now();
}

export function plural(count, singular, pluralForm) {
  return `${count} ${count === 1 ? singular : pluralForm}`;
}

export function randomId() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  return `id-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function normalizeDescription(value) {
  return String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, MAX_DESCRIPTION_LENGTH);
}

export function normalizeMonthlyFilter(value) {
  return MONTHLY_FILTERS.some((filter) => filter.id === value) ? value : 'todas';
}

/* ------------------------------------------------------------------ */
/* Categorias, pagamentos e status                                     */
/* ------------------------------------------------------------------ */

export function categoriesFor(type) {
  if (type === 'mensal') return MONTHLY_CATEGORIES;
  if (type === 'diario') return DAILY_CATEGORIES;
  return [];
}

export function categoryFor(type, id) {
  return categoriesFor(type).find((category) => category.id === id) ?? null;
}

export function paymentFor(id) {
  return PAYMENT_METHODS.find((payment) => payment.id === id) ?? null;
}

export function statusFor(id) {
  return STATUSES.find((status) => status.id === id) ?? null;
}

export function themeFor(id) {
  return THEMES.find((theme) => theme.id === id) ?? null;
}

/* ------------------------------------------------------------------ */
/* Datas e meses (sempre em horário local)                             */
/* ------------------------------------------------------------------ */

const pad2 = (value) => String(value).padStart(2, '0');

export function isValidMonth(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}$/.test(value)) return false;
  const month = Number(value.slice(5, 7));
  return month >= 1 && month <= 12;
}

export function isValidDateISO(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const year = Number(value.slice(0, 4));
  const month = Number(value.slice(5, 7));
  const day = Number(value.slice(8, 10));
  if (month < 1 || month > 12 || day < 1) return false;
  const date = new Date(year, month - 1, day, 12);
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
}

export function getCurrentMonth(now = Date.now()) {
  const date = new Date(toTimestamp(now));
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}`;
}

export function getTodayISO(now = Date.now()) {
  const date = new Date(toTimestamp(now));
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

export function parseMonth(month) {
  if (!isValidMonth(month)) return null;
  return { year: Number(month.slice(0, 4)), month: Number(month.slice(5, 7)) };
}

export function shiftMonth(month, delta) {
  const parsed = parseMonth(month);
  if (!parsed) return month;
  const date = new Date(parsed.year, parsed.month - 1 + delta, 1, 12);
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}`;
}

export function monthOf(entry) {
  return entry.type === 'mensal' ? entry.month : entry.date.slice(0, 7);
}

export function dateFromISO(dateISO) {
  const [year, month, day] = dateISO.split('-').map(Number);
  return new Date(year, month - 1, day, 12);
}

export function monthLabel(month, { includeYear = true } = {}) {
  const parsed = parseMonth(month);
  if (!parsed) return '';
  const name = capitalize(MONTH_NAMES[parsed.month - 1]);
  return includeYear ? `${name} de ${parsed.year}` : name;
}

export function monthShort(month) {
  const parsed = parseMonth(month);
  return parsed ? MONTH_SHORT[parsed.month - 1] : '';
}

export function monthNamesShort() {
  return [...MONTH_SHORT];
}

/** Rótulos de um grupo de diários: "Hoje", "Ontem" ou "23 de dezembro". */
export function dayLabels(dateISO, todayISO = getTodayISO()) {
  const date = dateFromISO(dateISO);
  const today = dateFromISO(todayISO);
  const diffDays = Math.round(
    (Date.UTC(today.getFullYear(), today.getMonth(), today.getDate())
      - Date.UTC(date.getFullYear(), date.getMonth(), date.getDate())) / DAY_MS,
  );
  const month = MONTH_NAMES[date.getMonth()];
  const yearSuffix = date.getFullYear() !== today.getFullYear() ? ` de ${date.getFullYear()}` : '';
  const shortDate = `${date.getDate()} de ${month}${yearSuffix}`;
  const weekday = WEEKDAYS[date.getDay()];

  if (diffDays === 0) return { title: 'Hoje', subtitle: `${shortDate} · ${weekday}` };
  if (diffDays === 1) return { title: 'Ontem', subtitle: `${shortDate} · ${weekday}` };
  return { title: `${date.getDate()} de ${month}${yearSuffix}`, subtitle: capitalize(weekday) };
}

/* ------------------------------------------------------------------ */
/* Formatação                                                          */
/* ------------------------------------------------------------------ */

const brlFormatter = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const integerFormatter = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 });
const decimalFormatter = new Intl.NumberFormat('pt-BR', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const longDateFormatter = new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'long', year: 'numeric' });
const shortDateFormatter = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' });

export function formatBRL(cents) {
  const value = Number.isFinite(cents) ? cents : 0;
  return brlFormatter.format(value / 100).replace(/\u00a0/g, ' ');
}

/** Partes para o valor-âncora: R$ 2.480,00 → { symbol, integer, cents }. */
export function amountParts(cents) {
  const value = Math.max(0, Math.round(Number.isFinite(cents) ? cents : 0));
  return {
    symbol: 'R$',
    integer: integerFormatter.format(Math.floor(value / 100)),
    cents: pad2(value % 100),
  };
}

/** Converte a digitação (sempre tratada como centavos) em centavos. */
export function inputToCents(text) {
  const digits = String(text ?? '').replace(/\D/g, '').slice(0, 11);
  return digits ? Number.parseInt(digits, 10) : 0;
}

/** Formata centavos para o campo de valor, sem símbolo: 12990 → "129,90". */
export function centsToInput(cents) {
  if (!Number.isFinite(cents) || cents <= 0) return '';
  return decimalFormatter.format(cents / 100);
}

export function formatDateLong(timestamp) {
  const date = new Date(toTimestamp(timestamp));
  return longDateFormatter.format(date).replace(/\u00a0/g, ' ');
}

export function formatDateShort(timestamp) {
  const date = new Date(toTimestamp(timestamp));
  return shortDateFormatter.format(date).replace(/\u00a0/g, ' ').replace(/\.$/, '');
}

export function daysSince(timestamp, now = Date.now()) {
  return Math.max(0, Math.floor((toTimestamp(now) - timestamp) / DAY_MS));
}

/* ------------------------------------------------------------------ */
/* Estado                                                              */
/* ------------------------------------------------------------------ */

export function createDefaultSettings(now = Date.now()) {
  return {
    theme: 'system',
    monthlyGoal: null,
    welcomeSeen: false,
    installGuideSeen: false,
    lastBackupAt: null,
    backupSnoozedUntil: null,
    createdAt: toTimestamp(now),
  };
}

export function createDefaultState(now = Date.now()) {
  return {
    schemaVersion: SCHEMA_VERSION,
    entries: [],
    settings: createDefaultSettings(now),
  };
}

function normalizeSettings(raw, now = Date.now()) {
  const source = isPlainObject(raw) ? raw : {};
  const theme = themeFor(source.theme) ? source.theme : 'system';
  const goal = source.monthlyGoal;
  const lastBackupAt = Number.isFinite(source.lastBackupAt) && source.lastBackupAt > 0 ? source.lastBackupAt : null;
  const snoozedUntil = Number.isFinite(source.backupSnoozedUntil) && source.backupSnoozedUntil > 0
    ? source.backupSnoozedUntil
    : null;
  return {
    theme,
    monthlyGoal: Number.isInteger(goal) && goal > 0 && goal <= MAX_AMOUNT_CENTS ? goal : null,
    welcomeSeen: source.welcomeSeen === true,
    installGuideSeen: source.installGuideSeen === true,
    lastBackupAt,
    backupSnoozedUntil: snoozedUntil,
    createdAt: Number.isFinite(source.createdAt) && source.createdAt > 0 ? source.createdAt : toTimestamp(now),
  };
}

/** Normaliza um lançamento vindo de backup ou armazenamento. Retorna null se inválido. */
function normalizeEntry(raw) {
  if (!isPlainObject(raw)) return null;
  const { type } = raw;
  if (type !== 'mensal' && type !== 'diario') return null;
  if (typeof raw.id !== 'string' || raw.id.trim().length === 0 || raw.id.length > 120) return null;
  if (!Number.isInteger(raw.amount) || raw.amount <= 0 || raw.amount > MAX_AMOUNT_CENTS) return null;
  const category = categoryFor(type, raw.category);
  if (!category) return null;
  const payment = paymentFor(raw.payment);
  if (!payment) return null;
  if (typeof raw.description !== 'string') return null;
  const description = normalizeDescription(raw.description);
  if (!Number.isFinite(raw.createdAt) || raw.createdAt <= 0) return null;
  const updatedAt = Number.isFinite(raw.updatedAt) && raw.updatedAt > 0 ? raw.updatedAt : raw.createdAt;

  const base = {
    id: raw.id,
    type,
    amount: raw.amount,
    category: category.id,
    description,
    payment: payment.id,
  };

  if (type === 'mensal') {
    if (!isValidMonth(raw.month)) return null;
    if (!statusFor(raw.status)) return null;
    return { ...base, month: raw.month, status: raw.status, createdAt: raw.createdAt, updatedAt };
  }

  if (!isValidDateISO(raw.date)) return null;
  return { ...base, date: raw.date, createdAt: raw.createdAt, updatedAt };
}

function normalizeEntries(rawEntries, { strict = false } = {}) {
  if (!Array.isArray(rawEntries)) return { entries: [], error: 'Os lançamentos do backup estão em formato inválido.' };
  if (rawEntries.length > MAX_ENTRIES_PER_BACKUP) {
    return { entries: [], error: 'O backup tem lançamentos demais para ser importado.' };
  }
  const entries = [];
  const seen = new Set();
  for (let index = 0; index < rawEntries.length; index += 1) {
    const entry = normalizeEntry(rawEntries[index]);
    if (!entry) {
      if (strict) return { entries: [], error: `O lançamento ${index + 1} do backup está inválido.` };
      continue;
    }
    if (seen.has(entry.id)) {
      if (strict) return { entries: [], error: 'O backup tem lançamentos repetidos.' };
      continue;
    }
    seen.add(entry.id);
    entries.push(entry);
  }
  return { entries, error: null };
}

/** Valida o estado carregado do IndexedDB. Retorna null se o formato for irreconhecível. */
export function normalizeStoredState(raw, now = Date.now()) {
  if (!isPlainObject(raw) || !Array.isArray(raw.entries)) return null;
  const { entries } = normalizeEntries(raw.entries, { strict: false });
  return {
    schemaVersion: SCHEMA_VERSION,
    entries,
    settings: normalizeSettings(raw.settings, now),
  };
}

/* ------------------------------------------------------------------ */
/* Lançamentos                                                         */
/* ------------------------------------------------------------------ */

/** Valida o rascunho do formulário. Retorna erros por campo, em pt-BR. */
export function validateEntryDraft(draft) {
  const errors = {};
  const type = draft?.type;

  if (type !== 'mensal' && type !== 'diario') {
    errors.type = 'Escolha o tipo de lançamento.';
  }
  if (!Number.isInteger(draft?.amount) || draft.amount <= 0) {
    errors.amount = 'Informe um valor maior que zero.';
  } else if (draft.amount > MAX_AMOUNT_CENTS) {
    errors.amount = 'Esse valor passa do limite permitido.';
  }
  if (!categoryFor(type, draft?.category)) {
    errors.category = 'Escolha uma categoria.';
  }
  if (!paymentFor(draft?.payment)) {
    errors.payment = 'Escolha a forma de pagamento.';
  }
  if (typeof draft?.description === 'string' && draft.description.trim().length > MAX_DESCRIPTION_LENGTH) {
    errors.description = `Use até ${MAX_DESCRIPTION_LENGTH} caracteres.`;
  }

  if (type === 'mensal') {
    if (!isValidMonth(draft?.month)) errors.date = 'Informe um mês válido.';
    if (!statusFor(draft?.status)) errors.status = 'Escolha o status.';
  } else if (type === 'diario') {
    if (!isValidDateISO(draft?.date)) errors.date = 'Informe uma data válida.';
  }

  return { ok: Object.keys(errors).length === 0, errors };
}

function entryFromDraft(draft, { id, createdAt, now }) {
  const base = {
    id,
    type: draft.type,
    amount: draft.amount,
    category: draft.category,
    description: normalizeDescription(draft.description),
    payment: draft.payment,
  };
  if (draft.type === 'mensal') {
    return {
      ...base,
      month: draft.month,
      status: draft.status,
      createdAt,
      updatedAt: now,
    };
  }
  return {
    ...base,
    date: draft.date,
    createdAt,
    updatedAt: now,
  };
}

export function addEntry(entries, draft, { now = Date.now(), id = randomId() } = {}) {
  const entry = entryFromDraft(draft, { id, createdAt: now, now });
  return { entries: [...entries, entry], entry };
}

/** Edita um lançamento; preserva id e createdAt e descarta campos do tipo antigo. */
export function editEntry(entries, id, draft, { now = Date.now() } = {}) {
  const index = entries.findIndex((entry) => entry.id === id);
  if (index === -1) return { entries, entry: null };
  const current = entries[index];
  const entry = entryFromDraft(draft, { id: current.id, createdAt: current.createdAt, now });
  const next = entries.slice();
  next[index] = entry;
  return { entries: next, entry };
}

export function deleteEntry(entries, id) {
  return entries.filter((entry) => entry.id !== id);
}

export function setEntryStatus(entries, id, status, now = Date.now()) {
  if (!statusFor(status)) return entries;
  let changed = false;
  const next = entries.map((entry) => {
    if (entry.id !== id || entry.type !== 'mensal' || entry.status === status) return entry;
    changed = true;
    return { ...entry, status, updatedAt: now };
  });
  return changed ? next : entries;
}

/* ------------------------------------------------------------------ */
/* Consultas e totais                                                  */
/* ------------------------------------------------------------------ */

function sortNewestFirst(entries) {
  return entries
    .map((entry, index) => ({ entry, index }))
    .sort((a, b) => (b.entry.createdAt - a.entry.createdAt) || (b.index - a.index))
    .map(({ entry }) => entry);
}

export function monthTotals(entries, month) {
  const totals = {
    total: 0,
    monthly: 0,
    daily: 0,
    pending: 0,
    pendingCount: 0,
    paidMonthly: 0,
    paidCount: 0,
    monthlyCount: 0,
    dailyCount: 0,
    totalCount: 0,
  };

  for (const entry of entries) {
    if (entry.type === 'mensal' && entry.month === month) {
      totals.monthly += entry.amount;
      totals.monthlyCount += 1;
      if (entry.status === 'pago') {
        totals.paidMonthly += entry.amount;
        totals.paidCount += 1;
      } else {
        totals.pending += entry.amount;
        totals.pendingCount += 1;
      }
    } else if (entry.type === 'diario' && entry.date.startsWith(`${month}-`)) {
      totals.daily += entry.amount;
      totals.dailyCount += 1;
    }
  }

  totals.total = totals.monthly + totals.daily;
  totals.totalCount = totals.monthlyCount + totals.dailyCount;
  return totals;
}

/** Lista de mensais do mês, já filtrada e ordenada (mais recentes primeiro). */
export function monthlyList(entries, month, filter = 'todas') {
  const activeFilter = normalizeMonthlyFilter(filter);
  const inMonth = entries.filter((entry) => entry.type === 'mensal' && entry.month === month);
  const paid = inMonth.filter((entry) => entry.status === 'pago');
  const pending = inMonth.filter((entry) => entry.status === 'pendente');
  let visible = inMonth;
  if (activeFilter === 'pagas') visible = paid;
  if (activeFilter === 'pendentes') visible = pending;
  visible = sortNewestFirst(visible);
  return {
    entries: visible,
    total: visible.reduce((sum, entry) => sum + entry.amount, 0),
    allTotal: inMonth.reduce((sum, entry) => sum + entry.amount, 0),
    filter: activeFilter,
    counts: {
      todas: inMonth.length,
      pagas: paid.length,
      pendentes: pending.length,
    },
  };
}

/** Diários do mês agrupados por dia (mais recentes primeiro). */
export function dailyList(entries, month) {
  const inMonth = entries.filter((entry) => entry.type === 'diario' && entry.date.startsWith(`${month}-`));
  const groupsByDate = new Map();
  for (const entry of sortNewestFirst(inMonth)) {
    if (!groupsByDate.has(entry.date)) groupsByDate.set(entry.date, []);
    groupsByDate.get(entry.date).push(entry);
  }
  const groups = [...groupsByDate.entries()]
    .sort(([dateA], [dateB]) => (dateA < dateB ? 1 : dateA > dateB ? -1 : 0))
    .map(([date, groupEntries]) => ({
      date,
      entries: groupEntries,
      count: groupEntries.length,
      total: groupEntries.reduce((sum, entry) => sum + entry.amount, 0),
    }));
  return {
    groups,
    count: inMonth.length,
    total: inMonth.reduce((sum, entry) => sum + entry.amount, 0),
  };
}

/** Lançamentos mais recentes do mês (mensais e diários misturados). */
export function recentEntries(entries, month, limit = 4) {
  const inMonth = entries.filter((entry) => (
    entry.type === 'mensal' ? entry.month === month : entry.date.startsWith(`${month}-`)
  ));
  return sortNewestFirst(inMonth).slice(0, limit);
}

/** Meses (além do atual) que têm lançamentos — usado no seletor de mês. */
export function monthEntryCounts(entries) {
  const counts = new Map();
  for (const entry of entries) {
    const month = monthOf(entry);
    counts.set(month, (counts.get(month) ?? 0) + 1);
  }
  return counts;
}

export function goalProgress(total, goal) {
  if (!Number.isInteger(goal) || goal <= 0) return null;
  const ratio = total / goal;
  const percent = Math.round(ratio * 100);
  const remaining = goal - total;
  return {
    percent,
    clampedPercent: Math.max(0, Math.min(100, ratio * 100)),
    remaining,
    exceeded: remaining < 0,
    met: remaining <= 0,
  };
}

/* ------------------------------------------------------------------ */
/* Duplicar contas fixas                                               */
/* ------------------------------------------------------------------ */

function duplicateKey(entry) {
  return [entry.category, entry.amount, normalizeDescription(entry.description).toLowerCase(), entry.payment].join('|');
}

/** Planeja a cópia sem alterar os dados: ignora contas idênticas já existentes no destino. */
export function planDuplicate(entries, fromMonth, toMonth) {
  const source = entries.filter((entry) => entry.type === 'mensal' && entry.month === fromMonth);
  if (fromMonth === toMonth) {
    return { sourceCount: source.length, toCreate: [], createdCount: 0, skippedCount: source.length };
  }
  const existingKeys = new Set(
    entries
      .filter((entry) => entry.type === 'mensal' && entry.month === toMonth)
      .map(duplicateKey),
  );
  const toCreate = [];
  let skippedCount = 0;
  for (const entry of source) {
    const key = duplicateKey(entry);
    if (existingKeys.has(key)) {
      skippedCount += 1;
      continue;
    }
    existingKeys.add(key);
    toCreate.push(entry);
  }
  return { sourceCount: source.length, toCreate, createdCount: toCreate.length, skippedCount };
}

/** Copia as mensais de um mês para outro como Pendente, sem duplicar contas já presentes. */
export function duplicateMonth(entries, fromMonth, toMonth, { now = Date.now(), makeId = randomId } = {}) {
  const plan = planDuplicate(entries, fromMonth, toMonth);
  if (plan.toCreate.length === 0) {
    return { entries, created: 0, skipped: plan.skippedCount, sourceCount: plan.sourceCount };
  }
  const copies = plan.toCreate.map((source) => ({
    id: makeId(),
    type: 'mensal',
    amount: source.amount,
    category: source.category,
    description: source.description,
    payment: source.payment,
    month: toMonth,
    status: 'pendente',
    createdAt: now,
    updatedAt: now,
  }));
  return {
    entries: [...entries, ...copies],
    created: copies.length,
    skipped: plan.skippedCount,
    sourceCount: plan.sourceCount,
  };
}

/* ------------------------------------------------------------------ */
/* Backup                                                              */
/* ------------------------------------------------------------------ */

export function buildBackup(state, now = Date.now()) {
  const entries = state.entries
    .map((entry) => normalizeEntry(entry))
    .filter(Boolean);
  return {
    app: APP_ID,
    schemaVersion: SCHEMA_VERSION,
    exportedAt: new Date(toTimestamp(now)).toISOString(),
    data: {
      entries,
      settings: {
        theme: themeFor(state.settings.theme)?.id ?? 'system',
        monthlyGoal: Number.isInteger(state.settings.monthlyGoal) && state.settings.monthlyGoal > 0
          ? state.settings.monthlyGoal
          : null,
      },
    },
  };
}

/** Valida e normaliza um backup. Aceita texto JSON ou objeto. Nunca lança exceção. */
export function parseBackup(input) {
  let raw = input;
  if (typeof input === 'string') {
    try {
      raw = JSON.parse(input);
    } catch {
      return { ok: false, error: 'O arquivo não é um JSON válido.' };
    }
  }
  if (!isPlainObject(raw) || raw.app !== APP_ID) {
    return { ok: false, error: 'Este arquivo não é um backup do Controle de gastos.' };
  }
  if (!Number.isInteger(raw.schemaVersion) || raw.schemaVersion < 1) {
    return { ok: false, error: 'O backup está sem uma versão válida.' };
  }
  if (raw.schemaVersion > SCHEMA_VERSION) {
    return { ok: false, error: 'Este backup foi criado por uma versão mais nova do app. Atualize o app antes de importar.' };
  }
  if (!isPlainObject(raw.data) || !Array.isArray(raw.data.entries)) {
    return { ok: false, error: 'O backup não tem uma lista de lançamentos.' };
  }
  const normalized = normalizeEntries(raw.data.entries, { strict: true });
  if (normalized.error) return { ok: false, error: normalized.error };

  const rawSettings = isPlainObject(raw.data.settings) ? raw.data.settings : {};
  const theme = themeFor(rawSettings.theme) ? rawSettings.theme : 'system';
  let monthlyGoal = null;
  if (rawSettings.monthlyGoal !== null && rawSettings.monthlyGoal !== undefined) {
    if (!Number.isInteger(rawSettings.monthlyGoal)
      || rawSettings.monthlyGoal <= 0
      || rawSettings.monthlyGoal > MAX_AMOUNT_CENTS) {
      return { ok: false, error: 'A meta mensal do backup está inválida.' };
    }
    monthlyGoal = rawSettings.monthlyGoal;
  }

  const exportedAt = typeof raw.exportedAt === 'string' && !Number.isNaN(Date.parse(raw.exportedAt))
    ? raw.exportedAt
    : null;

  return {
    ok: true,
    backup: {
      app: APP_ID,
      schemaVersion: raw.schemaVersion,
      exportedAt,
      entries: normalized.entries,
      settings: { theme, monthlyGoal },
    },
  };
}

/**
 * Monta o novo estado a partir de um backup importado.
 * A importação conta como um backup feito agora e preserva os avisos já vistos neste aparelho.
 */
export function stateFromBackup(backup, currentState, now = Date.now()) {
  const timestamp = toTimestamp(now);
  return {
    schemaVersion: SCHEMA_VERSION,
    entries: backup.entries.map((entry) => ({ ...entry })),
    settings: {
      theme: backup.settings.theme,
      monthlyGoal: backup.settings.monthlyGoal,
      welcomeSeen: currentState?.settings?.welcomeSeen === true,
      installGuideSeen: currentState?.settings?.installGuideSeen === true,
      lastBackupAt: timestamp,
      backupSnoozedUntil: null,
      createdAt: Number.isFinite(currentState?.settings?.createdAt) ? currentState.settings.createdAt : timestamp,
    },
  };
}

/** Informa se já é hora de lembrar o usuário de exportar um backup. */
export function backupReminderInfo(state, now = Date.now()) {
  const entries = state.entries ?? [];
  if (entries.length === 0) {
    return { due: false, daysSince: 0, never: false, snoozed: false };
  }
  const current = toTimestamp(now);
  const earliestEntry = entries.reduce(
    (min, entry) => Math.min(min, Number.isFinite(entry.createdAt) ? entry.createdAt : current),
    current,
  );
  const lastBackupAt = Number.isFinite(state.settings?.lastBackupAt) && state.settings.lastBackupAt > 0
    ? state.settings.lastBackupAt
    : null;
  const reference = lastBackupAt ?? earliestEntry;
  const days = Math.max(0, Math.floor((current - reference) / DAY_MS));
  const snoozedUntil = Number.isFinite(state.settings?.backupSnoozedUntil) ? state.settings.backupSnoozedUntil : 0;
  const snoozed = current < snoozedUntil;
  return {
    due: !snoozed && days >= BACKUP_REMINDER_DAYS,
    daysSince: days,
    never: lastBackupAt === null,
    snoozed,
  };
}

export function withBackupDone(state, now = Date.now()) {
  return {
    ...state,
    settings: {
      ...state.settings,
      lastBackupAt: toTimestamp(now),
      backupSnoozedUntil: null,
    },
  };
}

export function withBackupSnoozed(state, now = Date.now(), days = BACKUP_SNOOZE_DAYS) {
  return {
    ...state,
    settings: {
      ...state.settings,
      backupSnoozedUntil: toTimestamp(now) + days * DAY_MS,
    },
  };
}
