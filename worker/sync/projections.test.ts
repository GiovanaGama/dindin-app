import { describe, expect, it } from 'vitest';
import { planParcel, projectInstallments, type Plan, type TrackedGroup } from './projections';

const g = (o: Partial<TrackedGroup>): TrackedGroup => ({
  cardId: 'itau',
  groupKey: 'AMAZON',
  numbers: [1, 2],
  lastNumber: 2,
  lastRef: '2026-12',
  total: 8,
  amountCents: 5421,
  description: 'AMAZON BR',
  nameUser: null,
  nameAi: null,
  purchaseDate: '2026-09-29',
  holder: 'me',
  cardLast4: '1111',
  categoryId: 'outros',
  categorySource: 'pluggy',
  pluggyCategoryId: null,
  ...o,
});

const view = (rows: ReturnType<typeof projectInstallments>) => rows.map((r) => `${r.n}/${r.total}@${r.ref}`);

describe('parcelas previstas', () => {
  it('continua depois da última parcela conhecida', () => {
    expect(view(projectInstallments([g({})], []))).toEqual([
      '3/8@2027-01',
      '4/8@2027-02',
      '5/8@2027-03',
      '6/8@2027-04',
      '7/8@2027-05',
      '8/8@2027-06',
    ]);
  });

  it('compra completa não gera nada', () => {
    expect(projectInstallments([g({ numbers: [1, 2, 3], lastNumber: 3, total: 3 })], [])).toEqual([]);
  });

  it('sua correção: 10 parcelas a partir de outubro preenche as que faltam, inclusive faturas passadas', () => {
    const fix: Plan = {
      id: 'f',
      cardId: 'itau',
      kind: 'fix',
      groupKey: 'AMAZON',
      name: 'Amazon',
      amountCents: 6000,
      total: 4,
      firstRef: '2026-10',
      purchaseDate: '2026-09-29',
      holder: 'me',
      categoryId: null,
    };
    // reais: 1 e 2 (em nov e dez pelo banco); faltam 3 e 4 → dez e jan pela correção
    expect(view(projectInstallments([g({})], [fix]))).toEqual(['3/4@2026-12', '4/4@2027-01']);
    expect(projectInstallments([g({})], [fix])[0]!.amountCents).toBe(6000);
  });

  it('parcelamento seu (que o banco não mostra) gera todas as parcelas', () => {
    const manual: Plan = {
      id: 'm1',
      cardId: 'itau',
      kind: 'manual',
      groupKey: null,
      name: 'Geladeira',
      amountCents: 35000,
      total: 3,
      firstRef: '2026-08',
      purchaseDate: '2026-07-15',
      holder: 'me',
      categoryId: 'moradia',
    };
    const rows = projectInstallments([], [manual]);
    expect(view(rows)).toEqual(['1/3@2026-08', '2/3@2026-09', '3/3@2026-10']);
    expect(rows[0]).toMatchObject({ id: 'plan:m1:1', groupKey: 'plan:m1', nameUser: 'Geladeira', categorySource: 'user' });
  });
  it('com o valor total, a 1ª parcela leva a diferença dos centavos', () => {
    const manual: Plan = {
      id: 'm2',
      cardId: 'itau',
      kind: 'manual',
      groupKey: null,
      name: 'Celular',
      amountCents: 33333,
      totalCents: 100000,
      total: 3,
      firstRef: '2027-01',
      purchaseDate: '2026-12-20',
      holder: 'me',
      categoryId: null,
    };
    const rows = projectInstallments([], [manual]);
    expect(rows.map((r) => r.amountCents)).toEqual([33334, 33333, 33333]);
    expect(rows.reduce((s, r) => s + r.amountCents, 0)).toBe(100000);
    expect(planParcel({ amountCents: 5000, totalCents: null, total: 4 }, 1)).toBe(5000);
  });
});
