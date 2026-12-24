import test from 'node:test';
import assert from 'node:assert/strict';

import * as M from '../js/model.js';

const DAY = 24 * 60 * 60 * 1000;
const AT = (iso) => Date.parse(iso);

function monthly(overrides = {}) {
  return {
    type: 'mensal',
    amount: 10000,
    category: 'luz',
    payment: 'pix',
    description: '',
    month: '2026-12',
    status: 'pendente',
    ...overrides,
  };
}

function daily(overrides = {}) {
  return {
    type: 'diario',
    amount: 2500,
    category: 'alimentacao',
    payment: 'debito',
    description: '',
    date: '2026-12-23',
    ...overrides,
  };
}

function addAll(entries, drafts, { start = 1000, step = 1000, prefix = 'e' } = {}) {
  let next = entries;
  let index = 0;
  for (const draft of drafts) {
    const now = start + index * step;
    next = M.addEntry(next, draft, { now, id: `${prefix}${index + 1}` }).entries;
    index += 1;
  }
  return next;
}

/* ------------------------------------------------------------------ */
/* Catálogos e utilidades                                              */
/* ------------------------------------------------------------------ */

test('catálogos: categorias, pagamentos, status e temas', () => {
  assert.equal(M.MONTHLY_CATEGORIES.length, 11);
  assert.equal(M.DAILY_CATEGORIES.length, 8);
  assert.equal(M.categoriesFor('mensal'), M.MONTHLY_CATEGORIES);
  assert.equal(M.categoriesFor('diario'), M.DAILY_CATEGORIES);
  assert.deepEqual(M.categoriesFor('outro'), []);

  assert.equal(M.categoryFor('mensal', 'agua').label, 'Água');
  assert.equal(M.categoryFor('diario', 'alimentacao').label, 'Alimentação');
  // Categoria do outro tipo não vale.
  assert.equal(M.categoryFor('mensal', 'alimentacao'), null);
  assert.equal(M.categoryFor('diario', 'luz'), null);
  assert.equal(M.categoryFor('mensal', 'inexistente'), null);

  assert.equal(M.PAYMENT_METHODS.length, 3);
  assert.deepEqual(M.PAYMENT_METHODS.map((payment) => payment.id), ['pix', 'debito', 'credito']);
  assert.equal(M.paymentFor('pix').label, 'Pix');
  assert.equal(M.paymentFor('transferencia'), null);
  assert.equal(M.paymentFor('dinheiro'), null);
  assert.equal(M.paymentFor('boleto'), null);
  assert.equal(M.normalizePaymentId('transferencia'), 'pix');
  assert.equal(M.normalizePaymentId('dinheiro'), 'pix');
  assert.equal(M.normalizePaymentId('boleto'), 'pix');
  assert.equal(M.normalizePaymentId('credito'), 'credito');
  assert.equal(M.normalizePaymentId('cheque'), null);
  assert.equal(M.paymentFor('cheque'), null);
  assert.equal(M.statusFor('pago').label, 'Pago');
  assert.equal(M.statusFor('atrasado'), null);
  assert.equal(M.themeFor('dark').label, 'Escuro');
  assert.equal(M.themeFor('sepia'), null);

  assert.equal(M.normalizeMonthlyFilter('pagas'), 'pagas');
  assert.equal(M.normalizeMonthlyFilter('pendentes'), 'pendentes');
  assert.equal(M.normalizeMonthlyFilter('qualquer'), 'todas');
  assert.equal(M.normalizeMonthlyFilter(null), 'todas');

  assert.equal(M.plural(1, 'conta', 'contas'), '1 conta');
  assert.equal(M.plural(0, 'conta', 'contas'), '0 contas');
  assert.equal(M.plural(2, 'conta paga', 'contas pagas'), '2 contas pagas');
});

test('normalizeDescription limpa espaços e limita a 80 caracteres', () => {
  assert.equal(M.normalizeDescription('  mercado   da\nsemana  '), 'mercado da semana');
  assert.equal(M.normalizeDescription(null), '');
  assert.equal(M.normalizeDescription(undefined), '');
  assert.equal(M.normalizeDescription(123), '123');
  const long = 'a'.repeat(120);
  assert.equal(M.normalizeDescription(long).length, M.MAX_DESCRIPTION_LENGTH);
  assert.equal(M.normalizeDescription(long), 'a'.repeat(80));
});

test('randomId gera ids únicos e não vazios', () => {
  const ids = new Set(Array.from({ length: 200 }, () => M.randomId()));
  assert.equal(ids.size, 200);
  for (const id of ids) {
    assert.equal(typeof id, 'string');
    assert.ok(id.length > 0);
  }
});

/* ------------------------------------------------------------------ */
/* Datas e meses                                                       */
/* ------------------------------------------------------------------ */

test('isValidMonth e parseMonth', () => {
  assert.equal(M.isValidMonth('2026-12'), true);
  assert.equal(M.isValidMonth('2026-01'), true);
  assert.equal(M.isValidMonth('2026-00'), false);
  assert.equal(M.isValidMonth('2026-13'), false);
  assert.equal(M.isValidMonth('2026-1'), false);
  assert.equal(M.isValidMonth('26-12'), false);
  assert.equal(M.isValidMonth('2026-12-01'), false);
  assert.equal(M.isValidMonth(202612), false);
  assert.equal(M.isValidMonth(null), false);

  assert.deepEqual(M.parseMonth('2026-07'), { year: 2026, month: 7 });
  assert.equal(M.parseMonth('2026-13'), null);
});

test('isValidDateISO considera anos bissextos e limites', () => {
  assert.equal(M.isValidDateISO('2026-12-23'), true);
  assert.equal(M.isValidDateISO('2024-02-29'), true);
  assert.equal(M.isValidDateISO('2026-02-29'), false);
  assert.equal(M.isValidDateISO('2026-04-31'), false);
  assert.equal(M.isValidDateISO('2026-13-01'), false);
  assert.equal(M.isValidDateISO('2026-00-10'), false);
  assert.equal(M.isValidDateISO('2026-12-00'), false);
  assert.equal(M.isValidDateISO('23/12/2026'), false);
  assert.equal(M.isValidDateISO('2026-12-23T10:00'), false);
  assert.equal(M.isValidDateISO(20261223), false);
});

test('shiftMonth atravessa anos para frente e para trás', () => {
  assert.equal(M.shiftMonth('2026-12', 1), '2027-01');
  assert.equal(M.shiftMonth('2026-01', -1), '2025-12');
  assert.equal(M.shiftMonth('2026-12', -24), '2024-12');
  assert.equal(M.shiftMonth('2026-06', 0), '2026-06');
  assert.equal(M.shiftMonth('2026-07', 18), '2028-01');
  assert.equal(M.shiftMonth('2026-07', -19), '2024-12');
  assert.equal(M.shiftMonth('inválido', 1), 'inválido');
});

test('getCurrentMonth, getTodayISO, monthOf e rótulos', () => {
  const localNoon = new Date(2026, 11, 23, 12, 0, 0).getTime();
  assert.equal(M.getCurrentMonth(localNoon), '2026-12');
  assert.equal(M.getTodayISO(localNoon), '2026-12-23');
  assert.equal(M.getCurrentMonth(new Date(2026, 0, 1, 0, 5).getTime()), '2026-01');

  assert.equal(M.monthOf({ type: 'mensal', month: '2026-03' }), '2026-03');
  assert.equal(M.monthOf({ type: 'diario', date: '2026-03-18' }), '2026-03');

  assert.equal(M.monthLabel('2026-03'), 'Março de 2026');
  assert.equal(M.monthLabel('2026-03', { includeYear: false }), 'Março');
  assert.equal(M.monthLabel('2026-12'), 'Dezembro de 2026');
  assert.equal(M.monthLabel('ruim'), '');
  assert.equal(M.monthShort('2026-03'), 'Mar');
  assert.equal(M.monthShort('ruim'), '');
  assert.deepEqual(M.monthNamesShort(), ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez']);
});

test('dayLabels usa Hoje, Ontem e datas por extenso', () => {
  assert.deepEqual(M.dayLabels('2026-12-23', '2026-12-23'), {
    title: 'Hoje',
    subtitle: '23 de dezembro · quarta-feira',
  });
  assert.deepEqual(M.dayLabels('2026-12-22', '2026-12-23'), {
    title: 'Ontem',
    subtitle: '22 de dezembro · terça-feira',
  });
  assert.deepEqual(M.dayLabels('2026-12-20', '2026-12-23'), {
    title: '20 de dezembro',
    subtitle: 'Domingo',
  });
  // Virada de ano: o título ganha o ano e o dia 1 de janeiro continua sendo "Ontem".
  assert.deepEqual(M.dayLabels('2025-12-31', '2026-01-01'), {
    title: 'Ontem',
    subtitle: '31 de dezembro de 2025 · quarta-feira',
  });
  assert.deepEqual(M.dayLabels('2025-12-23', '2026-12-23'), {
    title: '23 de dezembro de 2025',
    subtitle: 'Terça-feira',
  });
});

/* ------------------------------------------------------------------ */
/* Formatação                                                          */
/* ------------------------------------------------------------------ */

test('formatBRL e amountParts', () => {
  assert.equal(M.formatBRL(12990), 'R$ 129,90');
  assert.equal(M.formatBRL(0), 'R$ 0,00');
  assert.equal(M.formatBRL(5), 'R$ 0,05');
  assert.equal(M.formatBRL(248000), 'R$ 2.480,00');
  assert.equal(M.formatBRL(M.MAX_AMOUNT_CENTS), 'R$ 999.999.999,99');
  assert.equal(M.formatBRL(Number.NaN), 'R$ 0,00');
  assert.equal(M.formatBRL(undefined), 'R$ 0,00');

  assert.deepEqual(M.amountParts(248000), { symbol: 'R$', integer: '2.480', cents: '00' });
  assert.deepEqual(M.amountParts(5), { symbol: 'R$', integer: '0', cents: '05' });
  assert.deepEqual(M.amountParts(0), { symbol: 'R$', integer: '0', cents: '00' });
  assert.deepEqual(M.amountParts(-100), { symbol: 'R$', integer: '0', cents: '00' });
  assert.deepEqual(M.amountParts(123456789), { symbol: 'R$', integer: '1.234.567', cents: '89' });
});

test('inputToCents e centsToInput (máscara de centavos)', () => {
  assert.equal(M.inputToCents('1'), 1);
  assert.equal(M.inputToCents('12'), 12);
  assert.equal(M.inputToCents('123'), 123);
  assert.equal(M.inputToCents('1.234,56'), 123456);
  assert.equal(M.inputToCents('R$ 12,3'), 123);
  assert.equal(M.inputToCents('0,05'), 5);
  assert.equal(M.inputToCents(''), 0);
  assert.equal(M.inputToCents('abc'), 0);
  assert.equal(M.inputToCents(null), 0);
  // Máximo de 11 dígitos: R$ 999.999.999,99.
  assert.equal(M.inputToCents('99999999999'), M.MAX_AMOUNT_CENTS);
  assert.equal(M.inputToCents('999999999999'), M.MAX_AMOUNT_CENTS);

  assert.equal(M.centsToInput(12990), '129,90');
  assert.equal(M.centsToInput(5), '0,05');
  assert.equal(M.centsToInput(123456), '1.234,56');
  assert.equal(M.centsToInput(0), '');
  assert.equal(M.centsToInput(-10), '');
  assert.equal(M.centsToInput(Number.NaN), '');
});

test('datas por extenso e daysSince', () => {
  const localNoon = new Date(2026, 11, 23, 12, 0, 0).getTime();
  assert.equal(M.formatDateLong(localNoon), '23 de dezembro de 2026');
  assert.equal(M.formatDateShort(localNoon), '23 de dez. de 2026');
  assert.equal(M.daysSince(localNoon, localNoon + 5 * DAY + 5000), 5);
  assert.equal(M.daysSince(localNoon + DAY, localNoon), 0);
});

/* ------------------------------------------------------------------ */
/* Validação do rascunho                                               */
/* ------------------------------------------------------------------ */

test('validateEntryDraft aceita rascunhos válidos', () => {
  assert.deepEqual(M.validateEntryDraft(monthly()), { ok: true, errors: {} });
  assert.deepEqual(M.validateEntryDraft(daily()), { ok: true, errors: {} });
  assert.deepEqual(M.validateEntryDraft(monthly({ status: 'pago', description: 'a'.repeat(80) })), { ok: true, errors: {} });
  assert.deepEqual(M.validateEntryDraft(daily({ amount: 1, date: '2024-02-29' })), { ok: true, errors: {} });
});

test('validateEntryDraft aponta cada campo inválido', () => {
  const empty = M.validateEntryDraft({ type: 'diario', amount: 0, category: null, payment: null, description: '', date: '' });
  assert.equal(empty.ok, false);
  assert.equal(empty.errors.amount, 'Informe um valor maior que zero.');
  assert.equal(empty.errors.category, 'Escolha uma categoria.');
  assert.equal(empty.errors.payment, 'Escolha a forma de pagamento.');
  assert.equal(empty.errors.date, 'Informe uma data válida.');
  assert.equal(empty.errors.month, undefined);
  assert.equal(empty.errors.status, undefined);

  const noType = M.validateEntryDraft({ ...monthly(), type: 'anual' });
  assert.equal(noType.ok, false);
  assert.deepEqual(noType.errors, {
    type: 'Escolha o tipo de lançamento.',
    category: 'Escolha uma categoria.',
  });

  assert.equal(M.validateEntryDraft(monthly({ amount: -1 })).errors.amount, 'Informe um valor maior que zero.');
  assert.equal(M.validateEntryDraft(monthly({ amount: 12.5 })).errors.amount, 'Informe um valor maior que zero.');
  assert.equal(M.validateEntryDraft(monthly({ amount: M.MAX_AMOUNT_CENTS + 1 })).errors.amount, 'Esse valor passa do limite permitido.');
  assert.equal(M.validateEntryDraft(monthly({ amount: M.MAX_AMOUNT_CENTS })).ok, true);

  assert.equal(M.validateEntryDraft(monthly({ category: 'alimentacao' })).errors.category, 'Escolha uma categoria.');
  assert.equal(M.validateEntryDraft(daily({ payment: 'cheque' })).errors.payment, 'Escolha a forma de pagamento.');
  assert.equal(M.validateEntryDraft(monthly({ month: '2026-13' })).errors.date, 'Informe um mês válido.');
  assert.equal(M.validateEntryDraft(monthly({ status: 'cancelado' })).errors.status, 'Escolha o status.');
  assert.equal(M.validateEntryDraft(daily({ date: '2026-02-30' })).errors.date, 'Informe uma data válida.');
  assert.equal(M.validateEntryDraft(monthly({ description: 'a'.repeat(81) })).errors.description, 'Use até 80 caracteres.');
  // O status só é exigido de mensais.
  assert.equal(M.validateEntryDraft(daily({ status: null })).ok, true);
});

/* ------------------------------------------------------------------ */
/* CRUD de lançamentos                                                 */
/* ------------------------------------------------------------------ */

test('addEntry cria mensal e diário sem alterar a lista original', () => {
  const original = [];
  const addedMonthly = M.addEntry(original, monthly({ description: '  conta   de luz ', amount: 14990 }), { now: 5000, id: 'm1' });
  assert.equal(original.length, 0);
  assert.equal(addedMonthly.entries.length, 1);
  assert.deepEqual(addedMonthly.entry, {
    id: 'm1',
    type: 'mensal',
    amount: 14990,
    category: 'luz',
    description: 'conta de luz',
    payment: 'pix',
    month: '2026-12',
    status: 'pendente',
    dueDay: null,
    alertLead: 1,
    createdAt: 5000,
    updatedAt: 5000,
  });

  const addedDaily = M.addEntry(addedMonthly.entries, daily({ description: '  café  ' }), { now: 6000, id: 'd1' });
  assert.deepEqual(addedDaily.entry, {
    id: 'd1',
    type: 'diario',
    amount: 2500,
    category: 'alimentacao',
    description: 'café',
    payment: 'debito',
    date: '2026-12-23',
    createdAt: 6000,
    updatedAt: 6000,
  });
  assert.equal('status' in addedDaily.entry, false);
  assert.equal('month' in addedDaily.entry, false);
  assert.equal(addedDaily.entries.length, 2);
  assert.equal(addedMonthly.entries.length, 1);

  // Sem id informado, gera um.
  const auto = M.addEntry([], daily(), { now: 7000 });
  assert.equal(typeof auto.entry.id, 'string');
  assert.ok(auto.entry.id.length > 0);
});

test('editEntry preserva id e createdAt e troca de tipo sem sobras', () => {
  const entries = addAll([], [monthly({ status: 'pago', amount: 14990 }), daily()]);

  const edited = M.editEntry(entries, 'e1', monthly({ amount: 19990, status: 'pendente', description: 'reajuste' }), { now: 9000 });
  assert.equal(edited.entry.id, 'e1');
  assert.equal(edited.entry.createdAt, 1000);
  assert.equal(edited.entry.updatedAt, 9000);
  assert.equal(edited.entry.amount, 19990);
  assert.equal(edited.entry.status, 'pendente');
  assert.equal(edited.entry.description, 'reajuste');
  // Lista original intacta.
  assert.equal(entries[0].amount, 14990);
  assert.equal(entries[0].updatedAt, 1000);

  // Mensal -> diário: perde month/status, ganha date.
  const toDaily = M.editEntry(entries, 'e1', daily({ date: '2026-12-01', amount: 3000 }), { now: 9500 });
  assert.equal(toDaily.entry.type, 'diario');
  assert.equal(toDaily.entry.date, '2026-12-01');
  assert.equal('month' in toDaily.entry, false);
  assert.equal('status' in toDaily.entry, false);
  assert.equal(toDaily.entry.createdAt, 1000);
  assert.equal(toDaily.entry.updatedAt, 9500);

  // Diário -> mensal: perde date, ganha month/status.
  const toMonthly = M.editEntry(entries, 'e2', monthly({ month: '2027-01', status: 'pago' }), { now: 9600 });
  assert.equal(toMonthly.entry.type, 'mensal');
  assert.equal(toMonthly.entry.month, '2027-01');
  assert.equal(toMonthly.entry.status, 'pago');
  assert.equal('date' in toMonthly.entry, false);
  assert.equal(toMonthly.entry.createdAt, 2000);

  const missing = M.editEntry(entries, 'nao-existe', monthly(), { now: 9000 });
  assert.equal(missing.entry, null);
  assert.equal(missing.entries, entries);
});

test('deleteEntry e setEntryStatus', () => {
  const entries = addAll([], [monthly(), monthly({ category: 'agua' }), daily()]);
  assert.deepEqual(M.deleteEntry(entries, 'e2').map((entry) => entry.id), ['e1', 'e3']);
  const unchanged = M.deleteEntry(entries, 'nao-existe');
  assert.deepEqual(unchanged, entries);
  assert.equal(unchanged === entries, false);
  const deleted = M.deleteEntry(entries, 'e2');
  assert.equal(deleted === entries, false);
  assert.equal(entries.length, 3);

  const paid = M.setEntryStatus(entries, 'e1', 'pago', 5000);
  assert.equal(paid[0].status, 'pago');
  assert.equal(paid[0].updatedAt, 5000);
  assert.equal(paid[0].createdAt, 1000);
  assert.equal(entries[0].status, 'pendente');
  assert.equal(paid[1].status, 'pendente');

  // Sem mudança real, devolve a mesma referência.
  assert.equal(M.setEntryStatus(entries, 'e1', 'pendente'), entries);
  assert.equal(M.setEntryStatus(entries, 'e1', 'cancelado'), entries);
  // Diários não têm status.
  assert.equal(M.setEntryStatus(entries, 'e3', 'pago'), entries);
  assert.equal(M.setEntryStatus(entries, 'nao-existe', 'pago'), entries);
  const back = M.setEntryStatus(paid, 'e1', 'pendente', 6000);
  assert.equal(back[0].status, 'pendente');
  assert.equal(back[0].updatedAt, 6000);
});

/* ------------------------------------------------------------------ */
/* Totais e listas                                                     */
/* ------------------------------------------------------------------ */

test('monthTotals soma mensais (pagas e pendentes) e diários do mês', () => {
  // Abril/2027
  const fx = AT('2027-04-10T12:00:00');
  let entries = [];
  entries = M.addEntry(entries, monthly({ month: '2027-04', amount: 120000, status: 'pago', category: 'aluguel' }), { now: fx, id: 'm1' }).entries;
  entries = M.addEntry(entries, monthly({ month: '2027-04', amount: 25000, status: 'pendente', category: 'luz' }), { now: fx + 1, id: 'm2' }).entries;
  entries = M.addEntry(entries, monthly({ month: '2027-04', amount: 8000, status: 'pendente', category: 'agua' }), { now: fx + 2, id: 'm3' }).entries;
  entries = M.addEntry(entries, daily({ date: '2027-04-03', amount: 1500 }), { now: fx + 3, id: 'd1' }).entries;
  entries = M.addEntry(entries, daily({ date: '2027-04-28', amount: 500 }), { now: fx + 4, id: 'd2' }).entries;
  // Outros meses ficam de fora.
  entries = M.addEntry(entries, monthly({ month: '2027-05', amount: 9000, status: 'pago' }), { now: fx + 5, id: 'm4' }).entries;
  entries = M.addEntry(entries, daily({ date: '2027-05-01', amount: 9000 }), { now: fx + 6, id: 'd3' }).entries;
  entries = M.addEntry(entries, daily({ date: '2027-03-31', amount: 9000 }), { now: fx + 7, id: 'd4' }).entries;

  assert.deepEqual(M.monthTotals(entries, '2027-04'), {
    total: 155000,
    monthly: 153000,
    daily: 2000,
    pending: 33000,
    pendingCount: 2,
    paidMonthly: 120000,
    paidCount: 1,
    monthlyCount: 3,
    dailyCount: 2,
    totalCount: 5,
  });

  // Mês vazio.
  assert.deepEqual(M.monthTotals(entries, '2027-06'), {
    total: 0, monthly: 0, daily: 0, pending: 0, pendingCount: 0,
    paidMonthly: 0, paidCount: 0, monthlyCount: 0, dailyCount: 0, totalCount: 0,
  });
  assert.equal(M.monthTotals([], '2027-04').totalCount, 0);
});

test('monthlyList filtra por status, ordena e calcula totais', () => {
  const entries = addAll([], [
    monthly({ amount: 1000, status: 'pago', category: 'luz' }),       // e1, mais antigo
    monthly({ amount: 2000, status: 'pendente', category: 'agua' }),   // e2
    monthly({ amount: 4000, status: 'pago', category: 'internet' }),   // e3, mais recente
    monthly({ amount: 8000, status: 'pendente', month: '2027-01' }),   // outro mês
    daily({ amount: 500 }),                                            // diário não entra
  ]);

  const all = M.monthlyList(entries, '2026-12', 'todas');
  assert.deepEqual(all.entries.map((entry) => entry.id), ['e3', 'e2', 'e1']);
  assert.equal(all.total, 7000);
  assert.equal(all.allTotal, 7000);
  assert.equal(all.filter, 'todas');
  assert.deepEqual(all.counts, { todas: 3, pagas: 2, pendentes: 1 });

  const paid = M.monthlyList(entries, '2026-12', 'pagas');
  assert.deepEqual(paid.entries.map((entry) => entry.id), ['e3', 'e1']);
  assert.equal(paid.total, 5000);
  assert.equal(paid.allTotal, 7000);
  assert.equal(paid.filter, 'pagas');

  const pending = M.monthlyList(entries, '2026-12', 'pendentes');
  assert.deepEqual(pending.entries.map((entry) => entry.id), ['e2']);
  assert.equal(pending.total, 2000);
  assert.equal(pending.allTotal, 7000);

  // Filtro desconhecido cai em "todas".
  const fallback = M.monthlyList(entries, '2026-12', 'invalido');
  assert.equal(fallback.filter, 'todas');
  assert.equal(fallback.entries.length, 3);

  const empty = M.monthlyList(entries, '2026-11');
  assert.deepEqual(empty.entries, []);
  assert.equal(empty.total, 0);
  assert.equal(empty.allTotal, 0);
  assert.deepEqual(empty.counts, { todas: 0, pagas: 0, pendentes: 0 });

  const other = M.monthlyList(entries, '2027-01');
  assert.deepEqual(other.entries.map((entry) => entry.id), ['e4']);
  assert.equal(other.total, 8000);
});

test('monthlyList mantém ordem estável quando createdAt empata', () => {
  let entries = [];
  entries = M.addEntry(entries, monthly({ category: 'luz' }), { now: 5000, id: 'a' }).entries;
  entries = M.addEntry(entries, monthly({ category: 'agua' }), { now: 5000, id: 'b' }).entries;
  entries = M.addEntry(entries, monthly({ category: 'internet' }), { now: 5000, id: 'c' }).entries;
  assert.deepEqual(M.monthlyList(entries, '2026-12').entries.map((entry) => entry.id), ['c', 'b', 'a']);
});

test('dailyList agrupa por dia em ordem decrescente', () => {
  const entries = addAll([], [
    daily({ date: '2026-12-23', amount: 1000, description: 'café' }),   // e1
    daily({ date: '2026-12-20', amount: 2000, description: 'mercado' }),// e2
    daily({ date: '2026-12-23', amount: 3000, description: 'jantar' }), // e3
    daily({ date: '2026-12-23', amount: 4000, description: 'ônibus' }), // e4
    monthly({ month: '2026-12', amount: 9999 }),                        // mensal não entra
    daily({ date: '2027-01-01', amount: 7777 }),                        // outro mês
  ]);

  const list = M.dailyList(entries, '2026-12');
  assert.equal(list.count, 4);
  assert.equal(list.total, 10000);
  assert.deepEqual(list.groups.map((group) => group.date), ['2026-12-23', '2026-12-20']);
  assert.equal(list.groups[0].count, 3);
  assert.equal(list.groups[0].total, 8000);
  assert.deepEqual(list.groups[0].entries.map((entry) => entry.id), ['e4', 'e3', 'e1']);
  assert.equal(list.groups[1].count, 1);
  assert.equal(list.groups[1].total, 2000);
  assert.deepEqual(list.groups[1].entries.map((entry) => entry.id), ['e2']);

  const empty = M.dailyList(entries, '2026-11');
  assert.deepEqual(empty, { groups: [], count: 0, total: 0 });
});

test('recentEntries mistura tipos do mês e respeita o limite', () => {
  // 10/04/2027
  const base = AT('2027-04-10T12:00:00');
  let entries = [];
  entries = M.addEntry(entries, monthly({ month: '2027-04', category: 'luz' }), { now: base + 100, id: 'm1' }).entries;
  entries = M.addEntry(entries, daily({ date: '2027-04-10', category: 'lazer' }), { now: base + 200, id: 'd1' }).entries;
  entries = M.addEntry(entries, daily({ date: '2027-04-02', category: 'compras' }), { now: base + 300, id: 'd2' }).entries;
  entries = M.addEntry(entries, monthly({ month: '2027-04', category: 'agua' }), { now: base + 400, id: 'm2' }).entries;
  entries = M.addEntry(entries, daily({ date: '2027-04-09', category: 'saude' }), { now: base + 500, id: 'd3' }).entries;
  entries = M.addEntry(entries, daily({ date: '2027-03-31', category: 'lazer' }), { now: base + 900, id: 'fora' }).entries;
  entries = M.addEntry(entries, monthly({ month: '2027-05', category: 'luz' }), { now: base + 999, id: 'fora2' }).entries;

  assert.deepEqual(M.recentEntries(entries, '2027-04', 4).map((entry) => entry.id), ['d3', 'm2', 'd2', 'd1']);
  assert.deepEqual(M.recentEntries(entries, '2027-04', 2).map((entry) => entry.id), ['d3', 'm2']);
  assert.equal(M.recentEntries(entries, '2027-04').length, 4);
  assert.deepEqual(M.recentEntries(entries, '2027-04', 10).map((entry) => entry.id), ['d3', 'm2', 'd2', 'd1', 'm1']);
  assert.deepEqual(M.recentEntries(entries, '2027-04', 0), []);
  assert.deepEqual(M.recentEntries(entries, '2027-06'), []);
});

test('monthEntryCounts conta mensais e diários por mês', () => {
  const entries = addAll([], [
    monthly({ month: '2026-12' }),
    monthly({ month: '2026-12' }),
    daily({ date: '2026-12-23' }),
    daily({ date: '2027-01-05' }),
    monthly({ month: '2027-03' }),
  ]);
  const counts = M.monthEntryCounts(entries);
  assert.equal(counts.get('2026-12'), 3);
  assert.equal(counts.get('2027-01'), 1);
  assert.equal(counts.get('2027-03'), 1);
  assert.equal(counts.get('2027-02'), undefined);
  assert.equal(M.monthEntryCounts([]).size, 0);
});

/* ------------------------------------------------------------------ */
/* Meta mensal                                                         */
/* ------------------------------------------------------------------ */

test('goalProgress cobre abaixo, exato, acima e meta inválida', () => {
  assert.equal(M.goalProgress(100000, null), null);
  assert.equal(M.goalProgress(100000, 0), null);
  assert.equal(M.goalProgress(100000, -500), null);
  assert.equal(M.goalProgress(100000, 1000.5), null);
  assert.equal(M.goalProgress(100000, Number.NaN), null);

  const zero = M.goalProgress(0, 100000);
  assert.deepEqual(zero, { percent: 0, clampedPercent: 0, remaining: 100000, exceeded: false, met: false });

  const half = M.goalProgress(50000, 100000);
  assert.deepEqual(half, { percent: 50, clampedPercent: 50, remaining: 50000, exceeded: false, met: false });

  const twoThirds = M.goalProgress(66666, 100000);
  assert.equal(twoThirds.percent, 67);
  assert.equal(twoThirds.remaining, 33334);
  assert.equal(twoThirds.met, false);

  const exact = M.goalProgress(100000, 100000);
  assert.deepEqual(exact, { percent: 100, clampedPercent: 100, remaining: 0, exceeded: false, met: true });

  const over = M.goalProgress(120000, 100000);
  assert.deepEqual(over, { percent: 120, clampedPercent: 100, remaining: -20000, exceeded: true, met: true });

  const huge = M.goalProgress(500000, 100000);
  assert.equal(huge.percent, 500);
  assert.equal(huge.clampedPercent, 100);
  assert.equal(huge.exceeded, true);
});

/* ------------------------------------------------------------------ */
/* Duplicar contas fixas                                               */
/* ------------------------------------------------------------------ */

test('planDuplicate ignora contas idênticas já existentes no destino', () => {
  let entries = addAll([], [
    // Origem: dezembro
    monthly({ month: '2026-12', category: 'luz', amount: 15000, payment: 'pix', description: 'Conta de Luz', status: 'pago' }),
    monthly({ month: '2026-12', category: 'agua', amount: 8000, payment: 'boleto', description: '  ', status: 'pendente' }),
    monthly({ month: '2026-12', category: 'internet', amount: 9990, payment: 'credito', description: 'Fibra 300', status: 'pago' }),
    // Destino: janeiro, com duas já existentes (comparação ignora caixa/espaços e status)
    monthly({ month: '2027-01', category: 'luz', amount: 15000, payment: 'pix', description: 'conta de  luz', status: 'pendente' }),
    monthly({ month: '2027-01', category: 'agua', amount: 8000, payment: 'boleto', description: '', status: 'pago' }),
    // Diário na origem não conta
    daily({ date: '2026-12-10' }),
  ]);

  const plan = M.planDuplicate(entries, '2026-12', '2027-01');
  assert.equal(plan.sourceCount, 3);
  assert.equal(plan.createdCount, 1);
  assert.equal(plan.skippedCount, 2);
  assert.deepEqual(plan.toCreate.map((entry) => entry.category), ['internet']);

  // Diferença em qualquer campo-chave (valor, pagamento, descrição) não é duplicata.
  entries = M.addEntry(entries, monthly({ month: '2027-01', category: 'luz', amount: 15001, payment: 'pix', description: 'Conta de Luz' }), { now: 99999, id: 'x1' }).entries;
  entries = M.addEntry(entries, monthly({ month: '2027-01', category: 'agua', amount: 8000, payment: 'pix', description: '' }), { now: 99999, id: 'x2' }).entries;
  const plan2 = M.planDuplicate(entries, '2026-12', '2027-01');
  assert.equal(plan2.createdCount, 1); // internet continua sendo a única não existente
  assert.equal(plan2.skippedCount, 2);
});

test('planDuplicate para o mesmo mês não cria nada', () => {
  const entries = addAll([], [monthly(), monthly({ category: 'agua' })]);
  const plan = M.planDuplicate(entries, '2026-12', '2026-12');
  assert.equal(plan.sourceCount, 2);
  assert.equal(plan.createdCount, 0);
  assert.equal(plan.skippedCount, 2);
  assert.deepEqual(plan.toCreate, []);
});

test('planDuplicate deduplica contas repetidas dentro da própria origem', () => {
  const entries = addAll([], [
    monthly({ category: 'luz', amount: 15000, description: 'Luz' }),
    monthly({ category: 'luz', amount: 15000, description: 'luz' }),
    monthly({ category: 'luz', amount: 15000, description: 'Luz', payment: 'boleto' }),
  ]);
  const plan = M.planDuplicate(entries, '2026-12', '2027-01');
  assert.equal(plan.sourceCount, 3);
  assert.equal(plan.createdCount, 1); // boleto agora também é Pix
  assert.equal(plan.skippedCount, 2);
});

test('duplicateMonth copia como Pendente e é idempotente', () => {
  const now = 1_800_000_000_000;
  let entries = addAll([], [
    monthly({ month: '2026-12', category: 'luz', amount: 15000, payment: 'pix', description: 'Luz', status: 'pago' }),
    monthly({ month: '2026-12', category: 'agua', amount: 8000, payment: 'boleto', description: '', status: 'pago' }),
    daily({ date: '2026-12-05', amount: 2000 }),
  ]);
  let seq = 0;
  const makeId = () => `copia-${++seq}`;

  const first = M.duplicateMonth(entries, '2026-12', '2027-01', { now, makeId });
  assert.equal(first.created, 2);
  assert.equal(first.skipped, 0);
  assert.equal(first.sourceCount, 2);
  assert.equal(first.entries.length, 5);
  assert.deepEqual(first.entries.slice(3), [
    {
      id: 'copia-1', type: 'mensal', amount: 15000, category: 'luz', description: 'Luz',
      payment: 'pix', month: '2027-01', status: 'pendente', dueDay: null, alertLead: 1,
      createdAt: now, updatedAt: now,
    },
    {
      id: 'copia-2', type: 'mensal', amount: 8000, category: 'agua', description: '',
      payment: 'pix', month: '2027-01', status: 'pendente', dueDay: null, alertLead: 1,
      createdAt: now, updatedAt: now,
    },
  ]);
  // Origem intacta (inclusive o status pago).
  assert.equal(first.entries[0].status, 'pago');
  assert.equal(first.entries[0].month, '2026-12');
  assert.equal(entries.length, 3);

  // Rodar de novo não duplica nada.
  const second = M.duplicateMonth(first.entries, '2026-12', '2027-01', { now: now + 1, makeId });
  assert.equal(second.created, 0);
  assert.equal(second.skipped, 2);
  assert.equal(second.entries, first.entries);
  assert.equal(second.entries.length, 5);

  // Origem vazia ou igual ao destino.
  const empty = M.duplicateMonth(first.entries, '2027-05', '2027-06', { now, makeId });
  assert.equal(empty.created, 0);
  assert.equal(empty.skipped, 0);
  assert.equal(empty.sourceCount, 0);
  assert.equal(empty.entries, first.entries);

  const same = M.duplicateMonth(first.entries, '2026-12', '2026-12', { now, makeId });
  assert.equal(same.created, 0);
  assert.equal(same.skipped, 2);
  assert.equal(same.entries, first.entries);

  // Origem só com diários.
  const dailyOnly = first.entries.filter((entry) => entry.type === 'diario');
  const noMonthly = M.duplicateMonth(dailyOnly, '2026-12', '2027-02', { now, makeId });
  assert.equal(noMonthly.created, 0);
  assert.equal(noMonthly.sourceCount, 0);
});
