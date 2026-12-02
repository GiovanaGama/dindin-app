import { describe, expect, it } from 'vitest';
import { ddmm, monthName, monthShort, prettyName, weekdayDdmm } from './display';

describe('textos da tela', () => {
  it('nome legível da descrição do banco', () => {
    expect(prettyName('RD SAUDE ONLI PARC 01/02 SAO PAULO   BR')).toBe('Rd Saude Onli');
    expect(prettyName('Uber UBER *TRIP HELP.USAO PA')).toBe('Uber UBER *TRIP HELP.USAO PA');
    expect(prettyName('PAGTO DEBITO AUTOMATICO')).toBe('Pagto Debito Automatico');
    expect(prettyName('APPLE.COM/BILL         SAO PAULO     BRA')).toBe('Apple.com/Bill');
    expect(prettyName('COBASISAO PAULOBRA')).toBe('Cobasi');
    expect(prettyName('EC     *MP*QRMCDONALDSOSASCO')).toBe('Ec *mp*qrmcdonalds');
    expect(prettyName('RD SAUDE ONLINESAO01/06')).toBe('Rd Saude Online');
    expect(prettyName('IFD*SENDAS DISTRIBUIDOUBERLA')).toBe('Ifd*sendas Distribuido');
  });

  it('meses e datas', () => {
    expect(monthName('2026-12')).toBe('dezembro');
    expect(monthName('2027-01', true)).toBe('janeiro 2027');
    expect(monthShort('2026-03')).toBe('Mar');
    expect(ddmm('2026-12-07')).toBe('07/12');
    expect(weekdayDdmm('2026-12-07')).toBe('seg 07/12');
  });
});
