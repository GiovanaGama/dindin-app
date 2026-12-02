import { describe, expect, it } from 'vitest';
import { assignReserves } from './reserves';

const reserves = [
  { id: 'areia', name: 'Areia dos gatos', monthly_cents: 12000, type: 'fixed' as const, link_kind: 'merchant' as const, link_value: 'COBASI' },
  { id: 'pets', name: 'Pets', monthly_cents: 20000, type: 'flexible' as const, link_kind: 'category' as const, link_value: 'pets' },
  { id: 'mercado', name: 'Mercado', monthly_cents: 80000, type: 'flexible' as const, link_kind: 'category' as const, link_value: 'mercado' },
  { id: 'remedio', name: 'Antidepressivo', monthly_cents: 9000, type: 'fixed' as const, link_kind: 'manual' as const, link_value: null },
];
const tx = (id: string, desc: string, cat: string | null, reserve: string | null = null) => ({
  id,
  description_bank: desc,
  category_id: cat,
  reserve_id: reserve,
  amount_cents: 1000,
});

describe('qual reserva cada compra desconta', () => {
  it('loja vale mais que categoria (Cobasi é Pets, mas vai para a areia)', () => {
    const m = assignReserves(reserves, [tx('a', 'COBASISAO PAULOBRA', 'pets'), tx('b', 'PETZ UBERLANDIA', 'pets')]);
    expect(m.get('a')).toBe('areia');
    expect(m.get('b')).toBe('pets');
  });

  it('a reserva escolhida na compra vale mais que tudo', () => {
    const m = assignReserves(reserves, [tx('c', 'DROGASIL', 'farmacia', 'remedio')]);
    expect(m.get('c')).toBe('remedio');
  });

  it('compra tirada das reservas não desconta de nenhuma', () => {
    const m = assignReserves(reserves, [tx('d', 'SUPERMERCADOS BH', 'mercado', 'none')]);
    expect(m.has('d')).toBe(false);
  });

  it('reserva manual só recebe o que você escolher', () => {
    const m = assignReserves(reserves, [tx('e', 'RD SAUDE ONLINE', 'farmacia')]);
    expect(m.has('e')).toBe(false);
  });
});
