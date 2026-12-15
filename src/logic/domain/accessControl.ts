import type { UserRecord } from '../../types/folio';

/**
 * LAYER 2 (LOGIC / DOMAIN) — ACCESS CONTROL POLICIES
 *
 * Pure role-gating and local-first vault ownership rules.
 * Zero React, zero DOM, zero transport dependencies.
 */

export function canUserAccessEditor(
  currentUser: UserRecord | null,
  offlineModeActive: boolean
): boolean {
  return Boolean(
    offlineModeActive ||
      (currentUser && (currentUser.role === 'ADMIN' || currentUser.role === 'EDITOR'))
  );
}

export function canUserAccessAdmin(currentUser: UserRecord | null): boolean {
  return Boolean(currentUser && currentUser.role === 'ADMIN');
}

export function resolveEffectiveEditorUser(params: {
  currentUser: UserRecord | null;
  offlineModeActive: boolean;
  visitorCookieHash?: string | null;
  buildLocalVaultOwner: (visitorHash: string) => UserRecord;
}): UserRecord | null {
  const { currentUser, offlineModeActive, visitorCookieHash, buildLocalVaultOwner } = params;
  if (offlineModeActive && (!currentUser || currentUser.role === 'READER')) {
    return buildLocalVaultOwner(visitorCookieHash || 'fl_local_offline');
  }
  return currentUser;
}

export function resolvePostAuthRedirect(
  user: UserRecord,
  requestedPathname?: string,
  requestedSearch?: string
): string {
  if (user.role === 'READER') return '/posts';
  if (requestedPathname && requestedPathname.startsWith('/editor')) {
    return requestedSearch ? `${requestedPathname}?${requestedSearch}` : requestedPathname;
  }
  if (requestedPathname && requestedPathname.startsWith('/admin')) {
    return user.role === 'ADMIN' ? '/admin/users' : '/editor';
  }
  return user.role === 'ADMIN' ? '/admin/users' : '/editor';
}
