import { createRemoteJWKSet, jwtVerify } from 'jose';
import type { MiddlewareHandler } from 'hono';
import type { AppContext } from '../env';

/**
 * Camada 2 do ADR-06: "conferir o crachá".
 * O Cloudflare Access já barrou quem não é você na portaria. Mesmo assim,
 * o Worker valida o token assinado que o Access envia em cada requisição,
 * para que um caminho por fora da portaria também seja barrado.
 */

const jwksCache = new Map<string, ReturnType<typeof createRemoteJWKSet>>();

function jwksFor(teamDomain: string) {
  let jwks = jwksCache.get(teamDomain);
  if (!jwks) {
    jwks = createRemoteJWKSet(new URL(`https://${teamDomain}/cdn-cgi/access/certs`));
    jwksCache.set(teamDomain, jwks);
  }
  return jwks;
}

export const requireAccess: MiddlewareHandler<AppContext> = async (c, next) => {
  const env = c.env;

  // Atalho SÓ para `npm run dev` na sua máquina. Em produção a variável não existe.
  if (env.DEV_BYPASS_ACCESS === 'true') {
    const host = new URL(c.req.url).hostname;
    if (host === 'localhost' || host === '127.0.0.1') {
      c.set('email', env.ALLOWED_EMAIL);
      return next();
    }
  }

  const token = c.req.header('Cf-Access-Jwt-Assertion');
  if (!token) return c.json({ error: 'acesso negado' }, 403);

  try {
    const { payload } = await jwtVerify(token, jwksFor(env.ACCESS_TEAM_DOMAIN), {
      issuer: `https://${env.ACCESS_TEAM_DOMAIN}`,
      audience: env.ACCESS_AUD,
    });
    const email = typeof payload.email === 'string' ? payload.email.toLowerCase() : '';
    if (email !== env.ALLOWED_EMAIL.toLowerCase()) return c.json({ error: 'acesso negado' }, 403);
    c.set('email', email);
    return next();
  } catch {
    return c.json({ error: 'acesso negado' }, 403);
  }
};
