import { describe, expect, it } from 'vitest';
import { merchantKey } from './merchant';

describe('chave do estabelecimento', () => {
  it('ignora números, parcelas e cidade', () => {
    expect(merchantKey('PG *IFOOD DL 1029')).toBe('PG IFOOD DL');
    expect(merchantKey('PG *IFOOD DL 2211')).toBe('PG IFOOD DL');
    expect(merchantKey('RD SAUDE ONLI PARC 01/02 SAO PAULO   BR')).toBe(merchantKey('RD SAUDE ONLI PARC 02/02 SAO PAULO   BR'));
    expect(merchantKey('APPLE.COM/BILL         SAO PAULO     BRA')).toBe('APPLE COM BILL');
    expect(merchantKey('ALIEXPRESSSAO PAULOBRA')).toBe('ALIEXPRESS');
  });

  it('prefixo curto não junta lojas diferentes', () => {
    expect(merchantKey('EC     *MP*QRMCDONALDSOSASCO')).not.toBe(merchantKey('EC     *MP*MELIMAISOSASCOBRA'));
  });

  it('lojas diferentes têm chaves diferentes', () => {
    expect(merchantKey('Uber UBER *TRIP HELP.USAO PA')).not.toBe(merchantKey('IFD*SENDAS DISTRIBUIDOUBERLA'));
  });

  it('acentos não atrapalham', () => {
    expect(merchantKey('Padaria São João')).toBe(merchantKey('PADARIA SAO JOAO'));
  });
});
