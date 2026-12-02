import { describe, expect, it } from 'vitest';
import { parseSignatureHeader, signPluggyPayload, verifyPluggySignature } from './webhook';

const secret = 'whsec_' + 'ab'.repeat(32);
const body = '{"event":"item/updated","eventId":"e1","itemId":"i1"}';
const now = 1_795_000_000;

describe('assinatura do webhook da Pluggy', () => {
  it('aceita assinatura válida no formato t=,v1=', async () => {
    const v1 = await signPluggyPayload(secret, now, body);
    expect(await verifyPluggySignature(body, `t=${now},v1=${v1}`, secret, now + 10)).toBe(true);
  });

  it('recusa corpo alterado', async () => {
    const v1 = await signPluggyPayload(secret, now, body);
    expect(await verifyPluggySignature(body + ' ', `t=${now},v1=${v1}`, secret, now)).toBe(false);
  });

  it('recusa aviso com mais de 5 minutos', async () => {
    const v1 = await signPluggyPayload(secret, now, body);
    expect(await verifyPluggySignature(body, `t=${now},v1=${v1}`, secret, now + 301)).toBe(false);
  });

  it('recusa sem cabeçalho, sem segredo ou com formato antigo', async () => {
    const v1 = await signPluggyPayload(secret, now, body);
    expect(await verifyPluggySignature(body, undefined, secret, now)).toBe(false);
    expect(await verifyPluggySignature(body, `t=${now},v1=${v1}`, undefined, now)).toBe(false);
    expect(await verifyPluggySignature(body, v1, secret, now)).toBe(false);
  });

  it('lê o cabeçalho com espaços', () => {
    expect(parseSignatureHeader(' t=10 , v1=ABC ')).toEqual({ t: 10, v1: ['abc'] });
  });
});
