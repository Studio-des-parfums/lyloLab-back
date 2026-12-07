import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearSdpSessionCache, resolveSdpSession } from './sdp-session.js';

function respond(status: number, body: unknown = {}) {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

describe('resolveSdpSession', () => {
  const previousUrl = process.env.SDP_API_URL;
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    process.env.SDP_API_URL = 'sdp.example.com/api/';
    clearSdpSessionCache();
    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    process.env.SDP_API_URL = previousUrl;
  });

  it('accepts a known SDP user with access to lylo-lab', async () => {
    fetchMock
      .mockResolvedValueOnce(respond(200, { email: 'A@Sdp.fr', first_name: 'Ada', last_name: 'L', role_name: 'admin' }))
      .mockResolvedValueOnce(respond(200, [{ slug: 'sdp-core' }, { slug: 'lylo-lab' }]));
    await expect(resolveSdpSession('t1')).resolves.toEqual({
      status: 'ok',
      identity: { email: 'a@sdp.fr', name: 'Ada L', isAdmin: true },
    });
    expect(fetchMock.mock.calls[0][0]).toBe('https://sdp.example.com/api/users/me');
    expect(fetchMock.mock.calls[1][0]).toBe('https://sdp.example.com/api/projects');
  });

  it('refuses a user without access to the project', async () => {
    fetchMock.mockResolvedValueOnce(respond(200, { email: 'b@sdp.fr' })).mockResolvedValueOnce(respond(200, [{ slug: 'sdp-core' }]));
    await expect(resolveSdpSession('t2')).resolves.toEqual({ status: 'forbidden' });
  });

  it('treats a token SDP rejects as invalid', async () => {
    fetchMock.mockResolvedValueOnce(respond(401));
    await expect(resolveSdpSession('t3')).resolves.toEqual({ status: 'invalid' });
  });

  it('caches the answer for a minute', async () => {
    fetchMock.mockResolvedValueOnce(respond(401));
    await resolveSdpSession('t4', 0);
    await resolveSdpSession('t4', 59_000);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('throws when SDP is down, so nothing is cached', async () => {
    fetchMock.mockResolvedValueOnce(respond(502));
    await expect(resolveSdpSession('t5')).rejects.toThrow();
  });
});
