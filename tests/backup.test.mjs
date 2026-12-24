import test from 'node:test';
import assert from 'node:assert/strict';

import * as M from '../js/model.js';

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.parse('2026-12-23T12:00:00');

function sampleState() {
  let entries = [];
  entries = M.addEntry(entries, {
    type: 'mensal', amount: 14990, category: 'luz', payment: 'pix',
    description: 'Conta de luz', month: '2026-12', status: 'pago',
  }, { now: NOW - 10 * DAY, id: 'm1' }).entries;
  entries = M.addEntry(entries, {
    type: 'diario', amount: 3250, category: 'alimentacao', payment: 'debito',
    description: 'Mercado', date: '2026-12-22',
  }, { now: NOW - 2 * DAY, id: 'd1' }).entries;
  return {
    schemaVersion: M.SCHEMA_VERSION,
    entries,
    recurrences: [],
    incomes: {},
    quickTemplates: [],
    settings: {
      ...M.createDefaultSettings(NOW - 30 * DAY),
      theme: 'dark',
      monthlyGoal: 250000,
      welcomeSeen: true,
      installGuideSeen: true,
      lastBackupAt: NOW - 3 * DAY,
    },
  };
}

/* ------------------------------------------------------------------ */
/* Backup: exportar e validar                                          */
/* ------------------------------------------------------------------ */

test('buildBackup gera um instantâneo completo e válido', () => {
  const state = sampleState();
  const backup = M.buildBackup(state, NOW);

  assert.equal(backup.app, 'controle-de-gastos');
  assert.equal(backup.schemaVersion, 2);
  assert.equal(backup.exportedAt, new Date(NOW).toISOString());
  assert.equal(backup.data.entries.length, 2);
  assert.deepEqual(backup.data.recurrences, []);
  assert.deepEqual(backup.data.incomes, {});
  assert.deepEqual(backup.data.quickTemplates, []);
  assert.deepEqual(backup.data.entries.map((entry) => entry.id), ['m1', 'd1']);
  assert.deepEqual(backup.data.entries[0], {
    id: 'm1', type: 'mensal', amount: 14990, category: 'luz', description: 'Conta de luz',
    payment: 'pix', month: '2026-12', status: 'pago', dueDay: null, alertLead: 1,
    createdAt: NOW - 10 * DAY, updatedAt: NOW - 10 * DAY,
  });
  assert.deepEqual(backup.data.entries[1], {
    id: 'd1', type: 'diario', amount: 3250, category: 'alimentacao', description: 'Mercado',
    payment: 'debito', date: '2026-12-22',
    createdAt: NOW - 2 * DAY, updatedAt: NOW - 2 * DAY,
  });
  // Apenas preferências que fazem sentido levar para outro aparelho.
  assert.deepEqual(backup.data.settings, { theme: 'dark', monthlyGoal: 250000, dueAlertsEnabled: true });

  // Não compartilha referências com o estado vivo.
  backup.data.entries[0].amount = 1;
  assert.equal(state.entries[0].amount, 14990);
});

test('buildBackup normaliza preferências inválidas e descarta lançamentos corrompidos', () => {
  const state = sampleState();
  state.settings.theme = 'neon';
  state.settings.monthlyGoal = -10;
  state.entries.push({ id: 'quebrado', type: 'mensal', amount: -1 });

  const backup = M.buildBackup(state, NOW);
  assert.deepEqual(backup.data.settings, { theme: 'system', monthlyGoal: null, dueAlertsEnabled: true });
  assert.equal(backup.data.entries.length, 2);
  assert.equal(backup.data.entries.some((entry) => entry.id === 'quebrado'), false);
});

test('parseBackup aceita o próprio backup de volta (roundtrip por texto e por objeto)', () => {
  const state = sampleState();
  const backup = M.buildBackup(state, NOW);
  const text = JSON.stringify(backup, null, 2);

  const fromText = M.parseBackup(text);
  assert.equal(fromText.ok, true);
  assert.equal(fromText.error, undefined);
  assert.deepEqual(fromText.backup.entries, backup.data.entries);
  assert.deepEqual(fromText.backup.settings, { theme: 'dark', monthlyGoal: 250000, dueAlertsEnabled: true });
  assert.deepEqual(fromText.backup.recurrences, []);
  assert.deepEqual(fromText.backup.incomes, {});
  assert.deepEqual(fromText.backup.quickTemplates, []);
  assert.equal(fromText.backup.exportedAt, backup.exportedAt);
  assert.equal(fromText.backup.app, M.APP_ID);
  assert.equal(fromText.backup.schemaVersion, 2);

  const fromObject = M.parseBackup(backup);
  assert.equal(fromObject.ok, true);
  assert.deepEqual(fromObject.backup.entries, fromText.backup.entries);
});

test('parseBackup tolera campos opcionais e normaliza descrição', () => {
  const result = M.parseBackup({
    app: 'controle-de-gastos',
    schemaVersion: 1,
    data: {
      entries: [{
        id: 'x1', type: 'mensal', amount: 1000, category: 'luz', description: '  luz   da rua ',
        payment: 'pix', month: '2026-12', status: 'pendente', createdAt: 123,
      }],
      settings: { theme: 'inexistente' },
    },
  });
  assert.equal(result.ok, true);
  assert.equal(result.backup.exportedAt, null);
  assert.equal(result.backup.entries[0].description, 'luz da rua');
  assert.equal(result.backup.entries[0].updatedAt, 123);
  assert.equal(result.backup.entries[0].dueDay, null);
  assert.equal(result.backup.entries[0].alertLead, 1);
  assert.deepEqual(result.backup.settings, { theme: 'system', monthlyGoal: null, dueAlertsEnabled: true });
  assert.deepEqual(result.backup.recurrences, []);
  assert.deepEqual(result.backup.incomes, {});
  assert.deepEqual(result.backup.quickTemplates, []);

  // Sem o bloco "settings" também é aceito.
  const noSettings = M.parseBackup({
    app: 'controle-de-gastos', schemaVersion: 1, exportedAt: 'não é data', data: { entries: [] },
  });
  assert.equal(noSettings.ok, true);
  assert.equal(noSettings.backup.exportedAt, null);
  assert.deepEqual(noSettings.backup.settings, { theme: 'system', monthlyGoal: null, dueAlertsEnabled: true });
  assert.deepEqual(noSettings.backup.entries, []);
});

test('parseBackup rejeita arquivos que não são backups do app', () => {
  const cases = [
    [null, 'Este arquivo não é um backup do Controle de gastos.'],
    [undefined, 'Este arquivo não é um backup do Controle de gastos.'],
    ['{ não é json', 'O arquivo não é um JSON válido.'],
    ['[]', 'Este arquivo não é um backup do Controle de gastos.'],
    [42, 'Este arquivo não é um backup do Controle de gastos.'],
    [{ app: 'outro-app', schemaVersion: 1, data: { entries: [] } }, 'Este arquivo não é um backup do Controle de gastos.'],
    [{ schemaVersion: 1, data: { entries: [] } }, 'Este arquivo não é um backup do Controle de gastos.'],
    [{ app: 'controle-de-gastos', data: { entries: [] } }, 'O backup está sem uma versão válida.'],
    [{ app: 'controle-de-gastos', schemaVersion: 0, data: { entries: [] } }, 'O backup está sem uma versão válida.'],
    [{ app: 'controle-de-gastos', schemaVersion: '1', data: { entries: [] } }, 'O backup está sem uma versão válida.'],
    [{ app: 'controle-de-gastos', schemaVersion: 1.5, data: { entries: [] } }, 'O backup está sem uma versão válida.'],
    [{ app: 'controle-de-gastos', schemaVersion: 3, data: { entries: [] } }, 'Este backup foi criado por uma versão mais nova do app. Atualize o app antes de importar.'],
    [{ app: 'controle-de-gastos', schemaVersion: 1 }, 'O backup não tem uma lista de lançamentos.'],
    [{ app: 'controle-de-gastos', schemaVersion: 1, data: {} }, 'O backup não tem uma lista de lançamentos.'],
    [{ app: 'controle-de-gastos', schemaVersion: 1, data: { entries: {} } }, 'O backup não tem uma lista de lançamentos.'],
  ];
  for (const [input, message] of cases) {
    const result = M.parseBackup(input);
    assert.equal(result.ok, false, `esperava falha para ${JSON.stringify(input)}`);
    assert.equal(result.error, message);
    assert.equal(result.backup, undefined);
  }
});

test('parseBackup rejeita lançamentos inválidos e duplicados', () => {
  const validEntry = {
    id: 'ok', type: 'mensal', amount: 1000, category: 'luz', description: '',
    payment: 'pix', month: '2026-12', status: 'pendente', createdAt: 1000, updatedAt: 1000,
  };
  const wrap = (entries) => ({ app: 'controle-de-gastos', schemaVersion: 1, data: { entries } });

  const invalidEntries = [
    ['não é objeto', null],
    ['array', []],
    ['tipo inválido', { ...validEntry, type: 'anual' }],
    ['sem id', { ...validEntry, id: undefined }],
    ['id vazio', { ...validEntry, id: '   ' }],
    ['id numérico', { ...validEntry, id: 7 }],
    ['id longo demais', { ...validEntry, id: 'x'.repeat(121) }],
    ['valor zero', { ...validEntry, amount: 0 }],
    ['valor negativo', { ...validEntry, amount: -100 }],
    ['valor fracionado', { ...validEntry, amount: 10.5 }],
    ['valor acima do limite', { ...validEntry, amount: M.MAX_AMOUNT_CENTS + 1 }],
    ['valor como texto', { ...validEntry, amount: '1000' }],
    ['categoria desconhecida', { ...validEntry, category: 'cripto' }],
    ['categoria de diário em mensal', { ...validEntry, category: 'alimentacao' }],
    ['pagamento desconhecido', { ...validEntry, payment: 'cheque' }],
    ['descrição não textual', { ...validEntry, description: 10 }],
    ['mensal sem mês válido', { ...validEntry, month: '2026-13' }],
    ['mensal sem status', { ...validEntry, status: 'atrasado' }],
    ['diário com data inválida', { ...validEntry, type: 'diario', date: '2026-02-30', category: 'lazer' }],
    ['sem createdAt', { ...validEntry, createdAt: undefined }],
    ['createdAt zero', { ...validEntry, createdAt: 0 }],
  ];
  for (const [label, entry] of invalidEntries) {
    const result = M.parseBackup(wrap([entry]));
    assert.equal(result.ok, false, `esperava falha: ${label}`);
    assert.match(result.error, /lançamento 1 do backup está inválido/);
  }

  // Um inválido no meio invalida o backup inteiro (diferente do armazenamento local).
  const middle = M.parseBackup(wrap([validEntry, { ...validEntry, id: 'ruim', amount: 0 }]));
  assert.equal(middle.ok, false);
  assert.match(middle.error, /lançamento 2/);

  const duplicated = M.parseBackup(wrap([validEntry, { ...validEntry, amount: 2000 }]));
  assert.equal(duplicated.ok, false);
  assert.equal(duplicated.error, 'O backup tem lançamentos repetidos.');
});

test('parseBackup valida a meta mensal e limites de tamanho', () => {
  const base = (monthlyGoal) => ({
    app: 'controle-de-gastos', schemaVersion: 1,
    data: { entries: [], settings: { theme: 'light', monthlyGoal } },
  });
  assert.equal(M.parseBackup(base(null)).backup.settings.monthlyGoal, null);
  assert.equal(M.parseBackup(base(undefined)).backup.settings.monthlyGoal, null);
  assert.equal(M.parseBackup(base(50000)).backup.settings.monthlyGoal, 50000);
  assert.equal(M.parseBackup(base(M.MAX_AMOUNT_CENTS)).backup.settings.monthlyGoal, M.MAX_AMOUNT_CENTS);

  for (const bad of [0, -1, 10.5, '50000', true, M.MAX_AMOUNT_CENTS + 1]) {
    const result = M.parseBackup(base(bad));
    assert.equal(result.ok, false, `meta inválida aceita: ${String(bad)}`);
    assert.equal(result.error, 'A meta mensal do backup está inválida.');
  }

  const many = { app: 'controle-de-gastos', schemaVersion: 1, data: { entries: new Array(M.MAX_ENTRIES_PER_BACKUP + 1).fill(null) } };
  const tooMany = M.parseBackup(many);
  assert.equal(tooMany.ok, false);
  assert.equal(tooMany.error, 'O backup tem lançamentos demais para ser importado.');
});

/* ------------------------------------------------------------------ */
/* Importar: estado resultante                                         */
/* ------------------------------------------------------------------ */

test('stateFromBackup substitui os dados e preserva avisos do aparelho', () => {
  const original = sampleState();
  const backupState = {
    schemaVersion: M.SCHEMA_VERSION,
    entries: M.addEntry([], {
      type: 'diario', amount: 700, category: 'lazer', payment: 'dinheiro',
      description: 'Cinema', date: '2026-11-20',
    }, { now: 5000, id: 'novo' }).entries,
    settings: { theme: 'light', monthlyGoal: 80000, welcomeSeen: true, installGuideSeen: true },
  };
  const backup = M.buildBackup(backupState, NOW);
  const parsed = M.parseBackup(JSON.stringify(backup));
  assert.equal(parsed.ok, true);

  const current = { ...original, settings: { ...original.settings, welcomeSeen: true, installGuideSeen: false } };
  const next = M.stateFromBackup(parsed.backup, current, NOW + 123);

  assert.deepEqual(next.entries, backup.data.entries);
  assert.deepEqual(next.recurrences, []);
  assert.deepEqual(next.incomes, {});
  assert.deepEqual(next.quickTemplates, []);
  assert.equal(next.entries === parsed.backup.entries, false, 'entradas devem ser copiadas');
  assert.deepEqual(next.settings, {
    theme: 'light',
    monthlyGoal: 80000,
    dueAlertsEnabled: true,
    welcomeSeen: true,
    installGuideSeen: false,
    lastBackupAt: NOW + 123,
    backupSnoozedUntil: null,
    createdAt: original.settings.createdAt,
  });
  assert.equal(next.schemaVersion, M.SCHEMA_VERSION);

  // Sem estado atual (improvável, mas seguro): usa o momento da importação.
  const fresh = M.stateFromBackup(parsed.backup, undefined, NOW);
  assert.equal(fresh.settings.welcomeSeen, false);
  assert.equal(fresh.settings.installGuideSeen, false);
  assert.equal(fresh.settings.createdAt, NOW);
  assert.equal(fresh.settings.lastBackupAt, NOW);
});

/* ------------------------------------------------------------------ */
/* Lembrete de backup                                                  */
/* ------------------------------------------------------------------ */

test('backupReminderInfo: sem lançamentos não lembra', () => {
  const empty = M.createDefaultState(NOW);
  assert.deepEqual(M.backupReminderInfo(empty, NOW), { due: false, daysSince: 0, never: false, snoozed: false });
});

test('backupReminderInfo: nunca exportou, lembra após 14 dias do primeiro lançamento', () => {
  const state = M.createDefaultState(NOW - 40 * DAY);
  state.entries = M.addEntry([], {
    type: 'diario', amount: 1000, category: 'lazer', payment: 'pix',
    description: '', date: '2026-12-01',
  }, { now: NOW - 20 * DAY, id: 'd1' }).entries;

  const due = M.backupReminderInfo(state, NOW);
  assert.deepEqual(due, { due: true, daysSince: 20, never: true, snoozed: false });

  assert.equal(M.backupReminderInfo(state, NOW - 7 * DAY).due, false); // 13 dias
  assert.equal(M.backupReminderInfo(state, NOW - 7 * DAY).daysSince, 13);
  assert.equal(M.backupReminderInfo(state, NOW - 6 * DAY).due, true); // 14 dias exatos
  assert.equal(M.backupReminderInfo(state, NOW - 6 * DAY).daysSince, 14);
});

test('backupReminderInfo: usa o backup mais recente como referência', () => {
  const state = sampleState(); // último backup há 3 dias
  assert.deepEqual(M.backupReminderInfo(state, NOW), { due: false, daysSince: 3, never: false, snoozed: false });

  const later = NOW + 11 * DAY; // 14 dias desde o backup
  const due = M.backupReminderInfo(state, later);
  assert.equal(due.due, true);
  assert.equal(due.daysSince, 14);
  assert.equal(due.never, false);

  // O backup mais recente prevalece mesmo sendo posterior ao lançamento mais antigo.
  const backedUp = M.withBackupDone(state, NOW - 1 * DAY);
  assert.equal(M.backupReminderInfo(backedUp, NOW).due, false);
  assert.equal(M.backupReminderInfo(backedUp, NOW).daysSince, 1);
  assert.equal(M.backupReminderInfo(backedUp, NOW).never, false);
});

test('withBackupSnoozed adia o lembrete por 3 dias e não altera o estado original', () => {
  const state = sampleState(); // backup há 3 dias
  const dueAt = NOW + 11 * DAY; // 14 dias sem backup: devido

  const snoozed = M.withBackupSnoozed(state, dueAt);
  assert.equal(snoozed.settings.backupSnoozedUntil, dueAt + 3 * DAY);
  assert.equal(snoozed.settings.lastBackupAt, state.settings.lastBackupAt);
  assert.equal(state.settings.backupSnoozedUntil, null);

  const whileSnoozed = M.backupReminderInfo(snoozed, dueAt + 1 * DAY);
  assert.equal(whileSnoozed.due, false);
  assert.equal(whileSnoozed.snoozed, true);
  assert.equal(whileSnoozed.daysSince, 15);

  // No instante exato do fim do adiamento já volta a lembrar.
  const atEnd = M.backupReminderInfo(snoozed, dueAt + 3 * DAY);
  assert.equal(atEnd.snoozed, false);
  assert.equal(atEnd.due, true);

  // Adiamento não tem efeito quando o lembrete ainda não estava devido.
  const early = M.withBackupSnoozed(state, NOW);
  assert.equal(M.backupReminderInfo(early, NOW + 10 * DAY).due, false);

  // Dias customizados.
  const custom = M.withBackupSnoozed(state, dueAt, 10);
  assert.equal(custom.settings.backupSnoozedUntil, dueAt + 10 * DAY);
});

test('withBackupDone marca o backup e limpa o adiamento', () => {
  const state = sampleState();
  const snoozed = M.withBackupSnoozed(state, NOW + 11 * DAY);
  const done = M.withBackupDone(snoozed, NOW + 12 * DAY);

  assert.equal(done.settings.lastBackupAt, NOW + 12 * DAY);
  assert.equal(done.settings.backupSnoozedUntil, null);
  assert.equal(state.settings.lastBackupAt, NOW - 3 * DAY);
  assert.deepEqual(M.backupReminderInfo(done, NOW + 12 * DAY), { due: false, daysSince: 0, never: false, snoozed: false });
  assert.equal(M.backupReminderInfo(done, NOW + 26 * DAY + 1).due, true);
});

/* ------------------------------------------------------------------ */
/* Estado salvo no aparelho                                            */
/* ------------------------------------------------------------------ */

test('normalizeStoredState aceita estado válido e descarta entradas inválidas', () => {
  const state = sampleState();
  const restored = M.normalizeStoredState(JSON.parse(JSON.stringify(state)), NOW);
  assert.deepEqual(restored, state);

  const messy = {
    schemaVersion: 99,
    entries: [
      state.entries[0],
      { id: 'ruim', type: 'diario', amount: 0 },
      'texto',
      null,
      state.entries[1],
      { ...state.entries[0], amount: 999999 }, // id repetido: mantém o primeiro
    ],
    settings: {
      theme: 'neon', monthlyGoal: -50, welcomeSeen: 'sim', installGuideSeen: true,
      lastBackupAt: 'ontem', backupSnoozedUntil: 123, createdAt: 0,
    },
  };
  const cleaned = M.normalizeStoredState(messy, NOW);
  assert.equal(cleaned.schemaVersion, M.SCHEMA_VERSION);
  assert.deepEqual(cleaned.entries.map((entry) => entry.id), ['m1', 'd1']);
  assert.equal(cleaned.entries[0].amount, 14990);
  assert.deepEqual(cleaned.settings, {
    theme: 'system',
    monthlyGoal: null,
    dueAlertsEnabled: true,
    welcomeSeen: false,
    installGuideSeen: true,
    lastBackupAt: null,
    backupSnoozedUntil: 123,
    createdAt: NOW,
  });

  assert.equal(M.normalizeStoredState(null, NOW), null);
  assert.equal(M.normalizeStoredState([], NOW), null);
  assert.equal(M.normalizeStoredState({}, NOW), null);
  assert.equal(M.normalizeStoredState({ entries: 'nada' }, NOW), null);
  // Sem settings, usa os padrões.
  assert.deepEqual(M.normalizeStoredState({ entries: [] }, NOW).settings, M.createDefaultSettings(NOW));
  // Meta e backup válidos são preservados.
  const kept = M.normalizeStoredState({
    entries: [],
    settings: { theme: 'dark', monthlyGoal: 123456, welcomeSeen: true, lastBackupAt: 5000, createdAt: 100 },
  }, NOW);
  assert.equal(kept.settings.theme, 'dark');
  assert.equal(kept.settings.monthlyGoal, 123456);
  assert.equal(kept.settings.lastBackupAt, 5000);
  assert.equal(kept.settings.welcomeSeen, true);
  assert.equal(kept.settings.createdAt, 100);
});
