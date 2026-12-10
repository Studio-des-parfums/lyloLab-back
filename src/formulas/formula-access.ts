import type { Prisma } from '@prisma/client';
import type { AuthUser as FullAuthUser } from '../auth/auth-user.js';

/** Ce qu'il faut savoir de l'utilisateur pour décider de l'accès. */
type AuthUser = Pick<FullAuthUser, 'id' | 'role' | 'teamId'>;

/**
 * Visibilité d'une lignée de formules :
 * - private    : le propriétaire seulement ;
 * - restricted : le propriétaire et les personnes à qui la lignée est partagée ;
 * - team       : tout le labo.
 * L'administrateur du labo voit et modifie toujours tout.
 */
export const VISIBILITIES = ['private', 'restricted', 'team'] as const;
export type FormulaVisibility = (typeof VISIBILITIES)[number];

export const isAdmin = (user: Pick<AuthUser, 'role'>) => user.role === 'admin';

/** Partage de la lignée avec cet utilisateur, que la formule soit la racine ou une version. */
const sharedWith = (userId: string, canEdit?: true): Prisma.FormulaWhereInput => {
  const share = { some: { userId, ...(canEdit ? { canEdit: true } : {}) } };
  return {
    visibility: 'restricted',
    OR: [{ rootFormulaId: null, shares: share }, { root: { shares: share } }],
  };
};

/** Formules que l'utilisateur peut voir (à combiner à toute requête sur les formules). */
export function visibleFormulaWhere(user: AuthUser): Prisma.FormulaWhereInput {
  if (isAdmin(user)) return { teamId: user.teamId };
  return {
    teamId: user.teamId,
    OR: [{ ownerId: user.id }, { visibility: 'team' }, sharedWith(user.id)],
  };
}

/** Formules que l'utilisateur peut modifier : propriétaire, équipe, ou partage en modification. */
export function editableFormulaWhere(user: AuthUser): Prisma.FormulaWhereInput {
  if (isAdmin(user)) return { teamId: user.teamId };
  return {
    teamId: user.teamId,
    OR: [{ ownerId: user.id }, { visibility: 'team' }, sharedWith(user.id, true)],
  };
}

/** Sections de la page Formulation. */
export type FormulaScope = 'mine' | 'shared' | 'team' | 'all';

/** Lignées que l'utilisateur a retirées de ses listes (« supprimer pour moi »). */
const notHiddenFor = (userId: string): Prisma.FormulaWhereInput => ({
  NOT: {
    OR: [
      { rootFormulaId: null, hiddenFor: { some: { userId } } },
      { root: { hiddenFor: { some: { userId } } } },
    ],
  },
});

export function scopeWhere(user: AuthUser, scope: FormulaScope): Prisma.FormulaWhereInput {
  // « Toutes » (administrateur) montre tout ; les autres sections respectent les retraits.
  if (scope === 'all') return visibleFormulaWhere(user);
  return { AND: [sectionWhere(user, scope), notHiddenFor(user.id)] };
}

function sectionWhere(user: AuthUser, scope: Exclude<FormulaScope, 'all'>): Prisma.FormulaWhereInput {
  switch (scope) {
    case 'mine':
      return { teamId: user.teamId, ownerId: user.id };
    case 'shared':
      return {
        teamId: user.teamId,
        AND: [{ OR: [{ ownerId: null }, { NOT: { ownerId: user.id } }] }, sharedWith(user.id)],
      };
    case 'team':
      return {
        teamId: user.teamId,
        visibility: 'team',
        OR: [{ ownerId: null }, { NOT: { ownerId: user.id } }],
      };
  }
}

/** Visibilité par défaut d'une nouvelle lignée : l'équipe pour un client, privée sinon. */
export const defaultVisibility = (projectId: string | null | undefined): FormulaVisibility =>
  projectId ? 'team' : 'private';
