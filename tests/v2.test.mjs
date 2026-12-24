import test from 'node:test';
import assert from 'node:assert/strict';

import * as M from '../js/model.js';

const DAY = 24 * 60 * 60 * 1000;

function monthly(overrides = {}) {
  return {
    type: 'mensal',
    amount: 10000,
    category: 'luz',
    payment: 'pix',
    description: '',
    month: '2026-12',
    status: 'pendente',
    dueDay: null,
    alertLead: 1,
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

function add(entries, draft, now, id, options = {}) {
  return M.addEntry(entries, draft, { now, id, ...options }).entries;
}

/* ------------------------------------------------------------------ */
/* Vencimentos e tipo de aviso (alertLead)                             */
/* ------------------------------------------------------------------ */

test('normalizeDueDay, normalizeAlertLead e dueDateForMonth', () => {
  assert.equal(M.normalizeDueDay(1), 1);
  assert.equal(M.normalizeDueDay(31), 31);
  assert.equal(M.normalizeDueDay('10'), 10);
  assert.equal(M.normalizeDueDay(''), null);
  assert.equal(M.normalizeDueDay(null), null);
  assert.equal(M.normalizeDueDay(0), null);
  assert.equal(M.normalizeDueDay(32), null);
  assert.equal(M.normalizeDueDay(10.5), null);
  assert.equal(M.normalizeDueDay('abc'), null);

  assert.equal(M.normalizeAlertLead(undefined), 1);
  assert.equal(M.normalizeAlertLead(3), 3);
  assert.equal(M.normalizeAlertLead(0), 0);
  assert.equal(M.normalizeAlertLead(2), 1);
  assert.equal(M.normalizeAlertLead('3'), 3);
  assert.deepEqual(M.DUE_ALERT_OPTIONS.map((option) => option.id), [1, 3, 0]);

  // Clamp no último dia do mês.
  assert.equal(M.dueDateForMonth('2026-04', 31), '2026-04-30');
  assert.equal(M.dueDateForMonth('2026-02', 31), '2026-02-28');
  assert.equal(M.dueDateForMonth('2024-02', 31), '2024-02-29');
  assert.equal(M.dueDateForMonth('2026-02', 29), '2026-02-28');
  assert.equal(M.dueDateForMonth('2026-12', 5), '2026-12-05');
  assert.equal(M.dueDateForMonth('2026-12', 32), null);
  assert.equal(M.dueDateForMonth('2026-13', 5), null);

  assert.equal(M.calendarDayDiff('2026-12-23', '2026-12-24'), 1);
  assert.equal(M.calendarDayDiff('2026-12-23', '2026-12-22'), -1);
  assert.equal(M.calendarDayDiff('2026-02-28', '2026-03-01'), 1);
  assert.equal(M.calendarDayDiff('data', '2026-12-24'), null);
});

test('dueInfo: 1 dia antes, 3 dias antes e só no dia mudam o destaque', () => {
  const today = '2026-12-23';
  const entry = (dueDay, alertLead = 1, extra = {}) => monthly({ dueDay, alertLead, ...extra });

  const tomorrowLead1 = M.dueInfo(entry(24, 1), today);
  assert.equal(tomorrowLead1.label, 'Vence amanhã');
  assert.equal(tomorrowLead1.tone, 'warm');
  assert.equal(tomorrowLead1.alert, true);
  assert.equal(tomorrowLead1.daysUntil, 1);
  assert.equal(tomorrowLead1.dueDate, '2026-12-24');

  const tomorrowLead0 = M.dueInfo(entry(24, 0), today);
  assert.equal(tomorrowLead0.label, 'Vence amanhã');
  assert.equal(tomorrowLead0.tone, 'neutral');
  assert.equal(tomorrowLead0.alert, false);

  const tomorrowLead3 = M.dueInfo(entry(24, 3), today);
  assert.equal(tomorrowLead3.alert, true);
  assert.equal(tomorrowLead3.tone, 'warm');

  const today3 = M.dueInfo(entry(23, 3), today);
  assert.equal(today3.label, 'Vence hoje');
  assert.equal(today3.alert, true);
  assert.equal(today3.isToday, true);

  const late = M.dueInfo(entry(21, 0), today);
  assert.equal(late.label, 'Atrasada há 2 dias');
  assert.equal(late.alert, true);
  assert.equal(late.tone, 'warm');
  assert.equal(late.isOverdue, true);

  const threeDays = M.dueInfo(entry(26, 3), today);
  assert.equal(threeDays.label, 'Vence em 3 dias');
  assert.equal(threeDays.alert, true);
  assert.equal(threeDays.tone, 'warm');

  const threeDaysLead1 = M.dueInfo(entry(26, 1), today);
  assert.equal(threeDaysLead1.label, 'Dia 26');
  assert.equal(threeDaysLead1.alert, false);
  assert.equal(threeDaysLead1.tone, 'neutral');

  const fourDaysLead3 = M.dueInfo(entry(27, 3), today);
  assert.equal(fourDaysLead3.label, 'Dia 27');
  assert.equal(fourDaysLead3.alert, false);

  const twoDaysLead3 = M.dueInfo(entry(25, 3), today);
  assert.equal(twoDaysLead3.label, 'Vence em 2 dias');
  assert.equal(twoDaysLead3.alert, true);

  const noDay = M.dueInfo(entry(null), today);
  assert.equal(noDay.label, 'Sem dia');
  assert.equal(noDay.hasDue, false);
  assert.equal(noDay.alert, false);
  assert.equal(noDay.daysUntil, null);

  // Dia 31 em fevereiro cai dia 28 e é comparado pelo dia real.
  assert.equal(M.dueInfo(monthly({ month: '2026-02', dueDay: 31, alertLead: 1 }), '2026-02-27').label, 'Vence amanhã');
  assert.equal(M.dueInfo(monthly({ month: '2026-02', dueDay: 31, alertLead: 1 }), '2026-02-28').label, 'Vence hoje');
  // Mês anterior: atrasada em relação a hoje.
  assert.equal(M.dueInfo(monthly({ month: '2026-11', dueDay: 10 }), today).label, 'Atrasada há 43 dias');

  // Sem dueInfo para pago, diário ou entrada inválida.
  assert.equal(M.dueInfo(monthly({ dueDay: 10, status: 'pago' }), today), null);
  assert.equal(M.dueInfo(daily({ dueDay: 10, alertLead: 1 }), today), null);
  assert.equal(M.dueInfo(null, today), null);

  assert.equal(M.isDueAlertActive(tomorrowLead1, true), true);
  assert.equal(M.isDueAlertActive(tomorrowLead1, false), false);
  assert.equal(M.isDueAlertActive(tomorrowLead0, true), false);
  assert.equal(M.isDueAlertActive(null, true), false);
});

test('pendingToPay: ordena atrasadas, vencendo hoje/amanhã, demais e sem dia', () => {
  const today = '2026-12-23';
  let entries = [];
  let now = 1000;
  const push = (draft) => {
    now += 1000;
    entries = add(entries, monthly(draft), now, `e-${draft.category}-${draft.month}-${draft.dueDay ?? 'x'}`);
  };
  push({ month: '2026-12', category: 'agua', dueDay: 25, amount: 3000 });
  push({ month: '2026-12', category: 'internet', dueDay: null, amount: 9990 });
  push({ month: '2026-12', category: 'luz', dueDay: 24, amount: 15000 });
  push({ month: '2026-11', category: 'aluguel', dueDay: 10, amount: 120000 });
  push({ month: '2026-12', category: 'telefone', dueDay: 23, amount: 5000 });
  push({ month: '2026-12', category: 'seguro', dueDay: 30, amount: 7000, status: 'pago' });
  push({ month: '2026-12', category: 'streaming', dueDay: 26, amount: 4000, alertLead: 3 });
  push({ month: '2027-01', category: 'condominio', dueDay: 5, amount: 50000 });
  push({ month: '2026-10', category: 'outros', dueDay: null, amount: 1500 });
  entries = add(entries, daily({ date: '2026-12-23', amount: 2000 }), now + 1000, 'diario');

  const result = M.pendingToPay(entries, '2026-12', today);
  // Ordem: atrasada → hoje → amanhã → demais com dia (25, 26) → sem dia (mês atual antes do anterior).
  assert.deepEqual(result.entries.map((entry) => entry.category), [
    'aluguel', 'telefone', 'luz', 'agua', 'streaming', 'internet', 'outros',
  ]);
  assert.equal(result.count, 7);
  assert.equal(result.total, 120000 + 5000 + 15000 + 3000 + 4000 + 1500 + 9990);
  assert.equal(result.overdueCount, 1);
  assert.equal(result.alertCount, 4); // atrasada + hoje + amanhã + streaming (3 dias)
  assert.equal(result.entries.some((entry) => entry.category === 'seguro'), false);
  assert.equal(result.entries.some((entry) => entry.category === 'condominio'), false);

  // Mês anterior (novembro) só considera pendências até novembro.
  const nov = M.pendingToPay(entries, '2026-11', today);
  assert.deepEqual(nov.entries.map((entry) => entry.category), ['aluguel', 'outros']);
  assert.equal(nov.count, 2);

  // Mês futuro (janeiro) inclui as pendências anteriores.
  const jan = M.pendingToPay(entries, '2027-01', '2027-01-03');
  assert.equal(jan.entries.some((entry) => entry.category === 'condominio'), true);
  assert.equal(jan.entries.some((entry) => entry.category === 'aluguel'), true);

  const empty = M.pendingToPay([], '2026-12', today);
  assert.deepEqual(empty, { items: [], entries: [], count: 0, total: 0, alertCount: 0, overdueCount: 0 });
});

/* ------------------------------------------------------------------ */
/* Validação e gravação de vencimento/aviso                            */
/* ------------------------------------------------------------------ */

test('validateEntryDraft valida dueDay e alertLead apenas em mensais', () => {
  assert.equal(M.validateEntryDraft(monthly({ dueDay: '10', alertLead: 3 })).ok, true);
  assert.equal(M.validateEntryDraft(monthly({ dueDay: 31, alertLead: 0 })).ok, true);
  assert.equal(M.validateEntryDraft(monthly({ dueDay: '', alertLead: undefined })).ok, true);
  assert.equal(M.validateEntryDraft(daily({ dueDay: 'abc', alertLead: 99 })).ok, true);

  for (const bad of [0, 32, -1, 'abc', '1.5', 10.5, '010']) {
    const result = M.validateEntryDraft(monthly({ dueDay: bad }));
    assert.equal(result.ok, false, `dueDay inválido aceito: ${String(bad)}`);
    assert.equal(result.errors.dueDay, 'Informe um dia entre 1 e 31.');
  }
  for (const bad of [2, 5, 'abc', '']) {
    if (bad === '') continue;
    const result = M.validateEntryDraft(monthly({ alertLead: bad }));
    assert.equal(result.ok, false, `alertLead inválido aceito: ${String(bad)}`);
    assert.equal(result.errors.alertLead, 'Escolha o tipo de aviso.');
  }

  // Pagamento antigo é aceito e normalizado para Pix.
  assert.equal(M.validateEntryDraft(daily({ payment: 'dinheiro' })).ok, true);
  assert.equal(M.validateEntryDraft(daily({ payment: 'boleto' })).ok, true);
});

test('addEntry grava dueDay, alertLead, normaliza legado e aceita recurrenceId', () => {
  const added = M.addEntry([], monthly({
    dueDay: '31', alertLead: 3, payment: 'boleto', recurrenceId: 'ignorado',
  }), { now: 5000, id: 'm1', recurrenceId: 'rec-1' });
  assert.deepEqual(added.entry, {
    id: 'm1',
    type: 'mensal',
    amount: 10000,
    category: 'luz',
    description: '',
    payment: 'pix',
    month: '2026-12',
    status: 'pendente',
    dueDay: 31,
    alertLead: 3,
    recurrenceId: 'rec-1',
    createdAt: 5000,
    updatedAt: 5000,
  });

  const legacyDaily = M.addEntry([], daily({ payment: 'transferencia', amount: 1000 }), { now: 6000, id: 'd1' });
  assert.equal(legacyDaily.entry.payment, 'pix');
  assert.equal('dueDay' in legacyDaily.entry, false);
  assert.equal('alertLead' in legacyDaily.entry, false);

  const legacyMonthly = M.addEntry([], {
    type: 'mensal', amount: 1000, category: 'luz', payment: 'dinheiro',
    description: '', month: '2026-12', status: 'pago',
  }, { now: 7000, id: 'm2' });
  assert.equal(legacyMonthly.entry.payment, 'pix');
  assert.equal(legacyMonthly.entry.dueDay, null);
  assert.equal(legacyMonthly.entry.alertLead, 1);
});

/* ------------------------------------------------------------------ */
/* Recorrências                                                        */
/* ------------------------------------------------------------------ */

test('createRecurrence, attachRecurrenceToEntry e materialização idempotente', () => {
  const now = 1_000_000;
  const draft = monthly({
    category: 'aluguel', amount: 120000, description: '  Aluguel  ', payment: 'credito',
    month: '2026-12', dueDay: '5', alertLead: 3,
  });
  const rule = M.createRecurrence(draft, { now, id: 'r1' });
  assert.deepEqual(rule, {
    id: 'r1', amount: 120000, category: 'aluguel', description: 'Aluguel', payment: 'credito',
    dueDay: 5, alertLead: 3, startMonth: '2026-12', status: 'active', endedFromMonth: null,
    skippedMonths: [], createdAt: now, updatedAt: now,
  });

  // Lançamento avulso + attach.
  let entries = add([], monthly({ category: 'aluguel', amount: 120000, month: '2026-12' }), now, 'm-dez');
  entries = M.attachRecurrenceToEntry(entries, 'm-dez', 'r1', now + 1);
  assert.equal(entries[0].recurrenceId, 'r1');
  assert.equal(entries[0].updatedAt, now + 1);
  assert.equal(M.attachRecurrenceToEntry(entries, 'm-dez', 'r1', now + 2), entries);

  let seq = 0;
  const makeId = () => `gen-${++seq}`;
  const recurrences = [rule];

  // Dezembro já tem; janeiro nasce sozinho.
  const first = M.materializeRecurrences(entries, recurrences, '2026-12', { now: now + 10, makeId });
  assert.equal(first.created, 0);
  const jan = M.materializeRecurrences(first.entries, recurrences, '2027-01', { now: now + 20, makeId });
  assert.equal(jan.created, 1);
  assert.deepEqual(jan.entries[jan.entries.length - 1], {
    id: 'gen-1', type: 'mensal', amount: 120000, category: 'aluguel', description: 'Aluguel',
    payment: 'credito', month: '2027-01', status: 'pendente', dueDay: 5, alertLead: 3,
    recurrenceId: 'r1', createdAt: now + 20, updatedAt: now + 20,
  });

  // Idempotente.
  const again = M.materializeRecurrences(jan.entries, recurrences, '2027-01', { now: now + 30, makeId });
  assert.equal(again.created, 0);
  assert.equal(again.entries, jan.entries);

  // Antes do início não gera.
  const before = M.materializeRecurrences(jan.entries, recurrences, '2026-11', { now: now + 40, makeId });
  assert.equal(before.created, 0);

  // Mês pulado não gera.
  const skippedRule = { ...rule, skippedMonths: ['2027-02'] };
  const feb = M.materializeRecurrences(jan.entries, [skippedRule], '2027-02', { now: now + 50, makeId });
  assert.equal(feb.created, 0);
  const mar = M.materializeRecurrences(jan.entries, [skippedRule], '2027-03', { now: now + 60, makeId });
  assert.equal(mar.created, 1);
  assert.equal(mar.entries[mar.entries.length - 1].month, '2027-03');

  // Encerrada não gera.
  const ended = M.materializeRecurrences(jan.entries, [{ ...rule, status: 'ended' }], '2027-04', { now: now + 70, makeId });
  assert.equal(ended.created, 0);
});

test('materializeForMonths gera meses únicos em ordem', () => {
  const rule = M.createRecurrence(monthly({ month: '2026-12', dueDay: 10 }), { now: 1000, id: 'r1' });
  let seq = 0;
  const result = M.materializeForMonths([], [rule], ['2027-02', '2026-12', '2027-01', '2027-02', 'lixo'], {
    now: 2000, makeId: () => `m-${++seq}`,
  });
  assert.equal(result.created, 3);
  assert.deepEqual(result.entries.map((entry) => entry.month), ['2026-12', '2027-01', '2027-02']);
  assert.ok(result.entries.every((entry) => entry.recurrenceId === 'r1' && entry.status === 'pendente'));
  const again = M.materializeForMonths(result.entries, [rule], ['2026-12', '2027-01', '2027-02'], { now: 3000 });
  assert.equal(again.created, 0);
});

function recurringFixture() {
  const rule = M.createRecurrence(monthly({
    category: 'aluguel', amount: 100000, description: 'Aluguel', month: '2026-12',
    dueDay: 5, alertLead: 1, status: 'pendente',
  }), { now: 1000, id: 'r1' });
  let seq = 0;
  const result = M.materializeForMonths([], [rule], ['2026-12', '2027-01', '2027-02', '2027-03'], {
    now: 2000, makeId: () => `g-${++seq}`,
  });
  return { entries: result.entries, recurrences: [rule] };
}

test('editRecurringEntry: só este mês marca sobrescrita e não mexe na regra', () => {
  const part = recurringFixture();
  const jan = part.entries.find((entry) => entry.month === '2027-01');
  const result = M.editRecurringEntry(part, jan.id, monthly({
    month: '2027-01', category: 'luz', amount: 90000, description: 'Ajuste jan', dueDay: 8, alertLead: 3,
  }), { scope: 'only', now: 9000 });

  const edited = result.entries.find((entry) => entry.id === jan.id);
  assert.equal(edited.amount, 90000);
  assert.equal(edited.category, 'luz');
  assert.equal(edited.recurrenceId, 'r1');
  assert.equal(edited.recurrenceOverride, true);
  assert.equal(result.recurrences[0].amount, 100000);
  assert.equal(result.recurrences[0].dueDay, 5);
  // Os outros meses ficaram intactos.
  assert.equal(result.entries.filter((entry) => entry.recurrenceId === 'r1' && entry.id !== jan.id)
    .every((entry) => entry.amount === 100000), true);
  assert.equal(part.entries.find((entry) => entry.id === jan.id).amount, 100000);
});

test('editRecurringEntry: este mês e os próximos atualiza regra e pendentes futuros', () => {
  const part = recurringFixture();
  // Fev fica pago e Mar recebe sobrescrita; nenhum dos dois deve ser alterado.
  part.entries = part.entries.map((entry) => {
    if (entry.month === '2027-02') return { ...entry, status: 'pago' };
    if (entry.month === '2027-03') return { ...entry, recurrenceOverride: true, amount: 1 };
    if (entry.month === '2026-12') return { ...entry, status: 'pago' };
    return entry;
  });
  const jan = part.entries.find((entry) => entry.month === '2027-01');
  const result = M.editRecurringEntry(part, jan.id, monthly({
    month: '2027-01', category: 'internet', amount: 120000, description: 'Novo plano',
    payment: 'debito', dueDay: 10, alertLead: 3, status: 'pendente',
  }), { scope: 'future', now: 9500 });

  assert.equal(result.recurrences[0].amount, 120000);
  assert.equal(result.recurrences[0].category, 'internet');
  assert.equal(result.recurrences[0].description, 'Novo plano');
  assert.equal(result.recurrences[0].payment, 'debito');
  assert.equal(result.recurrences[0].dueDay, 10);
  assert.equal(result.recurrences[0].alertLead, 3);
  assert.equal(result.recurrences[0].updatedAt, 9500);
  assert.equal(result.recurrences[0].startMonth, '2026-12');

  const byMonth = Object.fromEntries(result.entries.map((entry) => [entry.month, entry]));
  // Janeiro (atual) muda e mantém o status do rascunho.
  assert.equal(byMonth['2027-01'].amount, 120000);
  assert.equal(byMonth['2027-01'].category, 'internet');
  assert.equal(byMonth['2027-01'].status, 'pendente');
  assert.equal(byMonth['2027-01'].recurrenceOverride, undefined);
  // Dezembro (anterior) intacto.
  assert.equal(byMonth['2026-12'].amount, 100000);
  assert.equal(byMonth['2026-12'].status, 'pago');
  // Fevereiro pago intacto (não é pendente).
  assert.equal(byMonth['2027-02'].amount, 100000);
  assert.equal(byMonth['2027-02'].category, 'aluguel');
  assert.equal(byMonth['2027-02'].status, 'pago');
  // Março sobrescrito intacto.
  assert.equal(byMonth['2027-03'].amount, 1);
  assert.equal(byMonth['2027-03'].recurrenceOverride, true);

  // Um mês futuro pendente e sem sobrescrita é atualizado.
  const more = { ...result, entries: result.entries.map((entry) => (
    entry.month === '2027-03' ? { ...entry, recurrenceOverride: undefined, status: 'pendente' } : entry
  )) };
  const propagated = M.editRecurringEntry(more, jan.id, monthly({
    month: '2027-01', category: 'internet', amount: 120000, description: 'Novo plano',
    payment: 'debito', dueDay: 10, alertLead: 3,
  }), { scope: 'future', now: 9600 });
  const mar = propagated.entries.find((entry) => entry.month === '2027-03');
  assert.equal(mar.amount, 120000);
  assert.equal(mar.category, 'internet');
  assert.equal(mar.dueDay, 10);
  assert.equal(mar.alertLead, 3);
  assert.equal(mar.updatedAt, 9600);
  assert.equal(mar.id, 'g-4');
  assert.equal(mar.createdAt, 2000);
});

test('editRecurringEntry: avulso edita normalmente e virar diário desliga a recorrência', () => {
  const part = recurringFixture();
  const avulso = add([], monthly({ category: 'agua', month: '2027-01' }), 100, 'avulso');
  const withAvulso = { ...part, entries: [...part.entries, ...avulso] };
  const edited = M.editRecurringEntry(withAvulso, 'avulso', monthly({
    category: 'agua', month: '2027-01', amount: 7777, status: 'pago',
  }), { scope: 'future', now: 5000 });
  assert.equal(edited.entry.amount, 7777);
  assert.equal(edited.entry.status, 'pago');
  assert.equal(edited.entries.find((entry) => entry.id === 'avulso').month, '2027-01');
  assert.equal(edited.recurrences[0], part.recurrences[0]);

  const jan = part.entries.find((entry) => entry.month === '2027-01');
  const asDaily = M.editRecurringEntry(part, jan.id, daily({ date: '2027-01-15', category: 'lazer', amount: 3000 }), { now: 7000 });
  const converted = asDaily.entries.find((entry) => entry.id === jan.id);
  assert.equal(converted.type, 'diario');
  assert.equal(converted.recurrenceId, undefined);
  assert.equal(converted.recurrenceOverride, undefined);
  assert.deepEqual(asDaily.recurrences[0].skippedMonths, ['2027-01']);
  // O mês 2027-01 não volta a ser gerado.
  const remat = M.materializeRecurrences(asDaily.entries, asDaily.recurrences, '2027-01', { now: 8000 });
  assert.equal(remat.created, 0);

  const missing = M.editRecurringEntry(part, 'nao-existe', monthly(), { now: 1 });
  assert.equal(missing.entry, null);
});

test('deleteRecurringEntry skip: pula só o mês e a regra segue nos próximos', () => {
  const part = recurringFixture();
  const jan = part.entries.find((entry) => entry.month === '2027-01');
  const skipped = M.deleteRecurringEntry(part, jan.id, 'skip', 7000);
  assert.equal(skipped.entries.some((entry) => entry.id === jan.id), false);
  assert.equal(skipped.entries.length, 3);
  assert.deepEqual(skipped.recurrences[0].skippedMonths, ['2027-01']);
  assert.equal(skipped.recurrences[0].status, 'active');
  assert.equal(skipped.recurrences[0].updatedAt, 7000);
  // Reabrir janeiro não recria.
  const remat = M.materializeRecurrences(skipped.entries, skipped.recurrences, '2027-01', { now: 8000 });
  assert.equal(remat.created, 0);
  // Abril continua nascendo.
  const apr = M.materializeRecurrences(skipped.entries, skipped.recurrences, '2027-04', { now: 9000, makeId: () => 'g-apr' });
  assert.equal(apr.created, 1);
  // Original intacto.
  assert.equal(part.entries.length, 4);
  assert.equal(part.recurrences[0].skippedMonths.length, 0);
});

test('deleteRecurringEntry end: encerra a partir do mês e preserva meses anteriores', () => {
  const part = recurringFixture();
  // Novembro (anterior ao início) e janeiro pago não podem ser apagados.
  part.entries = add(part.entries, monthly({ category: 'agua', month: '2026-11', amount: 5000 }), 500, 'nov');
  part.entries = part.entries.map((entry) => (
    entry.month === '2027-01' ? { ...entry, status: 'pago' } : entry
  ));
  const dec = part.entries.find((entry) => entry.month === '2026-12');
  const ended = M.deleteRecurringEntry(part, dec.id, 'end', 9000);

  assert.deepEqual(ended.recurrences[0].status, 'ended');
  assert.equal(ended.recurrences[0].endedFromMonth, '2026-12');
  assert.equal(ended.recurrences[0].updatedAt, 9000);

  const byMonth = Object.fromEntries(ended.entries.map((entry) => [entry.month, entry]));
  assert.equal(byMonth['2026-11'].category, 'agua');
  assert.equal(byMonth['2026-12'], undefined); // mês alvo removido
  assert.equal(byMonth['2027-01'].status, 'pago');
  assert.equal(byMonth['2027-01'].recurrenceId, undefined, 'pago posterior fica como avulso');
  assert.equal(byMonth['2027-02'], undefined, 'pendente futuro é removido');
  assert.equal(byMonth['2027-03'], undefined);
  assert.equal(ended.entries.length, 2);

  // Materializar meses futuros não gera nada.
  const remat = M.materializeForMonths(ended.entries, ended.recurrences, ['2027-02', '2027-03', '2027-04'], {
    now: 10000, makeId: () => 'nao-devia',
  });
  assert.equal(remat.created, 0);
  assert.equal(remat.entries.length, 2);

  // Avulso: apenas exclui.
  const avulso = add([], monthly({ category: 'luz', month: '2026-12' }), 100, 'a1');
  const deleted = M.deleteRecurringEntry({ entries: avulso, recurrences: [] }, 'a1', 'end', 1);
  assert.deepEqual(deleted.entries, []);
  const missing = M.deleteRecurringEntry(part, 'nao-existe', 'skip', 1);
  assert.equal(missing.entries, part.entries);
});

test('endRecurrence encerra sem apagar o mês atual; reactivate recomeça do mês escolhido', () => {
  const part = recurringFixture();
  const ended = M.endRecurrence(part, 'r1', '2026-12', 7000);
  assert.equal(ended.recurrences[0].status, 'ended');
  assert.equal(ended.recurrences[0].endedFromMonth, '2026-12');
  assert.deepEqual(ended.entries.map((entry) => entry.month), ['2026-12']);
  assert.equal(ended.entries[0].status, 'pendente');
  assert.equal(part.entries.length, 4);

  // Nada novo enquanto encerrada.
  assert.equal(M.materializeForMonths(ended.entries, ended.recurrences, ['2027-01', '2027-02'], { now: 7100 }).created, 0);

  const reactivated = M.reactivateRecurrence(ended, 'r1', '2027-02', 8000);
  const rule = reactivated.recurrences[0];
  assert.equal(rule.status, 'active');
  assert.equal(rule.endedFromMonth, null);
  assert.equal(rule.startMonth, '2027-02');
  assert.equal(rule.updatedAt, 8000);
  // Janeiro não é preenchido retroativamente; fevereiro sim.
  const remat = M.materializeForMonths(reactivated.entries, reactivated.recurrences, ['2027-01', '2027-02'], {
    now: 8100, makeId: () => 'r-gen',
  });
  assert.equal(remat.created, 1);
  assert.deepEqual(remat.entries.map((entry) => entry.month), ['2026-12', '2027-02']);

  // Pulo anterior ao novo início é descartado; posterior é mantido.
  const withSkips = {
    entries: ended.entries,
    recurrences: [{ ...ended.recurrences[0], skippedMonths: ['2027-01', '2027-03'] }],
  };
  const re = M.reactivateRecurrence(withSkips, 'r1', '2027-02', 9000);
  assert.deepEqual(re.recurrences[0].skippedMonths, ['2027-03']);

  // Id inexistente ou mês inválido não mudam nada.
  assert.equal(M.endRecurrence(part, 'x', '2026-12', 1).entries, part.entries);
  assert.equal(M.endRecurrence(part, 'r1', 'invalido', 1).entries, part.entries);
  assert.equal(M.reactivateRecurrence(part, 'x', '2026-12', 1).entries, part.entries);
  assert.equal(M.reactivateRecurrence(part, 'r1', 'invalido', 1).entries, part.entries);
});

test('updateRecurrenceRule propaga para pendentes a partir do mês e não mexe em pagos/sobrescritos', () => {
  const part = recurringFixture();
  part.entries = part.entries.map((entry) => {
    if (entry.month === '2027-01') return { ...entry, status: 'pago' };
    if (entry.month === '2027-03') return { ...entry, recurrenceOverride: true, amount: 1 };
    return entry;
  });
  const updated = M.updateRecurrenceRule(part, 'r1', monthly({
    category: 'internet', amount: 150000, description: '  Fibra ', payment: 'debito',
    dueDay: 15, alertLead: 3, month: '2027-02',
  }), { fromMonth: '2027-02', now: 9999 });

  const rule = updated.recurrences[0];
  assert.equal(rule.amount, 150000);
  assert.equal(rule.category, 'internet');
  assert.equal(rule.description, 'Fibra');
  assert.equal(rule.payment, 'debito');
  assert.equal(rule.dueDay, 15);
  assert.equal(rule.alertLead, 3);
  assert.equal(rule.startMonth, '2027-02');
  assert.equal(rule.updatedAt, 9999);

  const byMonth = Object.fromEntries(updated.entries.map((entry) => [entry.month, entry]));
  assert.equal(byMonth['2026-12'].amount, 100000); // antes do corte
  assert.equal(byMonth['2027-01'].amount, 100000); // pago
  assert.equal(byMonth['2027-02'].amount, 150000);
  assert.equal(byMonth['2027-02'].category, 'internet');
  assert.equal(byMonth['2027-02'].dueDay, 15);
  assert.equal(byMonth['2027-02'].status, 'pendente');
  assert.equal(byMonth['2027-02'].updatedAt, 9999);
  assert.equal(byMonth['2027-03'].amount, 1); // sobrescrito

  assert.equal(M.updateRecurrenceRule(part, 'x', monthly(), {}).entries, part.entries);
});

test('deleteRecurrenceRule remove a regra e mantém o histórico como avulso', () => {
  const part = recurringFixture();
  const result = M.deleteRecurrenceRule(part, 'r1');
  assert.deepEqual(result.recurrences, []);
  assert.equal(result.entries.length, 4);
  assert.ok(result.entries.every((entry) => entry.recurrenceId === undefined && entry.recurrenceOverride === undefined));
  assert.equal(part.entries[0].recurrenceId, 'r1');
  assert.equal(M.deleteRecurrenceRule(part, 'x').entries, part.entries);
});

/* ------------------------------------------------------------------ */
/* Busca e filtros                                                     */
/* ------------------------------------------------------------------ */

function filterFixture() {
  let entries = [];
  let seq = 0;
  const push = (draft) => {
    seq += 1;
    entries = add(entries, draft, seq * 1000, `f${seq}`);
  };
  push(monthly({ category: 'luz', payment: 'pix', description: 'Conta de luz', month: '2026-12' }));
  push(monthly({ category: 'agua', payment: 'boleto', description: 'Conta de água', month: '2026-12' }));
  push(monthly({ category: 'internet', payment: 'credito', description: 'Fibra 300', month: '2026-12' }));
  push(daily({ category: 'alimentacao', payment: 'debito', description: 'Café da manhã', date: '2026-12-22' }));
  push(daily({ category: 'lazer', payment: 'credito', description: 'Cinema com amigos', date: '2026-12-23' }));
  push(daily({ category: 'alimentacao', payment: 'pix', description: 'Mercado', date: '2026-12-23' }));
  return entries;
}

test('normalizeEntryFilters e hasActiveEntryFilters', () => {
  assert.deepEqual(M.normalizeEntryFilters(undefined), { query: '', payment: 'todos', category: 'todas' });
  assert.deepEqual(M.normalizeEntryFilters({ query: 123, payment: 'dinheiro', category: 'inexistente' }), {
    query: '', payment: 'todos', category: 'todas',
  });
  // Pagamento legado não é filtro válido.
  assert.deepEqual(M.normalizeEntryFilters({ query: ' café ', payment: 'boleto', category: 'luz' }), {
    query: ' café ', payment: 'todos', category: 'luz',
  });
  assert.equal(M.hasActiveEntryFilters({}), false);
  assert.equal(M.hasActiveEntryFilters({ query: '   ' }), false);
  assert.equal(M.hasActiveEntryFilters({ query: 'a' }), true);
  assert.equal(M.hasActiveEntryFilters({ payment: 'pix' }), true);
  assert.equal(M.hasActiveEntryFilters({ category: 'luz' }), true);
  assert.equal(M.hasActiveEntryFilters({ query: '', payment: 'todos', category: 'todas' }), false);
});

test('filterEntries busca sem acento/caixa em descrição e categoria, e filtra pagamento/categoria', () => {
  const entries = filterFixture();
  assert.deepEqual(M.filterEntries(entries, { query: 'cafe' }).map((entry) => entry.id), ['f4']);
  assert.deepEqual(M.filterEntries(entries, { query: 'CAFÉ' }).map((entry) => entry.id), ['f4']);
  assert.deepEqual(M.filterEntries(entries, { query: 'agua' }).map((entry) => entry.id), ['f2']);
  assert.deepEqual(M.filterEntries(entries, { query: 'alimentacao' }).map((entry) => entry.id), ['f4', 'f6']);
  assert.deepEqual(M.filterEntries(entries, { query: 'ALIMENTAÇÃO' }).map((entry) => entry.id), ['f4', 'f6']);
  // Descrição + categoria combinadas (todas as palavras precisam bater no conjunto).
  assert.deepEqual(M.filterEntries(entries, { query: 'conta agua' }).map((entry) => entry.id), ['f2']);
  assert.deepEqual(M.filterEntries(entries, { query: 'conta inexistente' }).map((entry) => entry.id), []);

  assert.deepEqual(M.filterEntries(entries, { payment: 'credito' }).map((entry) => entry.id), ['f3', 'f5']);
  assert.deepEqual(M.filterEntries(entries, { payment: 'pix' }).map((entry) => entry.id), ['f1', 'f2', 'f6']); // boleto migrou para Pix
  assert.deepEqual(M.filterEntries(entries, { payment: 'boleto' }).length, entries.length);
  assert.deepEqual(M.filterEntries(entries, { category: 'alimentacao' }).map((entry) => entry.id), ['f4', 'f6']);
  assert.deepEqual(M.filterEntries(entries, { query: 'a', payment: 'credito', category: 'alimentacao' }).map((entry) => entry.id), []);
  assert.deepEqual(M.filterEntries(entries, { query: 'cafe', payment: 'pix' }).map((entry) => entry.id), []);
  assert.deepEqual(M.filterEntries(entries, { query: 'manha', payment: 'debito', category: 'alimentacao' }).map((e) => e.id), ['f4']);
  assert.equal(M.filterEntries(entries, {}).length, entries.length);
});

test('entriesByCategory devolve lançamentos do mês e categoria ordenados', () => {
  const entries = filterFixture();
  assert.deepEqual(M.entriesByCategory(entries, '2026-12', 'alimentacao').map((entry) => entry.id), ['f6', 'f4']);
  assert.deepEqual(M.entriesByCategory(entries, '2026-12', 'luz').map((entry) => entry.id), ['f1']);
  assert.deepEqual(M.entriesByCategory(entries, '2026-11', 'luz'), []);
  assert.deepEqual(M.entriesByCategory(entries, '2026-12', 'inexistente'), []);
});

/* ------------------------------------------------------------------ */
/* Renda mensal e atalhos                                              */
/* ------------------------------------------------------------------ */

test('setMonthlyIncome define, substitui e remove a renda do mês', () => {
  let incomes = M.setMonthlyIncome({}, '2026-12', 500000);
  assert.deepEqual(incomes, { '2026-12': 500000 });
  incomes = M.setMonthlyIncome(incomes, '2026-11', 450000);
  assert.deepEqual(incomes, { '2026-12': 500000, '2026-11': 450000 });
  incomes = M.setMonthlyIncome(incomes, '2026-12', 520000);
  assert.equal(incomes['2026-12'], 520000);
  incomes = M.setMonthlyIncome(incomes, '2026-12', null);
  assert.deepEqual(incomes, { '2026-11': 450000 });
  // 0 e null removem; inválidos não mudam nada e nunca mutam a origem.
  assert.deepEqual(M.setMonthlyIncome(incomes, '2026-11', 0), {});
  const before = incomes;
  assert.deepEqual(M.setMonthlyIncome(incomes, '2026-11', -1), incomes);
  assert.deepEqual(M.setMonthlyIncome(incomes, '2026-11', 10.5), incomes);
  assert.deepEqual(M.setMonthlyIncome(incomes, '2026-13', 1000), incomes);
  assert.equal(M.setMonthlyIncome(incomes, '2026-11', 999) !== incomes, true);
  assert.deepEqual(before, { '2026-11': 450000 });

  assert.deepEqual(M.normalizeIncomes(null), {});
  assert.deepEqual(M.normalizeIncomes({ '2026-12': 100, '2026-13': 200, '2026-11': -5, '2026-10': 'x' }), { '2026-12': 100 });
});

test('validateQuickTemplateDraft e createQuickTemplate', () => {
  const valid = M.validateQuickTemplateDraft({
    name: '  Café   da manhã ', amount: 800, category: 'alimentacao', payment: 'debito', description: 'Padaria',
  });
  assert.deepEqual(valid, { ok: true, errors: {} });

  const empty = M.validateQuickTemplateDraft({ name: '   ', amount: 0, category: 'luz', payment: 'cheque', description: 'a'.repeat(81) });
  assert.equal(empty.ok, false);
  assert.equal(empty.errors.name, 'Dê um nome ao atalho.');
  assert.equal(empty.errors.amount, 'Informe um valor maior que zero.');
  assert.equal(empty.errors.category, 'Escolha uma categoria.');
  assert.equal(empty.errors.payment, 'Escolha a forma de pagamento.');
  assert.equal(empty.errors.description, 'Use até 80 caracteres.');
  assert.equal(M.validateQuickTemplateDraft({ name: 'x', amount: M.MAX_AMOUNT_CENTS + 1, category: 'lazer', payment: 'pix' }).errors.amount, 'Esse valor passa do limite permitido.');

  const template = M.createQuickTemplate({
    name: '  Café   da manhã ', amount: 800, category: 'alimentacao', payment: 'dinheiro', description: '  Padaria  ',
  }, { id: 't1' });
  assert.deepEqual(template, {
    id: 't1', name: 'Café da manhã', amount: 800, category: 'alimentacao', payment: 'pix', description: 'Padaria',
  });
});

test('addQuickTemplate, editQuickTemplate e deleteQuickTemplate respeitam o limite de 4', () => {
  let templates = [];
  for (let index = 1; index <= 4; index += 1) {
    const result = M.addQuickTemplate(templates, {
      name: `Atalho ${index}`, amount: index * 500, category: 'alimentacao', payment: 'pix', description: '',
    }, { id: `t${index}` });
    assert.equal(result.error, null);
    templates = result.templates;
  }
  assert.equal(templates.length, 4);
  const fifth = M.addQuickTemplate(templates, {
    name: 'Quinto', amount: 100, category: 'lazer', payment: 'pix', description: '',
  }, { id: 't5' });
  assert.equal(fifth.template, null);
  assert.equal(fifth.error, 'Você pode ter até 4 atalhos.');
  assert.equal(fifth.templates, templates);

  const invalid = M.addQuickTemplate([], { name: '', amount: 0, category: 'luz', payment: 'x' });
  assert.equal(invalid.template, null);
  assert.equal(typeof invalid.error, 'string');

  const edited = M.editQuickTemplate(templates, 't2', {
    name: 'Mercado', amount: 4500, category: 'compras', payment: 'credito', description: 'Semanal',
  });
  assert.equal(edited.error, null);
  assert.deepEqual(edited.template, {
    id: 't2', name: 'Mercado', amount: 4500, category: 'compras', payment: 'credito', description: 'Semanal',
  });
  assert.equal(edited.templates[1].name, 'Mercado');
  assert.equal(templates[1].name, 'Atalho 2');
  assert.equal(M.editQuickTemplate(templates, 'nao-existe', {
    name: 'x', amount: 100, category: 'lazer', payment: 'pix', description: '',
  }).error, 'Atalho não encontrado.');
  assert.equal(M.editQuickTemplate(templates, 't1', { name: '', amount: 0, category: 'luz', payment: 'x' }).template, null);

  const deleted = M.deleteQuickTemplate(templates, 't3');
  assert.deepEqual(deleted.map((template) => template.id), ['t1', 't2', 't4']);
  assert.equal(templates.length, 4);
  assert.deepEqual(M.deleteQuickTemplate(deleted, 'nao-existe').map((template) => template.id), ['t1', 't2', 't4']);
});

/* ------------------------------------------------------------------ */
/* Comparar meses                                                      */
/* ------------------------------------------------------------------ */

function compareState() {
  let entries = [];
  let now = 1000;
  const push = (draft) => {
    now += 1000;
    entries = add(entries, draft, now, `c${now}`);
  };
  // Novembro/2026: total 123000 (mensais 115000 + diários 8000).
  push(monthly({ month: '2026-11', category: 'aluguel', amount: 100000, status: 'pago', payment: 'pix' }));
  push(monthly({ month: '2026-11', category: 'luz', amount: 15000, status: 'pago', payment: 'debito' }));
  push(daily({ date: '2026-11-03', category: 'alimentacao', amount: 5000, payment: 'pix', description: 'Mercado' }));
  push(daily({ date: '2026-11-20', category: 'transporte', amount: 3000, payment: 'credito', description: 'Ônibus' }));
  // Dezembro/2026: total 132000 (mensais 120000 + diários 12000), 120000 pendente.
  push(monthly({ month: '2026-12', category: 'aluguel', amount: 110000, status: 'pendente', payment: 'pix', dueDay: 5 }));
  push(monthly({ month: '2026-12', category: 'luz', amount: 10000, status: 'pendente', payment: 'debito', dueDay: 10 }));
  push(daily({ date: '2026-12-01', category: 'alimentacao', amount: 4000, payment: 'debito', description: 'Padaria' }));
  push(daily({ date: '2026-12-05', category: 'lazer', amount: 2000, payment: 'credito', description: 'Cinema' }));
  push(daily({ date: '2026-12-08', category: 'alimentacao', amount: 6000, payment: 'pix', description: 'Mercado' }));
  return {
    schemaVersion: M.SCHEMA_VERSION,
    entries,
    recurrences: [],
    incomes: { '2026-11': 180000, '2026-12': 200000 },
    quickTemplates: [],
    settings: { ...M.createDefaultSettings(0), monthlyGoal: 100000 },
  };
}

test('compareMonths: totais, delta, categorias, pagamentos, meta, renda e 6 meses', () => {
  const state = compareState();
  const result = M.compareMonths(state, '2026-11', '2026-12', { todayISO: '2026-12-10', now: 0 });

  assert.equal(result.a, '2026-11');
  assert.equal(result.b, '2026-12');
  assert.deepEqual(result.labels, { a: 'Novembro de 2026', b: 'Dezembro de 2026' });
  assert.equal(result.sameMonth, false);
  assert.equal(result.bIsCurrent, true);
  assert.equal(result.hasData.any, true);
  assert.deepEqual(result.hasData, { a: true, b: true, any: true });

  assert.equal(result.totals.b.total, 132000);
  assert.equal(result.totals.b.monthly, 120000);
  assert.equal(result.totals.b.daily, 12000);
  assert.equal(result.totals.b.pending, 120000);
  assert.equal(result.totals.b.pendingCount, 2);
  assert.equal(result.totals.a.total, 123000);
  assert.deepEqual(result.pending, { amount: 120000, count: 2 });

  assert.deepEqual(result.delta.total, { current: 132000, previous: 123000, diff: 9000, percent: 7, isNew: false });
  assert.deepEqual(result.delta.monthly, { current: 120000, previous: 115000, diff: 5000, percent: 4, isNew: false });
  assert.deepEqual(result.delta.daily, { current: 12000, previous: 8000, diff: 4000, percent: 50, isNew: false });

  // Categorias do mês B, com comparação contra A.
  assert.deepEqual(result.categories.b.map((category) => category.id), ['aluguel', 'alimentacao', 'luz', 'lazer']);
  assert.deepEqual(result.categories.b.map((category) => category.amount), [110000, 10000, 10000, 2000]);
  const aluguel = result.categories.b[0];
  assert.equal(aluguel.label, 'Aluguel');
  assert.equal(aluguel.icon, 'key');
  assert.equal(aluguel.count, 1);
  assert.equal(aluguel.previousAmount, 100000);
  assert.equal(aluguel.diff, 10000);
  assert.equal(aluguel.percent, 10);
  assert.equal(aluguel.isNew, false);
  assert.equal(aluguel.sharePercent, 83);
  assert.equal(aluguel.monthlyAmount, 110000);
  assert.equal(aluguel.dailyAmount, 0);
  const alimentacao = result.categories.b[1];
  assert.equal(alimentacao.count, 2);
  assert.equal(alimentacao.previousAmount, 5000);
  assert.equal(alimentacao.diff, 5000);
  assert.equal(alimentacao.percent, 100);
  assert.equal(alimentacao.dailyAmount, 10000);
  const luz = result.categories.b[2];
  assert.equal(luz.diff, -5000);
  assert.equal(luz.percent, -33);
  const lazer = result.categories.b[3];
  assert.equal(lazer.previousAmount, 0);
  assert.equal(lazer.percent, null);
  assert.equal(lazer.isNew, true);

  // Top 2 + Outras.
  const grouped = M.groupTopCategories(result.categories.b, 2);
  assert.deepEqual(grouped.map((category) => category.id), ['aluguel', 'alimentacao', 'outras']);
  const outras = grouped[2];
  assert.equal(outras.isOthers, true);
  assert.equal(outras.label, 'Outras');
  assert.equal(outras.amount, 12000);
  assert.equal(outras.count, 2);
  assert.equal(outras.previousAmount, 15000);
  assert.equal(outras.diff, -3000);
  assert.equal(outras.percent, -20);
  assert.equal(outras.isNew, false);
  assert.equal(outras.sharePercent, 9);
  assert.equal(outras.partsCount, 2);
  assert.deepEqual(M.groupTopCategories(result.categories.b, 10).map((category) => category.id), ['aluguel', 'alimentacao', 'luz', 'lazer']);
  assert.deepEqual(M.groupTopCategories([], 5), []);

  // Pagamentos: só Pix, Débito e Crédito.
  const payments = Object.fromEntries(result.payments.b.map((payment) => [payment.id, payment]));
  assert.deepEqual(result.payments.b.map((payment) => payment.id), ['pix', 'debito', 'credito']);
  assert.equal(payments.pix.amount, 116000);
  assert.equal(payments.pix.count, 2);
  assert.equal(payments.pix.previousAmount, 105000);
  assert.equal(payments.pix.diff, 11000);
  assert.equal(payments.pix.percent, 10);
  assert.equal(payments.pix.isNew, false);
  assert.equal(payments.debito.amount, 14000);
  assert.equal(payments.debito.count, 2);
  assert.equal(payments.debito.previousAmount, 15000);
  assert.equal(payments.debito.percent, -7);
  assert.equal(payments.credito.amount, 2000);
  assert.equal(payments.credito.count, 1);
  assert.equal(payments.credito.previousAmount, 3000);
  assert.equal(payments.credito.percent, -33);
  assert.deepEqual(result.payments.summary, {
    nowTotal: 130000, nowCount: 4, creditTotal: 2000, creditCount: 1,
  });

  // Ritmo do mês atual: B até hoje, A até o mesmo dia.
  const rhythm = result.rhythm;
  assert.equal(rhythm.mode, 'today');
  assert.equal(rhythm.bIsCurrent, true);
  assert.equal(rhythm.endDayB, 10);
  assert.equal(rhythm.endDayA, 10);
  assert.equal(rhythm.sharedDay, 10);
  assert.equal(rhythm.b.length, 10);
  assert.equal(rhythm.a.length, 10);
  assert.deepEqual(rhythm.b[0], { day: 1, amount: 124000 });
  assert.deepEqual(rhythm.b[4], { day: 5, amount: 126000 });
  assert.deepEqual(rhythm.b[7], { day: 8, amount: 132000 });
  assert.deepEqual(rhythm.b[9], { day: 10, amount: 132000 });
  assert.deepEqual(rhythm.a[2], { day: 3, amount: 120000 });
  assert.deepEqual(rhythm.a[9], { day: 10, amount: 120000 });
  assert.equal(rhythm.maxValue, 132000);
  assert.equal(rhythm.bCompared, 132000);
  assert.equal(rhythm.aCompared, 120000);
  assert.deepEqual(rhythm.deltaCompared, { current: 132000, previous: 120000, diff: 12000, percent: 10, isNew: false });
  assert.equal(rhythm.partialA, true); // novembro vai só até o dia 10, como dezembro

  // Meta e projeção.
  assert.equal(result.goal.value, 100000);
  assert.deepEqual(result.goal.progress, { percent: 132, clampedPercent: 100, remaining: -32000, exceeded: true, met: true });
  assert.deepEqual(result.goal.projection, {
    projectedTotal: 409200, elapsedDays: 10, daysInMonth: 31, goal: 100000, goalDiffPercent: 309,
  });

  // Renda e sobra.
  assert.deepEqual(result.income, {
    b: 200000, a: 180000, leftB: 68000, leftA: 57000,
    leftPercentB: 34, spentPercentB: 66, leftPercentA: 32, leftDelta: 11000,
  });

  // Últimos 6 meses (julho a dezembro).
  assert.deepEqual(result.months.map((month) => month.month), [
    '2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12',
  ]);
  assert.deepEqual(result.months.map((month) => month.short), ['Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez']);
  assert.deepEqual(result.months[4], {
    month: '2026-11', short: 'Nov', label: 'Novembro de 2026', total: 123000, monthly: 115000, daily: 8000, count: 4,
  });
  assert.equal(result.months[5].total, 132000);
  assert.equal(result.months[0].total, 0);
});

test('compareMonths: B fechado compara meses inteiros e não projeta', () => {
  const state = compareState();
  const result = M.compareMonths(state, '2026-10', '2026-11', { todayISO: '2026-12-10', now: 0 });
  assert.equal(result.bIsCurrent, false);
  assert.equal(result.hasData.a, false);
  assert.equal(result.hasData.b, true);
  assert.equal(result.rhythm.mode, 'full');
  assert.equal(result.rhythm.endDayB, 30);
  assert.equal(result.rhythm.endDayA, 31);
  assert.equal(result.rhythm.b.length, 30);
  assert.equal(result.rhythm.a.length, 31);
  assert.equal(result.rhythm.bCompared, 123000);
  assert.equal(result.rhythm.aCompared, 0);
  assert.equal(result.rhythm.b[29].amount, 123000);
  assert.deepEqual(result.rhythm.deltaCompared, { current: 123000, previous: 0, diff: 123000, percent: null, isNew: true });
  assert.equal(result.goal.projection, null);
  // Renda de B (novembro) existe; a de A (outubro) não.
  assert.equal(result.income.b, 180000);
  assert.equal(result.income.a, null);
  assert.equal(result.income.leftB, 57000);
  assert.equal(result.income.leftA, null);
  assert.equal(result.income.leftPercentB, 32);
  assert.equal(result.income.spentPercentB, 68);
  assert.equal(result.income.leftDelta, null);
  // Categorias e pagamentos de B são novos em relação a outubro.
  assert.ok(result.categories.b.every((category) => category.percent === null));
  assert.equal(result.payments.b.find((payment) => payment.id === 'credito').isNew, true);
  // Novembro continua no fim dos 6 meses de B.
  assert.deepEqual(result.months.map((month) => month.month), ['2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11']);
});

test('compareMonths: mês A mais curto limita a comparação até o último dia de A', () => {
  let entries = [];
  entries = add(entries, daily({ date: '2026-02-10', amount: 1000 }), 1000, 'fev');
  entries = add(entries, daily({ date: '2026-03-05', amount: 1000 }), 2000, 'mar1');
  entries = add(entries, daily({ date: '2026-03-30', amount: 1000 }), 3000, 'mar2');
  const result = M.compareMonths({ entries, incomes: {}, settings: {} }, '2026-02', '2026-03', {
    todayISO: '2026-03-31', now: 0,
  });
  assert.equal(result.rhythm.endDayB, 31);
  assert.equal(result.rhythm.endDayA, 28);
  assert.equal(result.rhythm.sharedDay, 28);
  assert.equal(result.rhythm.partialA, false); // fevereiro inteiro cabe até o dia 28
  assert.equal(result.rhythm.b.length, 31);
  assert.equal(result.rhythm.a.length, 28);
  // Até o dia 28, B tem 1000 (o lançamento do dia 30 ainda não conta).
  assert.equal(result.rhythm.bCompared, 1000);
  assert.equal(result.rhythm.aCompared, 1000);
  assert.equal(result.rhythm.deltaCompared.diff, 0);
  assert.equal(result.totals.b.total, 2000);
  assert.equal(result.totals.a.total, 1000);
  assert.equal(result.delta.total.diff, 1000);
  assert.equal(result.goal.value, null);
  assert.equal(result.goal.progress, null);
  assert.equal(result.goal.projection.goalDiffPercent, null);

  // No meio do mês, A é cortado no mesmo dia de B.
  const mid = M.compareMonths({ entries, incomes: {}, settings: {} }, '2026-02', '2026-03', {
    todayISO: '2026-03-15', now: 0,
  });
  assert.equal(mid.rhythm.endDayA, 15);
  assert.equal(mid.rhythm.sharedDay, 15);
  assert.equal(mid.rhythm.partialA, true);
  assert.equal(mid.rhythm.b.length, 15);
  assert.equal(mid.rhythm.a.length, 15);
  assert.equal(mid.rhythm.bCompared, 1000);
  assert.equal(mid.rhythm.aCompared, 1000);
});

test('compareMonths: mesmo mês, meses vazios e parâmetros inválidos', () => {
  const emptyState = { entries: [], incomes: {}, settings: {} };
  const empty = M.compareMonths(emptyState, '2026-11', '2026-12', { todayISO: '2026-12-10', now: 0 });
  assert.deepEqual(empty.hasData, { a: false, b: false, any: false });
  assert.equal(empty.sameMonth, false);
  assert.equal(empty.totals.b.total, 0);
  assert.deepEqual(empty.categories.b, []);
  assert.equal(empty.months.length, 6);
  assert.ok(empty.months.every((month) => month.total === 0));
  assert.equal(empty.goal.projection.projectedTotal, 0);
  assert.deepEqual(empty.income, {
    b: null, a: null, leftB: null, leftA: null, leftPercentB: null, spentPercentB: null, leftPercentA: null, leftDelta: null,
  });
  assert.equal(empty.rhythm.maxValue, 0);
  assert.deepEqual(empty.rhythm.deltaCompared, { current: 0, previous: 0, diff: 0, percent: 0, isNew: false });

  const same = M.compareMonths(compareState(), '2026-12', '2026-12', { todayISO: '2026-12-10', now: 0 });
  assert.equal(same.sameMonth, true);
  assert.equal(same.delta.total.diff, 0);
  assert.equal(same.delta.total.percent, 0);
  assert.equal(same.categories.b[0].previousAmount, 110000);

  // Mês inválido cai no atual / anterior e data inválida cai em hoje.
  const fallback = M.compareMonths(compareState(), 'invalido', 'invalido', { now: Date.parse('2026-12-10T12:00:00') });
  assert.equal(fallback.b, '2026-12');
  assert.equal(fallback.a, '2026-11');
  assert.equal(fallback.todayISO, '2026-12-10');

  // Mês atual sem nenhum gasto ainda tem projeção zero.
  const noData = M.compareMonths({ entries: [], incomes: {}, settings: {} }, '2026-11', '2026-12', { todayISO: '2026-12-10', now: 0 });
  assert.equal(noData.goal.projection.projectedTotal, 0);
});

/* ------------------------------------------------------------------ */
/* Backup schema 2 e migração de schema 1                              */
/* ------------------------------------------------------------------ */

function fullState() {
  const base = compareState();
  const rule = M.createRecurrence(monthly({
    category: 'internet', amount: 9990, description: 'Fibra', month: '2026-12', dueDay: 15, alertLead: 3,
  }), { now: 500, id: 'r1' });
  return {
    ...base,
    recurrences: [{ ...rule, skippedMonths: ['2027-01'] }],
    incomes: { '2026-12': 200000, '2026-11': 180000 },
    quickTemplates: [
      { id: 't1', name: 'Café', amount: 800, category: 'alimentacao', payment: 'pix', description: 'Padaria' },
      { id: 't2', name: 'Ônibus', amount: 490, category: 'transporte', payment: 'debito', description: '' },
    ],
    settings: { ...base.settings, theme: 'dark', monthlyGoal: 100000, dueAlertsEnabled: false },
  };
}

test('buildBackup schema 2 exporta recorrências, renda, atalhos e preferência de avisos', () => {
  const state = fullState();
  const backup = M.buildBackup(state, 123456);
  assert.equal(backup.schemaVersion, 2);
  assert.equal(backup.data.recurrences.length, 1);
  assert.equal(backup.data.recurrences[0].id, 'r1');
  assert.deepEqual(backup.data.recurrences[0].skippedMonths, ['2027-01']);
  assert.deepEqual(backup.data.incomes, { '2026-12': 200000, '2026-11': 180000 });
  assert.equal(backup.data.quickTemplates.length, 2);
  assert.deepEqual(backup.data.settings, { theme: 'dark', monthlyGoal: 100000, dueAlertsEnabled: false });

  // Roundtrip completo.
  const parsed = M.parseBackup(JSON.stringify(backup));
  assert.equal(parsed.ok, true);
  assert.equal(parsed.backup.schemaVersion, 2);
  assert.deepEqual(parsed.backup.entries, backup.data.entries);
  assert.deepEqual(parsed.backup.recurrences, backup.data.recurrences);
  assert.deepEqual(parsed.backup.incomes, backup.data.incomes);
  assert.deepEqual(parsed.backup.quickTemplates, backup.data.quickTemplates);
  assert.deepEqual(parsed.backup.settings, backup.data.settings);

  const current = { settings: { welcomeSeen: true, installGuideSeen: true, createdAt: 42 } };
  const restored = M.stateFromBackup(parsed.backup, current, 999);
  assert.deepEqual(restored.entries, backup.data.entries);
  assert.deepEqual(restored.recurrences, backup.data.recurrences);
  assert.deepEqual(restored.incomes, backup.data.incomes);
  assert.deepEqual(restored.quickTemplates, backup.data.quickTemplates);
  assert.equal(restored.recurrences === parsed.backup.recurrences, false);
  assert.equal(restored.recurrences[0].skippedMonths === parsed.backup.recurrences[0].skippedMonths, false);
  assert.equal(restored.settings.theme, 'dark');
  assert.equal(restored.settings.monthlyGoal, 100000);
  assert.equal(restored.settings.dueAlertsEnabled, false);
  assert.equal(restored.settings.welcomeSeen, true);
  assert.equal(restored.settings.installGuideSeen, true);
  assert.equal(restored.settings.createdAt, 42);
  assert.equal(restored.settings.lastBackupAt, 999);
  assert.equal(restored.schemaVersion, 2);
});

test('parseBackup aceita schema 1, migra pagamentos legados e preenche campos novos', () => {
  const legacy = {
    app: 'controle-de-gastos',
    schemaVersion: 1,
    exportedAt: '2026-11-01T10:00:00.000Z',
    data: {
      entries: [
        {
          id: 'm1', type: 'mensal', amount: 10000, category: 'luz', description: 'Luz',
          payment: 'boleto', month: '2026-12', status: 'pago', createdAt: 100, updatedAt: 200,
        },
        {
          id: 'd1', type: 'diario', amount: 2500, category: 'alimentacao', description: 'Feira',
          payment: 'dinheiro', date: '2026-12-02', createdAt: 300, updatedAt: 300,
        },
        {
          id: 'd2', type: 'diario', amount: 3000, category: 'transporte', description: 'Táxi',
          payment: 'transferencia', date: '2026-12-03', createdAt: 400, updatedAt: 400,
        },
      ],
      settings: { theme: 'light', monthlyGoal: 50000 },
    },
  };
  const parsed = M.parseBackup(legacy);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.backup.schemaVersion, 1);
  assert.deepEqual(parsed.backup.entries.map((entry) => entry.payment), ['pix', 'pix', 'pix']);
  assert.equal(parsed.backup.entries[0].dueDay, null);
  assert.equal(parsed.backup.entries[0].alertLead, 1);
  assert.equal('dueDay' in parsed.backup.entries[1], false);
  assert.deepEqual(parsed.backup.recurrences, []);
  assert.deepEqual(parsed.backup.incomes, {});
  assert.deepEqual(parsed.backup.quickTemplates, []);
  assert.deepEqual(parsed.backup.settings, { theme: 'light', monthlyGoal: 50000, dueAlertsEnabled: true });

  // Campos novos em schema 1 são ignorados na importação.
  const withExtras = M.parseBackup({
    app: 'controle-de-gastos', schemaVersion: 1,
    data: { entries: [], recurrences: [{ id: 'r' }], incomes: { '2026-12': 100 }, quickTemplates: [{ id: 't' }] },
  });
  assert.equal(withExtras.ok, true);
  assert.deepEqual(withExtras.backup.recurrences, []);
  assert.deepEqual(withExtras.backup.incomes, {});
  assert.deepEqual(withExtras.backup.quickTemplates, []);

  const restored = M.stateFromBackup(parsed.backup, M.createDefaultState(0), 1000);
  assert.equal(restored.entries[0].payment, 'pix');
  assert.equal(restored.entries[0].dueDay, null);
  assert.equal(restored.settings.dueAlertsEnabled, true);
});

test('parseBackup valida os campos novos do schema 2 e rejeita dados inválidos', () => {
  const wrap = (data) => ({
    app: 'controle-de-gastos',
    schemaVersion: 2,
    data: { entries: [], recurrences: [], incomes: {}, quickTemplates: [], ...data },
  });
  const validMonthly = {
    id: 'm1', type: 'mensal', amount: 10000, category: 'luz', description: '',
    payment: 'pix', month: '2026-12', status: 'pendente', dueDay: 10, alertLead: 3,
    createdAt: 1000, updatedAt: 1000,
  };

  assert.equal(M.parseBackup(wrap({ entries: [validMonthly] })).ok, true);
  assert.equal(M.parseBackup(wrap({ entries: [{ ...validMonthly, dueDay: 31, alertLead: 0 }] })).ok, true);
  assert.equal(M.parseBackup(wrap({ entries: [{ ...validMonthly, alertLead: undefined, dueDay: undefined }] })).backup.entries[0].alertLead, 1);
  // Pagamento legado em schema 2 também vira Pix.
  assert.equal(M.parseBackup(wrap({ entries: [{ ...validMonthly, payment: 'transferencia' }] })).backup.entries[0].payment, 'pix');

  for (const [label, entry] of [
    ['dueDay 0', { ...validMonthly, dueDay: 0 }],
    ['dueDay 32', { ...validMonthly, dueDay: 32 }],
    ['dueDay texto', { ...validMonthly, dueDay: 'amanhã' }],
    ['alertLead 2', { ...validMonthly, alertLead: 2 }],
    ['recurrenceId vazio', { ...validMonthly, recurrenceId: '   ' }],
    ['recurrenceId numérico', { ...validMonthly, recurrenceId: 7 }],
  ]) {
    const result = M.parseBackup(wrap({ entries: [entry] }));
    assert.equal(result.ok, false, `esperava falha: ${label}`);
    assert.equal(result.error, 'O lançamento 1 do backup está inválido.');
  }

  const validRule = {
    id: 'r1', amount: 120000, category: 'aluguel', description: 'Aluguel', payment: 'pix',
    dueDay: 5, alertLead: 1, startMonth: '2026-12', status: 'active',
    endedFromMonth: null, skippedMonths: ['2027-01'], createdAt: 1000, updatedAt: 1000,
  };
  assert.equal(M.parseBackup(wrap({ recurrences: [validRule] })).ok, true);
  assert.equal(M.parseBackup(wrap({ recurrences: [{ ...validRule, status: 'paused', endedFromMonth: '2027-02' }] })).backup.recurrences[0].status, 'active');
  assert.deepEqual(M.parseBackup(wrap({ recurrences: [{ ...validRule, skippedMonths: ['lixo', '2027-02', '2027-02', '2027-01'] }] })).backup.recurrences[0].skippedMonths, ['2027-01', '2027-02']);
  assert.deepEqual(M.parseBackup(wrap({ recurrences: [{ ...validRule, status: 'ended', endedFromMonth: '2027-02' }] })).backup.recurrences[0].endedFromMonth, '2027-02');
  assert.equal(M.parseBackup(wrap({ recurrences: [{ ...validRule, payment: 'dinheiro' }] })).backup.recurrences[0].payment, 'pix');
  assert.equal(M.parseBackup(wrap({ recurrences: [{ ...validRule, category: 'alimentacao' }] })).ok, false);

  for (const [label, rule] of [
    ['sem id', { ...validRule, id: undefined }],
    ['valor zero', { ...validRule, amount: 0 }],
    ['categoria diária', { ...validRule, category: 'alimentacao' }],
    ['pagamento inválido', { ...validRule, payment: 'cheque' }],
    ['descrição não textual', { ...validRule, description: 10 }],
    ['startMonth inválido', { ...validRule, startMonth: '2026-13' }],
    ['dueDay inválido', { ...validRule, dueDay: 40 }],
    ['alertLead inválido', { ...validRule, alertLead: 2 }],
    ['não objeto', 'texto'],
  ]) {
    const result = M.parseBackup(wrap({ recurrences: [rule] }));
    assert.equal(result.ok, false, `esperava falha: ${label}`);
    assert.equal(result.error, 'A recorrência 1 do backup está inválida.');
  }
  assert.equal(M.parseBackup(wrap({ recurrences: [validRule, { ...validRule, amount: 1 }] })).error, 'O backup tem recorrências repetidas.');
  assert.equal(M.parseBackup(wrap({ recurrences: 'nada' })).error, 'As recorrências do backup estão em formato inválido.');
  assert.equal(M.parseBackup(wrap({ recurrences: new Array(M.MAX_RECURRENCES + 1).fill(validRule) })).error, 'O backup tem recorrências demais para ser importado.');

  const validTemplate = {
    id: 't1', name: 'Café', amount: 800, category: 'alimentacao', payment: 'pix', description: 'Padaria',
  };
  assert.equal(M.parseBackup(wrap({ quickTemplates: [validTemplate] })).ok, true);
  assert.equal(M.parseBackup(wrap({ quickTemplates: [{ ...validTemplate, payment: 'boleto' }] })).backup.quickTemplates[0].payment, 'pix');
  assert.equal(M.parseBackup(wrap({ quickTemplates: [{ ...validTemplate, name: '  ' }] })).error, 'O atalho 1 do backup está inválido.');
  assert.equal(M.parseBackup(wrap({ quickTemplates: [{ ...validTemplate, category: 'luz' }] })).error, 'O atalho 1 do backup está inválido.');
  assert.equal(M.parseBackup(wrap({ quickTemplates: [{ ...validTemplate, amount: 0 }] })).error, 'O atalho 1 do backup está inválido.');
  assert.equal(M.parseBackup(wrap({ quickTemplates: [{ ...validTemplate, description: 10 }] })).error, 'O atalho 1 do backup está inválido.');
  assert.equal(M.parseBackup(wrap({ quickTemplates: [{ ...validTemplate, description: 'x'.repeat(81) }] })).error, 'O atalho 1 do backup está inválido.');
  assert.equal(M.parseBackup(wrap({ quickTemplates: [validTemplate, { ...validTemplate, name: 'Outro' }] })).error, 'O backup tem atalhos repetidos.');
  assert.equal(M.parseBackup(wrap({ quickTemplates: 'nada' })).error, 'Os atalhos do backup estão em formato inválido.');
  assert.equal(M.parseBackup(wrap({ quickTemplates: new Array(M.MAX_QUICK_TEMPLATES + 1).fill(validTemplate) })).error, 'O backup tem atalhos demais para ser importado.');

  for (const badIncomes of ['5000', [], 10, true]) {
    const result = M.parseBackup(wrap({ incomes: badIncomes }));
    assert.equal(result.ok, false);
    assert.equal(result.error, 'A renda mensal do backup está inválida.');
  }
  assert.deepEqual(M.parseBackup(wrap({ incomes: { '2026-12': 500000, '2026-11': 0, '2026-10': 'x', '2026-13': 5 } })).backup.incomes, { '2026-12': 500000 });
  assert.equal(M.parseBackup(wrap({ incomes: null })).backup.incomes && Object.keys(M.parseBackup(wrap({ incomes: null })).backup.incomes).length, 0);
});

test('normalizeStoredState preserva schema 2 e converte estado v1 salvo', () => {
  const state = fullState();
  const restored = M.normalizeStoredState(JSON.parse(JSON.stringify(state)), 0);
  assert.deepEqual(restored, state);

  // Estado v1 salvo (sem campos novos) ganha padrões e pagamentos migrados.
  const legacy = {
    schemaVersion: 1,
    entries: [
      {
        id: 'm1', type: 'mensal', amount: 14990, category: 'luz', description: 'Luz',
        payment: 'boleto', month: '2026-12', status: 'pago', createdAt: 1000, updatedAt: 1000,
      },
      {
        id: 'd1', type: 'diario', amount: 1000, category: 'lazer', description: '',
        payment: 'dinheiro', date: '2026-12-22', createdAt: 1000, updatedAt: 1000,
      },
    ],
    settings: { theme: 'dark', monthlyGoal: 100000, welcomeSeen: true, installGuideSeen: true, createdAt: 777 },
  };
  const converted = M.normalizeStoredState(legacy, 0);
  assert.equal(converted.schemaVersion, 2);
  assert.deepEqual(converted.recurrences, []);
  assert.deepEqual(converted.incomes, {});
  assert.deepEqual(converted.quickTemplates, []);
  assert.equal(converted.entries[0].payment, 'pix');
  assert.equal(converted.entries[0].dueDay, null);
  assert.equal(converted.entries[0].alertLead, 1);
  assert.equal(converted.entries[1].payment, 'pix');
  assert.equal(converted.settings.dueAlertsEnabled, true);
  assert.equal(converted.settings.theme, 'dark');
  assert.equal(converted.settings.monthlyGoal, 100000);
  assert.equal(converted.settings.welcomeSeen, true);
});

test('normalizeStoredState descarta recorrências, atalhos e rendas inválidas', () => {
  const rule = {
    id: 'r1', amount: 10000, category: 'luz', description: '', payment: 'boleto',
    dueDay: 10, alertLead: 3, startMonth: '2026-12', status: 'active',
    endedFromMonth: null, skippedMonths: ['2027-01'], createdAt: 1000, updatedAt: 1000,
  };
  const template = { id: 't1', name: 'Café', amount: 800, category: 'alimentacao', payment: 'credito', description: '' };
  const cleaned = M.normalizeStoredState({
    entries: [],
    recurrences: [rule, { ...rule, id: 'r2', amount: -1 }, { ...rule }, 'lixo'],
    quickTemplates: [template, { ...template, id: 't2', category: 'luz' }, template],
    incomes: { '2026-12': 100000, '2026-11': -1, '2026-13': 5, '2026-10': 'x' },
    settings: { dueAlertsEnabled: false, lastBackupAt: 50 },
  }, 0);
  assert.deepEqual(cleaned.recurrences.map((item) => item.id), ['r1']);
  assert.equal(cleaned.recurrences[0].payment, 'pix');
  assert.deepEqual(cleaned.recurrences[0].skippedMonths, ['2027-01']);
  assert.deepEqual(cleaned.quickTemplates.map((item) => item.id), ['t1']);
  assert.deepEqual(cleaned.incomes, { '2026-12': 100000 });
  assert.equal(cleaned.settings.dueAlertsEnabled, false);
  assert.equal(cleaned.settings.lastBackupAt, 50);
});

test('stateFromBackup e buildBackup não compartilham referências e dueAlertsEnabled default é true', () => {
  const backup = {
    app: M.APP_ID, schemaVersion: 2, exportedAt: null,
    entries: [{ id: 'd1', type: 'diario', amount: 100, category: 'lazer', description: '', payment: 'pix', date: '2026-12-01', createdAt: 1, updatedAt: 1 }],
    recurrences: [{
      id: 'r1', amount: 100, category: 'luz', description: '', payment: 'pix', dueDay: null, alertLead: 1,
      startMonth: '2026-12', status: 'active', endedFromMonth: null, skippedMonths: ['2027-01'], createdAt: 1, updatedAt: 1,
    }],
    incomes: { '2026-12': 1000 },
    quickTemplates: [{ id: 't1', name: 'Café', amount: 100, category: 'alimentacao', payment: 'pix', description: '' }],
    settings: { theme: 'light', monthlyGoal: null },
  };
  const next = M.stateFromBackup(backup, undefined, 50);
  assert.equal(next.settings.dueAlertsEnabled, true);
  assert.equal(next.schemaVersion, M.SCHEMA_VERSION);
  backup.entries[0].amount = 999;
  backup.recurrences[0].skippedMonths.push('2027-02');
  backup.incomes['2026-12'] = 999;
  backup.quickTemplates[0].name = 'Outro';
  assert.equal(next.entries[0].amount, 100);
  assert.deepEqual(next.recurrences[0].skippedMonths, ['2027-01']);
  assert.equal(next.incomes['2026-12'], 1000);
  assert.equal(next.quickTemplates[0].name, 'Café');
});
