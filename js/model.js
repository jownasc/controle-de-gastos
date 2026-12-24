/**
 * Regras de negócio, validação e formatação do Controle de gastos.
 * Módulo puro (sem DOM) — usado pelo app e pelos testes em Node.
 */

export const APP_ID = 'controle-de-gastos';
export const SCHEMA_VERSION = 2;
export const MAX_AMOUNT_CENTS = 99999999999; // R$ 999.999.999,99
export const MAX_DESCRIPTION_LENGTH = 80;
export const MAX_ENTRIES_PER_BACKUP = 100000;
export const MAX_RECURRENCES = 5000;
export const MAX_QUICK_TEMPLATES = 4;
export const MAX_TEMPLATE_NAME_LENGTH = 40;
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
]);

/** Formas antigas (v1) que passam a ser tratadas como Pix. */
export const LEGACY_PAYMENT_IDS = Object.freeze(['dinheiro', 'boleto', 'transferencia']);

export const STATUSES = Object.freeze([
  { id: 'pendente', label: 'Pendente' },
  { id: 'pago', label: 'Pago' },
]);

export const MONTHLY_FILTERS = Object.freeze([
  { id: 'todas', label: 'Todas' },
  { id: 'pagas', label: 'Pagas' },
  { id: 'pendentes', label: 'Pendentes' },
]);

/**
 * Tipos de aviso de vencimento por lançamento (mensal).
 * 1 → avisa 1 dia antes e no dia; 3 → avisa 3 dias antes e no dia; 0 → só no dia.
 * O destaque no app começa na janela escolhida e segue até marcar como pago.
 */
export const DUE_ALERT_OPTIONS = Object.freeze([
  { id: 1, label: '1 dia antes e no dia' },
  { id: 3, label: '3 dias antes e no dia' },
  { id: 0, label: 'Só no dia do vencimento' },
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

function isPositiveCents(value) {
  return Number.isInteger(value) && value > 0 && value <= MAX_AMOUNT_CENTS;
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

/** Texto para busca: minúsculas, sem acentos e com espaços simples. */
export function normalizeSearchText(value) {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeMonthlyFilter(value) {
  return MONTHLY_FILTERS.some((filter) => filter.id === value) ? value : 'todas';
}

/* ------------------------------------------------------------------ */
/* Categorias, pagamentos, vencimentos e status                        */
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

/** Converte formas de pagamento antigas para Pix; retorna null se desconhecida. */
export function normalizePaymentId(value) {
  if (typeof value !== 'string') return null;
  if (paymentFor(value)) return value;
  if (LEGACY_PAYMENT_IDS.includes(value)) return 'pix';
  return null;
}

export function statusFor(id) {
  return STATUSES.find((status) => status.id === id) ?? null;
}

export function themeFor(id) {
  return THEMES.find((theme) => theme.id === id) ?? null;
}

export function dueAlertOptionFor(id) {
  return DUE_ALERT_OPTIONS.find((option) => option.id === id) ?? null;
}

/** Dia de vencimento opcional: inteiro de 1 a 31 ou null. */
export function normalizeDueDay(value) {
  if (value === null || value === undefined || value === '') return null;
  const number = typeof value === 'number' ? value : Number(String(value).trim());
  if (!Number.isInteger(number) || number < 1 || number > 31) return null;
  return number;
}

/** Tipo de aviso: 1 (padrão), 3 ou 0. */
export function normalizeAlertLead(value) {
  if (value === null || value === undefined || value === '') return 1;
  const number = typeof value === 'number' ? value : Number(String(value).trim());
  if (number === 0 || number === 1 || number === 3) return number;
  return 1;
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

export function daysInMonth(year, month) {
  return new Date(year, month, 0).getDate();
}

/** Último dia válido para um mês YYYY-MM. */
export function lastDayOfMonth(month) {
  const parsed = parseMonth(month);
  if (!parsed) return 0;
  return daysInMonth(parsed.year, parsed.month);
}

/**
 * Data efetiva do vencimento no mês. Dia 29/30/31 em mês mais curto cai no
 * último dia do mês (31 em abril → 30; em fevereiro → 28/29).
 */
export function dueDateForMonth(month, dueDay) {
  const parsed = parseMonth(month);
  if (!parsed) return null;
  const day = normalizeDueDay(dueDay);
  if (day === null) return null;
  const clamped = Math.min(day, daysInMonth(parsed.year, parsed.month));
  return `${month}-${pad2(clamped)}`;
}

/** Diferença em dias de calendário (to - from), sem sofrer com horário de verão. */
export function calendarDayDiff(fromISO, toISO) {
  if (!isValidDateISO(fromISO) || !isValidDateISO(toISO)) return null;
  const [fy, fm, fd] = fromISO.split('-').map(Number);
  const [ty, tm, td] = toISO.split('-').map(Number);
  return Math.round((Date.UTC(ty, tm - 1, td) - Date.UTC(fy, fm - 1, fd)) / DAY_MS);
}

export function daysBetweenISO(fromISO, toISO) {
  return calendarDayDiff(fromISO, toISO);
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
    dueAlertsEnabled: true,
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
    recurrences: [],
    incomes: {},
    quickTemplates: [],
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
    monthlyGoal: isPositiveCents(goal) ? goal : null,
    dueAlertsEnabled: typeof source.dueAlertsEnabled === 'boolean' ? source.dueAlertsEnabled : true,
    welcomeSeen: source.welcomeSeen === true,
    installGuideSeen: source.installGuideSeen === true,
    lastBackupAt,
    backupSnoozedUntil: snoozedUntil,
    createdAt: Number.isFinite(source.createdAt) && source.createdAt > 0 ? source.createdAt : toTimestamp(now),
  };
}

/** Normaliza um lançamento vindo de backup ou armazenamento. Retorna null se inválido. */
function normalizeEntry(raw, { strict = false } = {}) {
  if (!isPlainObject(raw)) return null;
  const { type } = raw;
  if (type !== 'mensal' && type !== 'diario') return null;
  if (typeof raw.id !== 'string' || raw.id.trim().length === 0 || raw.id.length > 120) return null;
  if (!isPositiveCents(raw.amount)) return null;
  const category = categoryFor(type, raw.category);
  if (!category) return null;
  const payment = normalizePaymentId(raw.payment);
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
    payment,
  };

  if (type === 'mensal') {
    if (!isValidMonth(raw.month)) return null;
    if (!statusFor(raw.status)) return null;

    let dueDay = null;
    if (raw.dueDay !== undefined && raw.dueDay !== null && raw.dueDay !== '') {
      dueDay = normalizeDueDay(raw.dueDay);
      if (dueDay === null && strict) return null;
    }

    let alertLead = 1;
    if (raw.alertLead !== undefined && raw.alertLead !== null && raw.alertLead !== '') {
      if (raw.alertLead === 0 || raw.alertLead === 1 || raw.alertLead === 3) alertLead = raw.alertLead;
      else if (strict) return null;
    }

    let recurrenceId;
    if (raw.recurrenceId !== undefined && raw.recurrenceId !== null && raw.recurrenceId !== '') {
      if (typeof raw.recurrenceId !== 'string' || raw.recurrenceId.trim().length === 0 || raw.recurrenceId.length > 120) {
        if (strict) return null;
      } else {
        recurrenceId = raw.recurrenceId;
      }
    }

    return {
      ...base,
      month: raw.month,
      status: raw.status,
      dueDay,
      alertLead,
      ...(recurrenceId ? { recurrenceId } : {}),
      ...(recurrenceId && raw.recurrenceOverride === true ? { recurrenceOverride: true } : {}),
      createdAt: raw.createdAt,
      updatedAt,
    };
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
    const entry = normalizeEntry(rawEntries[index], { strict });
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

/* --- Recorrências (regras puras) ---------------------------------- */

function normalizeRecurrence(raw, { strict = false } = {}) {
  if (!isPlainObject(raw)) return null;
  if (typeof raw.id !== 'string' || raw.id.trim().length === 0 || raw.id.length > 120) return null;
  if (!isPositiveCents(raw.amount)) return null;
  const category = categoryFor('mensal', raw.category);
  if (!category) return null;
  const payment = normalizePaymentId(raw.payment);
  if (!payment) return null;
  if (typeof raw.description !== 'string') return null;
  if (!isValidMonth(raw.startMonth)) return null;

  let dueDay = null;
  if (raw.dueDay !== undefined && raw.dueDay !== null && raw.dueDay !== '') {
    dueDay = normalizeDueDay(raw.dueDay);
    if (dueDay === null && strict) return null;
  }

  let alertLead = 1;
  if (raw.alertLead !== undefined && raw.alertLead !== null && raw.alertLead !== '') {
    if (raw.alertLead === 0 || raw.alertLead === 1 || raw.alertLead === 3) alertLead = raw.alertLead;
    else if (strict) return null;
  }

  const status = raw.status === 'ended' ? 'ended' : 'active';
  const endedFromMonth = isValidMonth(raw.endedFromMonth) ? raw.endedFromMonth : null;
  const skipped = [];
  if (Array.isArray(raw.skippedMonths)) {
    for (const month of raw.skippedMonths) {
      if (isValidMonth(month) && !skipped.includes(month)) skipped.push(month);
    }
  }
  skipped.sort();

  const createdAt = Number.isFinite(raw.createdAt) && raw.createdAt > 0 ? raw.createdAt : Date.now();
  const updatedAt = Number.isFinite(raw.updatedAt) && raw.updatedAt > 0 ? raw.updatedAt : createdAt;

  return {
    id: raw.id,
    amount: raw.amount,
    category: category.id,
    description: normalizeDescription(raw.description),
    payment,
    dueDay,
    alertLead,
    startMonth: raw.startMonth,
    status,
    endedFromMonth,
    skippedMonths: skipped,
    createdAt,
    updatedAt,
  };
}

function normalizeRecurrences(rawRecurrences, { strict = false } = {}) {
  if (rawRecurrences === undefined || rawRecurrences === null) return { recurrences: [], error: null };
  if (!Array.isArray(rawRecurrences)) {
    return { recurrences: [], error: 'As recorrências do backup estão em formato inválido.' };
  }
  if (rawRecurrences.length > MAX_RECURRENCES) {
    return { recurrences: [], error: 'O backup tem recorrências demais para ser importado.' };
  }
  const recurrences = [];
  const seen = new Set();
  for (let index = 0; index < rawRecurrences.length; index += 1) {
    const recurrence = normalizeRecurrence(rawRecurrences[index], { strict });
    if (!recurrence) {
      if (strict) return { recurrences: [], error: `A recorrência ${index + 1} do backup está inválida.` };
      continue;
    }
    if (seen.has(recurrence.id)) {
      if (strict) return { recurrences: [], error: 'O backup tem recorrências repetidas.' };
      continue;
    }
    seen.add(recurrence.id);
    recurrences.push(recurrence);
  }
  return { recurrences, error: null };
}

/* --- Renda mensal (opcional) -------------------------------------- */

export function normalizeIncomes(raw) {
  if (!isPlainObject(raw)) return {};
  const result = {};
  for (const [month, value] of Object.entries(raw)) {
    if (isValidMonth(month) && isPositiveCents(value)) result[month] = value;
  }
  return result;
}

/* --- Atalhos de lançamento rápido -------------------------------- */

function normalizeTemplateName(value) {
  return String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, MAX_TEMPLATE_NAME_LENGTH);
}

export function validateQuickTemplateDraft(draft) {
  const errors = {};
  const name = normalizeTemplateName(draft?.name);
  if (!name) errors.name = 'Dê um nome ao atalho.';
  if (!isPositiveCents(draft?.amount)) {
    errors.amount = draft?.amount > MAX_AMOUNT_CENTS ? 'Esse valor passa do limite permitido.' : 'Informe um valor maior que zero.';
  }
  if (!categoryFor('diario', draft?.category)) errors.category = 'Escolha uma categoria.';
  if (!normalizePaymentId(draft?.payment)) errors.payment = 'Escolha a forma de pagamento.';
  if (typeof draft?.description === 'string' && draft.description.trim().length > MAX_DESCRIPTION_LENGTH) {
    errors.description = `Use até ${MAX_DESCRIPTION_LENGTH} caracteres.`;
  }
  return { ok: Object.keys(errors).length === 0, errors };
}

export function createQuickTemplate(draft, { id = randomId() } = {}) {
  return {
    id,
    name: normalizeTemplateName(draft.name),
    amount: draft.amount,
    category: draft.category,
    payment: normalizePaymentId(draft.payment) ?? 'pix',
    description: normalizeDescription(draft.description),
  };
}

function normalizeQuickTemplate(raw, { strict = false } = {}) {
  if (!isPlainObject(raw)) return null;
  if (typeof raw.id !== 'string' || raw.id.trim().length === 0 || raw.id.length > 120) return null;
  const name = normalizeTemplateName(raw.name);
  if (!name) return null;
  if (!isPositiveCents(raw.amount)) return null;
  const category = categoryFor('diario', raw.category);
  if (!category) return null;
  const payment = normalizePaymentId(raw.payment);
  if (!payment) return null;
  if (typeof raw.description !== 'string') return null;
  if (strict && raw.description.trim().length > MAX_DESCRIPTION_LENGTH) return null;
  return {
    id: raw.id,
    name,
    amount: raw.amount,
    category: category.id,
    payment,
    description: normalizeDescription(raw.description),
  };
}

function normalizeQuickTemplates(rawTemplates, { strict = false } = {}) {
  if (rawTemplates === undefined || rawTemplates === null) return { quickTemplates: [], error: null };
  if (!Array.isArray(rawTemplates)) {
    return { quickTemplates: [], error: 'Os atalhos do backup estão em formato inválido.' };
  }
  if (rawTemplates.length > MAX_QUICK_TEMPLATES) {
    return { quickTemplates: [], error: 'O backup tem atalhos demais para ser importado.' };
  }
  const quickTemplates = [];
  const seen = new Set();
  for (let index = 0; index < rawTemplates.length; index += 1) {
    const template = normalizeQuickTemplate(rawTemplates[index], { strict });
    if (!template) {
      if (strict) return { quickTemplates: [], error: `O atalho ${index + 1} do backup está inválido.` };
      continue;
    }
    if (seen.has(template.id)) {
      if (strict) return { quickTemplates: [], error: 'O backup tem atalhos repetidos.' };
      continue;
    }
    seen.add(template.id);
    quickTemplates.push(template);
  }
  return { quickTemplates, error: null };
}

/** Valida o estado carregado do IndexedDB. Retorna null se o formato for irreconhecível. */
export function normalizeStoredState(raw, now = Date.now()) {
  if (!isPlainObject(raw) || !Array.isArray(raw.entries)) return null;
  const { entries } = normalizeEntries(raw.entries, { strict: false });
  const { recurrences } = normalizeRecurrences(raw.recurrences, { strict: false });
  const { quickTemplates } = normalizeQuickTemplates(raw.quickTemplates, { strict: false });
  return {
    schemaVersion: SCHEMA_VERSION,
    entries,
    recurrences,
    incomes: normalizeIncomes(raw.incomes),
    quickTemplates,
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
  if (!isPositiveCents(draft?.amount)) {
    errors.amount = draft?.amount > MAX_AMOUNT_CENTS ? 'Esse valor passa do limite permitido.' : 'Informe um valor maior que zero.';
  }
  if (!categoryFor(type, draft?.category)) {
    errors.category = 'Escolha uma categoria.';
  }
  if (!normalizePaymentId(draft?.payment)) {
    errors.payment = 'Escolha a forma de pagamento.';
  }
  if (typeof draft?.description === 'string' && draft.description.trim().length > MAX_DESCRIPTION_LENGTH) {
    errors.description = `Use até ${MAX_DESCRIPTION_LENGTH} caracteres.`;
  }

  if (type === 'mensal') {
    if (!isValidMonth(draft?.month)) errors.date = 'Informe um mês válido.';
    if (!statusFor(draft?.status)) errors.status = 'Escolha o status.';

    const rawDue = draft?.dueDay;
    if (rawDue !== null && rawDue !== undefined && String(rawDue).trim() !== '') {
      const text = String(rawDue).trim();
      const number = Number(text);
      if (!/^\d{1,2}$/.test(text) || !Number.isInteger(number) || number < 1 || number > 31) {
        errors.dueDay = 'Informe um dia entre 1 e 31.';
      }
    }
    if (draft?.alertLead !== undefined && draft?.alertLead !== null && draft?.alertLead !== ''
      && !dueAlertOptionFor(Number(draft.alertLead))) {
      errors.alertLead = 'Escolha o tipo de aviso.';
    }
  } else if (type === 'diario') {
    if (!isValidDateISO(draft?.date)) errors.date = 'Informe uma data válida.';
  }

  return { ok: Object.keys(errors).length === 0, errors };
}

function recurrenceFieldsFromDraft(draft) {
  return {
    amount: draft.amount,
    category: draft.category,
    description: normalizeDescription(draft.description),
    payment: normalizePaymentId(draft.payment) ?? 'pix',
    dueDay: normalizeDueDay(draft.dueDay),
    alertLead: normalizeAlertLead(draft.alertLead),
  };
}

function entryFromDraft(draft, { id, createdAt, now }) {
  const base = {
    id,
    type: draft.type,
    amount: draft.amount,
    category: draft.category,
    description: normalizeDescription(draft.description),
    payment: normalizePaymentId(draft.payment) ?? draft.payment,
  };
  if (draft.type === 'mensal') {
    return {
      ...base,
      month: draft.month,
      status: draft.status,
      dueDay: normalizeDueDay(draft.dueDay),
      alertLead: normalizeAlertLead(draft.alertLead),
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

export function addEntry(entries, draft, { now = Date.now(), id = randomId(), recurrenceId = null } = {}) {
  const entry = entryFromDraft(draft, { id, createdAt: now, now });
  if (draft.type === 'mensal' && recurrenceId) entry.recurrenceId = recurrenceId;
  return { entries: [...entries, entry], entry };
}

/** Edita um lançamento; preserva id e createdAt e descarta campos do tipo antigo. */
export function editEntry(entries, id, draft, { now = Date.now() } = {}) {
  const index = entries.findIndex((entry) => entry.id === id);
  if (index === -1) return { entries, entry: null };
  const current = entries[index];
  const entry = entryFromDraft(draft, { id: current.id, createdAt: current.createdAt, now });
  if (current.recurrenceId && draft.type === 'mensal') {
    entry.recurrenceId = current.recurrenceId;
    if (current.recurrenceOverride) entry.recurrenceOverride = true;
  }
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
/* Vencimentos e avisos                                                */
/* ------------------------------------------------------------------ */

/**
 * Informações de vencimento de um lançamento mensal pendente.
 * Retorna null para diários, contas pagas ou sem dueDay? Não: sem dueDay
 * retorna label "Sem dia". Pagos/diários retornam null.
 */
export function dueInfo(entry, todayISO = getTodayISO()) {
  if (!entry || entry.type !== 'mensal' || entry.status !== 'pendente') return null;
  if (!isValidDateISO(todayISO)) return null;
  const dueDay = normalizeDueDay(entry.dueDay);
  const lead = normalizeAlertLead(entry.alertLead);
  const base = { dueDay, alertLead: lead, hasDue: dueDay !== null };
  if (dueDay === null) {
    return {
      ...base,
      dueDate: null,
      daysUntil: null,
      label: 'Sem dia',
      tone: 'neutral',
      alert: false,
      isOverdue: false,
      isToday: false,
      isTomorrow: false,
    };
  }
  const dueDate = dueDateForMonth(entry.month, dueDay);
  if (!dueDate) {
    return {
      ...base, dueDate: null, daysUntil: null, label: 'Sem dia', tone: 'neutral', alert: false,
      isOverdue: false, isToday: false, isTomorrow: false,
    };
  }
  const daysUntil = calendarDayDiff(todayISO, dueDate);
  const dayOfMonth = Number(dueDate.slice(8, 10));
  let label;
  let tone = 'neutral';
  let alert = false;
  if (daysUntil < 0) {
    const n = Math.abs(daysUntil);
    label = `Atrasada há ${n} ${n === 1 ? 'dia' : 'dias'}`;
    tone = 'warm';
    alert = true;
  } else if (daysUntil === 0) {
    label = 'Vence hoje';
    tone = 'warm';
    alert = true;
  } else if (daysUntil === 1) {
    label = 'Vence amanhã';
    if (lead >= 1) {
      tone = 'warm';
      alert = true;
    }
  } else if (daysUntil <= lead) {
    label = `Vence em ${daysUntil} dias`;
    tone = 'warm';
    alert = true;
  } else {
    label = `Dia ${dayOfMonth}`;
  }
  return {
    ...base,
    dueDate,
    daysUntil,
    label,
    tone,
    alert,
    isOverdue: daysUntil < 0,
    isToday: daysUntil === 0,
    isTomorrow: daysUntil === 1,
  };
}

export function isDueAlertActive(info, alertsEnabled = true) {
  return Boolean(alertsEnabled && info && info.alert);
}

/**
 * Pendências mensais para o bloco "Para pagar": mês selecionado e anteriores.
 * Ordem: atrasadas → vencendo hoje/amanhã (por dia) → demais com dia → sem dia.
 */
export function pendingToPay(entries, month, todayISO = getTodayISO()) {
  const items = entries
    .filter((entry) => entry.type === 'mensal' && entry.status === 'pendente' && entry.month <= month)
    .map((entry) => ({ entry, info: dueInfo(entry, todayISO) }));

  function groupOf(info) {
    if (!info.hasDue) return 3;
    if (info.daysUntil < 0) return 0;
    if (info.daysUntil <= 1) return 1;
    return 2;
  }

  items.sort((a, b) => {
    const groupDiff = groupOf(a.info) - groupOf(b.info);
    if (groupDiff !== 0) return groupDiff;
    if (groupOf(a.info) !== 3) {
      if (a.info.dueDate < b.info.dueDate) return -1;
      if (a.info.dueDate > b.info.dueDate) return 1;
    }
    if (a.entry.month !== b.entry.month) return a.entry.month < b.entry.month ? 1 : -1;
    return (b.entry.createdAt - a.entry.createdAt) || 0;
  });

  let total = 0;
  let alertCount = 0;
  let overdueCount = 0;
  for (const { entry, info } of items) {
    total += entry.amount;
    if (info.alert) alertCount += 1;
    if (info.isOverdue) overdueCount += 1;
  }
  return {
    items,
    entries: items.map(({ entry }) => entry),
    count: items.length,
    total,
    alertCount,
    overdueCount,
  };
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
/* Busca e filtros (4.3)                                               */
/* ------------------------------------------------------------------ */

const ALL_CATEGORY_IDS = new Set([
  ...MONTHLY_CATEGORIES.map((category) => category.id),
  ...DAILY_CATEGORIES.map((category) => category.id),
]);

export function normalizeEntryFilters(raw = {}) {
  const source = isPlainObject(raw) ? raw : {};
  const query = typeof source.query === 'string' ? source.query.replace(/\s+/g, ' ').slice(0, 80) : '';
  const payment = source.payment === 'todos' || paymentFor(source.payment) ? source.payment : 'todos';
  const category = typeof source.category === 'string' && source.category !== 'todas' && ALL_CATEGORY_IDS.has(source.category)
    ? source.category
    : 'todas';
  return { query, payment, category };
}

export function hasActiveEntryFilters(filters) {
  const normalized = normalizeEntryFilters(filters);
  return normalized.query.trim() !== '' || normalized.payment !== 'todos' || normalized.category !== 'todas';
}

/** Busca sem acento nem caixa em descrição e nome da categoria, + método e categoria. */
export function filterEntries(entries, filters) {
  const { query, payment, category } = normalizeEntryFilters(filters);
  const tokens = normalizeSearchText(query).split(' ').filter(Boolean);
  return entries.filter((entry) => {
    if (payment !== 'todos' && entry.payment !== payment) return false;
    if (category !== 'todas' && entry.category !== category) return false;
    if (tokens.length === 0) return true;
    const categoryLabel = categoryFor(entry.type, entry.category)?.label ?? '';
    const haystack = normalizeSearchText(`${categoryLabel} ${entry.description}`);
    return tokens.every((token) => haystack.includes(token));
  });
}

/** Entradas de uma categoria em um mês (para o sheet de detalhe do Comparar). */
export function entriesByCategory(entries, month, categoryId) {
  return entries
    .filter((entry) => monthOf(entry) === month && entry.category === categoryId)
    .sort((a, b) => {
      const dateA = a.type === 'diario' ? a.date : `${a.month}-01`;
      const dateB = b.type === 'diario' ? b.date : `${b.month}-01`;
      if (dateA !== dateB) return dateA < dateB ? 1 : -1;
      return b.createdAt - a.createdAt;
    });
}

/* ------------------------------------------------------------------ */
/* Renda mensal e atalhos                                              */
/* ------------------------------------------------------------------ */

/** Define (ou remove, com null/0) a renda de um mês. */
export function setMonthlyIncome(incomes, month, cents) {
  const next = normalizeIncomes(incomes);
  if (!isValidMonth(month)) return next;
  if (cents === null || cents === undefined || cents === 0) {
    delete next[month];
    return next;
  }
  if (!isPositiveCents(cents)) return next;
  next[month] = cents;
  return next;
}

export function addQuickTemplate(templates, draft, { id = randomId() } = {}) {
  const list = Array.isArray(templates) ? templates : [];
  if (list.length >= MAX_QUICK_TEMPLATES) {
    return { templates: list, template: null, error: `Você pode ter até ${MAX_QUICK_TEMPLATES} atalhos.` };
  }
  const validation = validateQuickTemplateDraft(draft);
  if (!validation.ok) {
    return { templates: list, template: null, error: Object.values(validation.errors)[0] };
  }
  const template = createQuickTemplate(draft, { id });
  return { templates: [...list, template], template, error: null };
}

export function editQuickTemplate(templates, id, draft) {
  const list = Array.isArray(templates) ? templates : [];
  const index = list.findIndex((template) => template.id === id);
  if (index === -1) return { templates: list, template: null, error: 'Atalho não encontrado.' };
  const validation = validateQuickTemplateDraft(draft);
  if (!validation.ok) {
    return { templates: list, template: null, error: Object.values(validation.errors)[0] };
  }
  const template = createQuickTemplate(draft, { id });
  const next = list.slice();
  next[index] = template;
  return { templates: next, template, error: null };
}

export function deleteQuickTemplate(templates, id) {
  return (Array.isArray(templates) ? templates : []).filter((template) => template.id !== id);
}

/* ------------------------------------------------------------------ */
/* Recorrências mensais (1.4)                                          */
/* ------------------------------------------------------------------ */

export function createRecurrence(draft, { now = Date.now(), id = randomId() } = {}) {
  const fields = recurrenceFieldsFromDraft(draft);
  const startMonth = isValidMonth(draft.month) ? draft.month : getCurrentMonth(now);
  return {
    id,
    ...fields,
    startMonth,
    status: 'active',
    endedFromMonth: null,
    skippedMonths: [],
    createdAt: now,
    updatedAt: now,
  };
}

/** Liga um lançamento já existente a uma regra de recorrência. */
export function attachRecurrenceToEntry(entries, entryId, recurrenceId, now = Date.now()) {
  let changed = false;
  const next = entries.map((entry) => {
    if (entry.id !== entryId || entry.type !== 'mensal' || entry.recurrenceId === recurrenceId) return entry;
    changed = true;
    const copy = { ...entry, recurrenceId, updatedAt: now };
    delete copy.recurrenceOverride;
    return copy;
  });
  return changed ? next : entries;
}

/**
 * Edita um lançamento mensal, com escolha de propagação para recorrentes:
 * scope 'future' atualiza regra + gerados futuros ainda não sobrescritos;
 * scope 'only' altera só este mês (marca recurrenceOverride).
 */
export function editRecurringEntry(part, id, draft, { scope = 'future', now = Date.now() } = {}) {
  const entries = part?.entries ?? [];
  const recurrences = part?.recurrences ?? [];
  const index = entries.findIndex((entry) => entry.id === id);
  if (index === -1) return { entries, recurrences, entry: null };
  const current = entries[index];
  const nextEntries = entries.slice();
  let nextRecurrences = recurrences;

  const updated = entryFromDraft(draft, { id: current.id, createdAt: current.createdAt, now });

  if (!current.recurrenceId) {
    nextEntries[index] = updated;
    return { entries: nextEntries, recurrences: nextRecurrences, entry: updated };
  }

  const recIndex = recurrences.findIndex((recurrence) => recurrence.id === current.recurrenceId);

  // Virou diário: deixa de ser gerado pela recorrência e pula este mês.
  if (draft.type !== 'mensal') {
    if (recIndex !== -1) {
      nextRecurrences = recurrences.map((recurrence, i) => {
        if (i !== recIndex) return recurrence;
        const skipped = new Set(recurrence.skippedMonths ?? []);
        skipped.add(current.month);
        return { ...recurrence, skippedMonths: [...skipped].sort(), updatedAt: now };
      });
    }
    nextEntries[index] = updated;
    return { entries: nextEntries, recurrences: nextRecurrences, entry: updated };
  }

  updated.recurrenceId = current.recurrenceId;

  if (scope === 'only' || recIndex === -1) {
    updated.recurrenceOverride = true;
    nextEntries[index] = updated;
    return { entries: nextEntries, recurrences: nextRecurrences, entry: updated };
  }

  // Este mês e os próximos: atualiza a regra e os gerados futuros não sobrescritos.
  const fields = recurrenceFieldsFromDraft(draft);
  nextRecurrences = recurrences.map((recurrence, i) => (
    i === recIndex ? { ...recurrence, ...fields, updatedAt: now } : recurrence
  ));
  for (let i = 0; i < entries.length; i += 1) {
    if (i === index) {
      nextEntries[i] = updated;
      continue;
    }
    const entry = entries[i];
    if (entry.type !== 'mensal' || entry.recurrenceId !== current.recurrenceId) continue;
    if (entry.recurrenceOverride || entry.status !== 'pendente') continue;
    if (entry.month < current.month) continue;
    nextEntries[i] = {
      ...entry,
      ...fields,
      updatedAt: now,
    };
  }
  return { entries: nextEntries, recurrences: nextRecurrences, entry: updated };
}

/** Materializa os pendentes faltantes das recorrências ativas para um mês. */
export function materializeRecurrences(entries, recurrences, month, { now = Date.now(), makeId = randomId } = {}) {
  if (!isValidMonth(month)) return { entries, created: 0 };
  const existing = new Set();
  for (const entry of entries) {
    if (entry.type === 'mensal' && entry.recurrenceId) {
      existing.add(`${entry.recurrenceId}|${entry.month}`);
    }
  }
  const active = (recurrences ?? [])
    .filter((recurrence) => (
      recurrence.status === 'active'
      && recurrence.startMonth <= month
      && !(recurrence.skippedMonths ?? []).includes(month)
    ))
    .sort((a, b) => (a.createdAt - b.createdAt) || (a.id < b.id ? -1 : 1));

  let next = entries;
  let created = 0;
  for (const recurrence of active) {
    const key = `${recurrence.id}|${month}`;
    if (existing.has(key)) continue;
    const entry = {
      id: makeId(),
      type: 'mensal',
      amount: recurrence.amount,
      category: recurrence.category,
      description: recurrence.description,
      payment: recurrence.payment,
      month,
      status: 'pendente',
      dueDay: normalizeDueDay(recurrence.dueDay),
      alertLead: normalizeAlertLead(recurrence.alertLead),
      recurrenceId: recurrence.id,
      createdAt: now,
      updatedAt: now,
    };
    next = [...next, entry];
    existing.add(key);
    created += 1;
  }
  return { entries: next, created };
}

/** Materializa vários meses de uma vez (idempotente, meses únicos em ordem). */
export function materializeForMonths(entries, recurrences, months, { now = Date.now(), makeId = randomId } = {}) {
  const unique = [...new Set((months ?? []).filter(isValidMonth))].sort();
  let next = entries;
  let created = 0;
  for (const month of unique) {
    const result = materializeRecurrences(next, recurrences, month, { now, makeId });
    next = result.entries;
    created += result.created;
  }
  return { entries: next, created };
}

/**
 * Encerra a recorrência a partir de fromMonth (o mês fromMonth já criado fica).
 * Pendentes gerados em meses futuros são removidos; histórico fica.
 */
export function endRecurrence(part, id, fromMonth, now = Date.now()) {
  const entries = part?.entries ?? [];
  const recurrences = part?.recurrences ?? [];
  const rec = recurrences.find((recurrence) => recurrence.id === id);
  if (!rec || !isValidMonth(fromMonth)) return { entries, recurrences };
  const nextRecurrences = recurrences.map((recurrence) => (
    recurrence.id === id
      ? { ...recurrence, status: 'ended', endedFromMonth: fromMonth, updatedAt: now }
      : recurrence
  ));
  const nextEntries = entries.filter((entry) => !(
    entry.type === 'mensal'
    && entry.recurrenceId === id
    && entry.status === 'pendente'
    && entry.month > fromMonth
  ));
  return { entries: nextEntries, recurrences: nextRecurrences };
}

/** Reativa uma recorrência encerrada, gerando a partir de fromMonth. */
export function reactivateRecurrence(part, id, fromMonth, now = Date.now()) {
  const entries = part?.entries ?? [];
  const recurrences = part?.recurrences ?? [];
  const rec = recurrences.find((recurrence) => recurrence.id === id);
  if (!rec || !isValidMonth(fromMonth)) return { entries, recurrences };
  const nextRecurrences = recurrences.map((recurrence) => (
    recurrence.id === id
      ? {
        ...recurrence,
        status: 'active',
        endedFromMonth: null,
        startMonth: fromMonth,
        skippedMonths: (recurrence.skippedMonths ?? []).filter((month) => month > fromMonth),
        updatedAt: now,
      }
      : recurrence
  ));
  return { entries, recurrences: nextRecurrences };
}

/** Exclui a regra; lançamentos já criados viram avulsos (histórico preservado). */
export function deleteRecurrenceRule(part, id) {
  const entries = part?.entries ?? [];
  const recurrences = part?.recurrences ?? [];
  if (!recurrences.some((recurrence) => recurrence.id === id)) return { entries, recurrences };
  const nextRecurrences = recurrences.filter((recurrence) => recurrence.id !== id);
  const nextEntries = entries.map((entry) => {
    if (entry.recurrenceId !== id) return entry;
    const copy = { ...entry };
    delete copy.recurrenceId;
    delete copy.recurrenceOverride;
    return copy;
  });
  return { entries: nextEntries, recurrences: nextRecurrences };
}

/**
 * Atualiza a regra pelo sheet "Contas fixas" e propaga para os pendentes
 * gerados a partir de fromMonth (inclusive). Não mexe em status.
 */
export function updateRecurrenceRule(part, id, draft, { fromMonth = null, now = Date.now() } = {}) {
  const entries = part?.entries ?? [];
  const recurrences = part?.recurrences ?? [];
  const rec = recurrences.find((recurrence) => recurrence.id === id);
  if (!rec) return { entries, recurrences };
  const fields = {
    amount: draft.amount,
    category: draft.category,
    description: normalizeDescription(draft.description),
    payment: normalizePaymentId(draft.payment) ?? rec.payment,
    dueDay: normalizeDueDay(draft.dueDay),
    alertLead: normalizeAlertLead(draft.alertLead),
  };
  const startMonth = isValidMonth(draft.startMonth ?? draft.month) ? (draft.startMonth ?? draft.month) : rec.startMonth;
  const nextRecurrences = recurrences.map((recurrence) => (
    recurrence.id === id ? { ...recurrence, ...fields, startMonth, updatedAt: now } : recurrence
  ));
  const cutoff = isValidMonth(fromMonth) ? fromMonth : startMonth;
  const nextEntries = entries.map((entry) => {
    if (entry.type !== 'mensal' || entry.recurrenceId !== id || entry.recurrenceOverride) return entry;
    if (entry.month < cutoff || entry.status !== 'pendente') return entry;
    return { ...entry, ...fields, updatedAt: now };
  });
  return { entries: nextEntries, recurrences: nextRecurrences };
}

/**
 * Exclui um lançamento gerado:
 * - mode 'skip': pula só este mês (a recorrência continua nos próximos);
 * - mode 'end': encerra a recorrência a partir deste mês (meses anteriores ficam).
 * Para lançamento avulso, apenas exclui.
 */
export function deleteRecurringEntry(part, entryId, mode = 'delete', now = Date.now()) {
  const entries = part?.entries ?? [];
  const recurrences = part?.recurrences ?? [];
  const current = entries.find((entry) => entry.id === entryId);
  if (!current) return { entries, recurrences };
  if (!current.recurrenceId) {
    return { entries: deleteEntry(entries, entryId), recurrences };
  }
  const recIndex = recurrences.findIndex((recurrence) => recurrence.id === current.recurrenceId);
  if (mode === 'skip') {
    const nextRecurrences = recurrences.map((recurrence, i) => {
      if (i !== recIndex) return recurrence;
      const skipped = new Set(recurrence.skippedMonths ?? []);
      skipped.add(current.month);
      return { ...recurrence, skippedMonths: [...skipped].sort(), updatedAt: now };
    });
    return { entries: deleteEntry(entries, entryId), recurrences: nextRecurrences };
  }
  // mode 'end' (ou qualquer outro): encerra a partir deste mês.
  const nextRecurrences = recurrences.map((recurrence, i) => (
    i === recIndex
      ? { ...recurrence, status: 'ended', endedFromMonth: current.month, updatedAt: now }
      : recurrence
  ));
  const nextEntries = entries.filter((entry) => {
    if (entry.id === entryId) return false;
    if (entry.type !== 'mensal' || entry.recurrenceId !== current.recurrenceId) return true;
    if (entry.month < current.month) return true;
    // Meses futuros/atuais: remove pendentes; pagos ficam como avulsos.
    if (entry.status === 'pendente') return false;
    return true;
  }).map((entry) => {
    if (entry.type !== 'mensal' || entry.recurrenceId !== current.recurrenceId || entry.month < current.month) return entry;
    const copy = { ...entry };
    delete copy.recurrenceId;
    delete copy.recurrenceOverride;
    return copy;
  });
  return { entries: nextEntries, recurrences: nextRecurrences };
}

/* ------------------------------------------------------------------ */
/* Comparar meses (2)                                                  */
/* ------------------------------------------------------------------ */

function deltaOf(current, previous) {
  const diff = current - previous;
  let percent = null;
  if (previous > 0) percent = Math.round((diff / previous) * 100) || 0;
  else if (current === 0) percent = 0;
  return {
    current,
    previous,
    diff,
    percent,
    isNew: previous === 0 && current > 0,
  };
}

function categoryTotals(entries, month) {
  const map = new Map();
  for (const entry of entries) {
    if (monthOf(entry) !== month) continue;
    const category = categoryFor(entry.type, entry.category);
    const id = category?.id ?? entry.category;
    const current = map.get(id) ?? {
      id,
      label: category?.label ?? 'Outros',
      icon: category?.icon ?? 'dots',
      amount: 0,
      count: 0,
      monthlyAmount: 0,
      dailyAmount: 0,
    };
    current.amount += entry.amount;
    current.count += 1;
    if (entry.type === 'mensal') current.monthlyAmount += entry.amount;
    else current.dailyAmount += entry.amount;
    map.set(id, current);
  }
  return map;
}

function paymentTotals(entries, month) {
  const totals = new Map(PAYMENT_METHODS.map((payment) => [payment.id, {
    id: payment.id,
    label: payment.label,
    amount: 0,
  }]));
  for (const entry of entries) {
    if (monthOf(entry) !== month) continue;
    const item = totals.get(entry.payment);
    if (!item) continue;
    item.amount += entry.amount;
  }
  return totals;
}

function cumulativeSeries(entries, month, endDay) {
  const totals = monthTotals(entries, month);
  const dailyByDay = new Array(endDay + 1).fill(0);
  for (const entry of entries) {
    if (entry.type !== 'diario' || !entry.date.startsWith(`${month}-`)) continue;
    const day = Number(entry.date.slice(8, 10));
    if (day >= 1 && day <= endDay) dailyByDay[day] += entry.amount;
  }
  let running = totals.monthly; // contas fixas entram no acumulado desde o dia 1
  const series = [];
  for (let day = 1; day <= endDay; day += 1) {
    running += dailyByDay[day];
    series.push({ day, amount: running });
  }
  return series;
}

/** Agrupa as categorias do mês B em top N + "Outras". */
export function groupTopCategories(categories, limit = 5) {
  const list = Array.isArray(categories) ? categories : [];
  if (list.length <= limit) return list.map((item) => ({ ...item }));
  const top = list.slice(0, limit).map((item) => ({ ...item }));
  const rest = list.slice(limit);
  let amount = 0;
  let count = 0;
  let previousAmount = 0;
  for (const item of rest) {
    amount += item.amount;
    count += item.count;
    previousAmount += item.previousAmount ?? 0;
  }
  const delta = deltaOf(amount, previousAmount);
  const total = list.reduce((sum, item) => sum + item.amount, 0);
  return [
    ...top,
    {
      id: 'outras',
      label: 'Outras',
      icon: 'dots',
      isOthers: true,
      amount,
      count,
      previousAmount,
      diff: delta.diff,
      percent: delta.percent,
      isNew: delta.isNew,
      share: total > 0 ? amount / total : 0,
      sharePercent: total > 0 ? Math.round((amount / total) * 100) : 0,
      partsCount: rest.length,
    },
  ];
}

/**
 * Comparativo puro entre dois meses.
 * monthA = referência (anterior); monthB = mês comparado (rota atual).
 */
export function compareMonths(state, monthA, monthB, { todayISO = null, now = Date.now() } = {}) {
  const entries = state?.entries ?? [];
  const incomes = normalizeIncomes(state?.incomes);
  const settings = state?.settings ?? {};
  const B = isValidMonth(monthB) ? monthB : getCurrentMonth(now);
  const A = isValidMonth(monthA) ? monthA : shiftMonth(B, -1);
  const today = isValidDateISO(todayISO) ? todayISO : getTodayISO(now);
  const currentMonth = today.slice(0, 7);
  const todayDay = Number(today.slice(8, 10));

  const totalsA = monthTotals(entries, A);
  const totalsB = monthTotals(entries, B);
  const totalDelta = deltaOf(totalsB.total, totalsA.total);

  const daysA = lastDayOfMonth(A);
  const daysB = lastDayOfMonth(B);
  const aIsCurrent = A === currentMonth;
  const bIsCurrent = B === currentMonth;
  const endDayB = bIsCurrent ? Math.min(todayDay, daysB) : daysB;
  let endDayA;
  if (bIsCurrent) endDayA = Math.min(todayDay, daysA);
  else if (aIsCurrent) endDayA = Math.min(todayDay, daysA);
  else endDayA = daysA;

  const seriesA = cumulativeSeries(entries, A, endDayA);
  const seriesB = cumulativeSeries(entries, B, endDayB);
  const sharedDay = Math.max(1, Math.min(endDayB, endDayA));
  const bAtShared = seriesB[sharedDay - 1]?.amount ?? 0;
  const aAtShared = seriesA[sharedDay - 1]?.amount ?? 0;
  const comparedB = bIsCurrent ? bAtShared : totalsB.total;
  const comparedA = bIsCurrent ? aAtShared : totalsA.total;
  let maxValue = 0;
  for (const point of seriesA) if (point.amount > maxValue) maxValue = point.amount;
  for (const point of seriesB) if (point.amount > maxValue) maxValue = point.amount;

  const rhythm = {
    bIsCurrent,
    aIsCurrent,
    endDayB,
    endDayA,
    sharedDay,
    b: seriesB,
    a: seriesA,
    maxValue,
    mode: bIsCurrent ? 'today' : 'full',
    bCompared: comparedB,
    aCompared: comparedA,
    deltaCompared: deltaOf(comparedB, comparedA),
    partialA: bIsCurrent && endDayA < daysA,
  };

  const goal = isPositiveCents(settings.monthlyGoal) ? settings.monthlyGoal : null;
  const progressB = goal ? goalProgress(totalsB.total, goal) : null;
  let projection = null;
  if (bIsCurrent) {
    const projectedTotal = Math.round((totalsB.total / Math.max(1, todayDay)) * daysB);
    projection = {
      projectedTotal,
      elapsedDays: todayDay,
      daysInMonth: daysB,
      goal,
      goalDiffPercent: goal ? (Math.round(((projectedTotal - goal) / goal) * 100) || 0) : null,
    };
  }

  const mapA = categoryTotals(entries, A);
  const bCategories = [...categoryTotals(entries, B).values()]
    .map((category) => {
      const previousAmount = mapA.get(category.id)?.amount ?? 0;
      const delta = deltaOf(category.amount, previousAmount);
      return {
        ...category,
        previousAmount,
        diff: delta.diff,
        percent: delta.percent,
        isNew: delta.isNew,
        share: totalsB.total > 0 ? category.amount / totalsB.total : 0,
        sharePercent: totalsB.total > 0 ? Math.round((category.amount / totalsB.total) * 100) : 0,
      };
    })
    .sort((a, b) => (b.amount - a.amount) || a.label.localeCompare(b.label, 'pt-BR'));

  const paymentsA = paymentTotals(entries, A);
  const paymentsB = paymentTotals(entries, B);
  const bPayments = PAYMENT_METHODS.map((payment) => {
    const item = paymentsB.get(payment.id) ?? { amount: 0 };
    const previousAmount = paymentsA.get(payment.id)?.amount ?? 0;
    const delta = deltaOf(item.amount, previousAmount);
    const countB = entries.filter((entry) => monthOf(entry) === B && entry.payment === payment.id).length;
    return {
      id: payment.id,
      label: payment.label,
      amount: item.amount,
      count: countB,
      previousAmount,
      diff: delta.diff,
      percent: delta.percent,
      isNew: delta.isNew,
      share: totalsB.total > 0 ? item.amount / totalsB.total : 0,
      sharePercent: totalsB.total > 0 ? Math.round((item.amount / totalsB.total) * 100) : 0,
    };
  });
  const payAmount = (id) => bPayments.find((payment) => payment.id === id)?.amount ?? 0;
  const payCount = (id) => bPayments.find((payment) => payment.id === id)?.count ?? 0;
  const payments = {
    b: bPayments,
    summary: {
      nowTotal: payAmount('pix') + payAmount('debito'),
      nowCount: payCount('pix') + payCount('debito'),
      creditTotal: payAmount('credito'),
      creditCount: payCount('credito'),
    },
  };

  const months = [];
  for (let offset = -5; offset <= 0; offset += 1) {
    const month = shiftMonth(B, offset);
    const totals = monthTotals(entries, month);
    months.push({
      month,
      short: monthShort(month),
      label: monthLabel(month),
      total: totals.total,
      monthly: totals.monthly,
      daily: totals.daily,
      count: totals.totalCount,
    });
  }

  const incomeB = incomes[B] ?? null;
  const incomeA = incomes[A] ?? null;
  const leftB = incomeB !== null ? incomeB - totalsB.total : null;
  const leftA = incomeA !== null ? incomeA - totalsA.total : null;
  const income = {
    b: incomeB,
    a: incomeA,
    leftB,
    leftA,
    leftPercentB: incomeB ? Math.round((leftB / incomeB) * 100) || 0 : null,
    spentPercentB: incomeB ? Math.round((totalsB.total / incomeB) * 100) || 0 : null,
    leftPercentA: incomeA ? Math.round((leftA / incomeA) * 100) || 0 : null,
    leftDelta: leftB !== null && leftA !== null ? leftB - leftA : null,
  };

  return {
    a: A,
    b: B,
    labels: { a: monthLabel(A), b: monthLabel(B) },
    sameMonth: A === B,
    todayISO: today,
    currentMonth,
    bIsCurrent,
    aIsCurrent,
    totals: { a: totalsA, b: totalsB },
    delta: {
      total: totalDelta,
      monthly: deltaOf(totalsB.monthly, totalsA.monthly),
      daily: deltaOf(totalsB.daily, totalsA.daily),
    },
    hasData: {
      a: totalsA.totalCount > 0,
      b: totalsB.totalCount > 0,
      any: totalsA.totalCount > 0 || totalsB.totalCount > 0,
    },
    categories: { b: bCategories },
    payments,
    rhythm,
    months,
    goal: {
      value: goal,
      progress: progressB,
      projection,
    },
    income,
    pending: {
      amount: totalsB.pending,
      count: totalsB.pendingCount,
    },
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
    dueDay: source.dueDay ?? null,
    alertLead: normalizeAlertLead(source.alertLead),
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
/* Backup (schema 2; aceita importar schema 1)                         */
/* ------------------------------------------------------------------ */

export function buildBackup(state, now = Date.now()) {
  const entries = normalizeEntries(state?.entries ?? [], { strict: false }).entries;
  const recurrences = normalizeRecurrences(state?.recurrences, { strict: false }).recurrences;
  const quickTemplates = normalizeQuickTemplates(state?.quickTemplates, { strict: false }).quickTemplates;
  const incomes = normalizeIncomes(state?.incomes);
  const settings = normalizeSettings(state?.settings, now);
  return {
    app: APP_ID,
    schemaVersion: SCHEMA_VERSION,
    exportedAt: new Date(toTimestamp(now)).toISOString(),
    data: {
      entries,
      recurrences,
      incomes,
      quickTemplates,
      settings: {
        theme: settings.theme,
        monthlyGoal: settings.monthlyGoal,
        dueAlertsEnabled: settings.dueAlertsEnabled,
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
    if (!isPositiveCents(rawSettings.monthlyGoal)) {
      return { ok: false, error: 'A meta mensal do backup está inválida.' };
    }
    monthlyGoal = rawSettings.monthlyGoal;
  }
  const dueAlertsEnabled = typeof rawSettings.dueAlertsEnabled === 'boolean' ? rawSettings.dueAlertsEnabled : true;

  let recurrences = [];
  let incomes = {};
  let quickTemplates = [];
  if (raw.schemaVersion >= 2) {
    const normalizedRecurrences = normalizeRecurrences(raw.data.recurrences, { strict: true });
    if (normalizedRecurrences.error) return { ok: false, error: normalizedRecurrences.error };
    recurrences = normalizedRecurrences.recurrences;

    if (raw.data.incomes !== undefined && raw.data.incomes !== null && !isPlainObject(raw.data.incomes)) {
      return { ok: false, error: 'A renda mensal do backup está inválida.' };
    }
    incomes = normalizeIncomes(raw.data.incomes);

    const normalizedTemplates = normalizeQuickTemplates(raw.data.quickTemplates, { strict: true });
    if (normalizedTemplates.error) return { ok: false, error: normalizedTemplates.error };
    quickTemplates = normalizedTemplates.quickTemplates;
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
      recurrences,
      incomes,
      quickTemplates,
      settings: { theme, monthlyGoal, dueAlertsEnabled },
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
    entries: (backup.entries ?? []).map((entry) => ({ ...entry })),
    recurrences: (backup.recurrences ?? []).map((recurrence) => ({
      ...recurrence,
      skippedMonths: [...(recurrence.skippedMonths ?? [])],
    })),
    incomes: { ...(backup.incomes ?? {}) },
    quickTemplates: (backup.quickTemplates ?? []).map((template) => ({ ...template })),
    settings: {
      theme: backup.settings.theme,
      monthlyGoal: backup.settings.monthlyGoal,
      dueAlertsEnabled: backup.settings.dueAlertsEnabled !== false,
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
