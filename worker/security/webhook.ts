/**
 * Camada 3 do ADR-06: a rota de webhook fica FORA da portaria do Access
 * (a Pluggy não faz login), então ela exige a assinatura da Pluggy.
 *
 * Formato confirmado em docs.pluggy.ai (Webhook security, nov/2026):
 *   X-Pluggy-Signature: t=<unix em segundos>,v1=<hex minúsculo>
 *   v1 = HMAC-SHA256( chave = segredo inteiro com o prefixo "whsec_",
 *                     mensagem = `${t}.${corpo bruto}` )
 * Rejeitar se `t` estiver a mais de 5 minutos do relógio (evita repetição de avisos antigos).
 *
 * Mesmo com assinatura válida, o conteúdo do aviso NUNCA é confiável:
 * ele só dispara uma nova leitura na API da Pluggy.
 */

const enc = new TextEncoder();
const TOLERANCE_SECONDS = 5 * 60;

function toHex(buf: ArrayBuffer): string {
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Comparação em tempo constante, para não vazar a assinatura por tempo de resposta. */
function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** Lê "t=...,v1=..." (aceita vários v1, caso a Pluggy mande mais de um). */
export function parseSignatureHeader(header: string): { t: number; v1: string[] } | null {
  let t: number | undefined;
  const v1: string[] = [];
  for (const part of header.split(',')) {
    const [k, ...rest] = part.trim().split('=');
    const v = rest.join('=').trim();
    if (k === 't') t = Number(v);
    else if (k === 'v1' && v) v1.push(v.toLowerCase());
  }
  if (t === undefined || !Number.isFinite(t) || v1.length === 0) return null;
  return { t, v1 };
}

export async function signPluggyPayload(secret: string, t: number, rawBody: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, [
    'sign',
  ]);
  return toHex(await crypto.subtle.sign('HMAC', key, enc.encode(`${t}.${rawBody}`)));
}

export async function verifyPluggySignature(
  rawBody: string,
  header: string | undefined,
  secret: string | undefined,
  nowSeconds = Math.floor(Date.now() / 1000),
): Promise<boolean> {
  if (!header || !secret) return false;
  const parsed = parseSignatureHeader(header);
  if (!parsed) return false;
  if (Math.abs(nowSeconds - parsed.t) > TOLERANCE_SECONDS) return false;
  const expected = await signPluggyPayload(secret, parsed.t, rawBody);
  return parsed.v1.some((sig) => safeEqual(expected, sig));
}
