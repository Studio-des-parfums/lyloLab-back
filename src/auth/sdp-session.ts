// Les comptes viennent de SDP : le jeton envoyé par le dashboard est un jeton de session SDP.
// On le fait valider par le back SDP, qui dit aussi si l'utilisateur a accès au projet lylo-lab.

const PROJECT_SLUG = 'lylo-lab';
const CACHE_TTL_MS = 60_000;
const MAX_CACHE_ENTRIES = 1000;

export interface SdpIdentity {
  email: string;
  name: string;
  isAdmin: boolean;
}

/** identity : connu de SDP ; allowed : a accès au projet lylo-lab. */
export type SdpSession =
  | { status: 'ok'; identity: SdpIdentity }
  | { status: 'forbidden' }
  | { status: 'invalid' };

function sdpApiUrl(): string {
  const raw = process.env.SDP_API_URL?.trim();
  if (!raw) throw new Error('SDP_API_URL manquant dans backend/.env (URL du back SDP).');
  const withProtocol = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
  return withProtocol.replace(/\/+$/, '').replace(/\/api$/i, '');
}

/** Échoue au démarrage plutôt qu'à la première requête. */
export function assertAuthConfigured(): void {
  sdpApiUrl();
}

const cache = new Map<string, { expires: number; session: SdpSession }>();

async function fetchSession(token: string): Promise<SdpSession> {
  const base = sdpApiUrl();
  const headers = { Authorization: `Bearer ${token}` };

  const meRes = await fetch(`${base}/api/users/me`, { headers });
  if (meRes.status === 401 || meRes.status === 404) return { status: 'invalid' };
  if (!meRes.ok) throw new Error(`Back SDP indisponible (${meRes.status})`);
  const me = (await meRes.json()) as {
    email?: string;
    first_name?: string;
    last_name?: string;
    role_name?: string;
  };
  if (!me.email) return { status: 'invalid' };

  // Liste des projets accessibles (même règle que hasProjectAccess côté SDP), plus légère
  // que /projects/:slug qui charge aussi métriques et graphiques du tableau de bord.
  const accessRes = await fetch(`${base}/api/projects`, { headers });
  if (!accessRes.ok) throw new Error(`Back SDP indisponible (${accessRes.status})`);
  const projects = (await accessRes.json()) as { slug?: string }[];
  if (!Array.isArray(projects) || !projects.some((p) => p.slug === PROJECT_SLUG)) {
    return { status: 'forbidden' };
  }

  const name = [me.first_name, me.last_name].filter(Boolean).join(' ').trim() || me.email;
  return {
    status: 'ok',
    identity: { email: me.email.trim().toLowerCase(), name, isAdmin: me.role_name === 'admin' },
  };
}

/** Valide un jeton SDP ; le résultat est gardé une minute pour ne pas solliciter SDP à chaque requête. */
export async function resolveSdpSession(token: string, now = Date.now()): Promise<SdpSession> {
  const hit = cache.get(token);
  if (hit && hit.expires > now) return hit.session;

  const session = await fetchSession(token);
  if (cache.size >= MAX_CACHE_ENTRIES) {
    for (const [key, entry] of cache) if (entry.expires <= now) cache.delete(key);
    if (cache.size >= MAX_CACHE_ENTRIES) cache.clear();
  }
  cache.set(token, { expires: now + CACHE_TTL_MS, session });
  return session;
}

export function clearSdpSessionCache(): void {
  cache.clear();
}
