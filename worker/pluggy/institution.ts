/**
 * Nome do banco de uma conexão.
 *
 * No Meu Pluggy, `item.connector.name` é sempre "MeuPluggy". O banco de verdade
 * só aparece no nome das contas ("BANCO INTER", "Nu Pagamentos S.A.", "OUROCARD VISA GOLD"...).
 */
export type Institution = { name: string; slug: string };

const KNOWN: { re: RegExp; name: string; slug: string }[] = [
  { re: /\bnu ?bank\b|\bnu pagamentos\b/i, name: 'Nubank', slug: 'nubank' },
  { re: /\bita[uú]\b/i, name: 'Itaú', slug: 'itau' },
  { re: /\bbanco do brasil\b|\bourocard\b/i, name: 'Banco do Brasil', slug: 'bb' },
  { re: /\bmercado ?pago\b/i, name: 'Mercado Pago', slug: 'mercadopago' },
  { re: /\binter\b/i, name: 'Inter', slug: 'inter' },
];

export function slugify(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '');
}

export function institutionFrom(
  connectorName: string | undefined,
  accounts: readonly { name: string; type?: string }[],
): Institution {
  if (connectorName && !/^meu ?pluggy$/i.test(connectorName)) {
    const hit = KNOWN.find((k) => k.re.test(connectorName));
    return hit ? { name: hit.name, slug: hit.slug } : { name: connectorName, slug: slugify(connectorName) };
  }
  // Conta corrente primeiro: o nome do cartão às vezes é só o produto ("gold", "PLATINUM PRIME DUO").
  const ordered = [...accounts].sort((a, b) => Number(b.type === 'BANK') - Number(a.type === 'BANK'));
  for (const a of ordered) {
    const hit = KNOWN.find((k) => k.re.test(a.name));
    if (hit) return { name: hit.name, slug: hit.slug };
  }
  const first = ordered[0]?.name;
  return first ? { name: first, slug: slugify(first) } : { name: 'Banco', slug: 'banco' };
}
