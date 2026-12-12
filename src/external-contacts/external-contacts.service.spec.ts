import { ConflictException, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { describe, expect, it, vi } from 'vitest';
import { ExternalContactsService } from './external-contacts.service.js';

function setup() {
  const prisma = {
    externalContact: {
      findMany: vi.fn(async () => []),
      findFirst: vi.fn(async (): Promise<{ id: string } | null> => ({ id: 'c1' })),
      create: vi.fn(async ({ data }: { data: unknown }) => data),
      update: vi.fn(async ({ data }: { data: unknown }) => data),
      delete: vi.fn(async () => ({})),
    },
  };
  return { prisma, service: new ExternalContactsService(prisma as never) };
}

describe('ExternalContactsService', () => {
  it('lists only the contacts of the person', async () => {
    const { prisma, service } = setup();
    await service.list('u1');
    expect(prisma.externalContact.findMany.mock.calls[0]).toMatchObject([{ where: { userId: 'u1' } }]);
  });

  it('stores the address trimmed and lower-cased, an empty name as null', async () => {
    const { prisma, service } = setup();
    await service.create('u1', { email: ' Jean@Client.FR ', name: '  ' });
    expect(prisma.externalContact.create.mock.calls[0]).toMatchObject([{ data: { userId: 'u1', email: 'jean@client.fr', name: null } }]);
  });

  it("refuses to touch someone else's contact", async () => {
    const { prisma, service } = setup();
    prisma.externalContact.findFirst.mockResolvedValueOnce(null);
    await expect(service.remove('u2', 'c1')).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.externalContact.findFirst.mock.calls[0]).toMatchObject([{ where: { id: 'c1', userId: 'u2' } }]);
    expect(prisma.externalContact.delete).not.toHaveBeenCalled();
  });

  it('reports an address already in the directory', async () => {
    const { prisma, service } = setup();
    prisma.externalContact.create.mockRejectedValueOnce(
      new Prisma.PrismaClientKnownRequestError('dup', { code: 'P2002', clientVersion: 'x' }),
    );
    await expect(service.create('u1', { email: 'a@b.fr' })).rejects.toBeInstanceOf(ConflictException);
  });
});
