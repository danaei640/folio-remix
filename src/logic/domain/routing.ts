import type { RouteLocationSnapshot } from '../../architecture/ports';
import { resolveRouteTransitionKey } from '../../lib/motion';

export { resolveRouteTransitionKey };

/**
 * LAYER 2 (LOGIC / DOMAIN) — ROUTE DESCRIPTOR RESOLUTION
 *
 * Translates raw pathname/search snapshots into strongly-typed route descriptors
 * so UI components never parse URLs or duplicate path-matching logic.
 */

export interface ParsedRoute {
  pathname: string;
  searchParams: URLSearchParams;
  transitionKey: string;
}

export type ActiveRouteDescriptor =
  | { kind: 'auth' }
  | { kind: 'editor_files' }
  | { kind: 'editor_post'; postId: string }
  | { kind: 'editor_dashboard' }
  | { kind: 'admin' }
  | { kind: 'tag_detail'; tagName: string }
  | { kind: 'tags_directory' }
  | { kind: 'post_detail'; postIdOrSlug: string; autoResume: boolean }
  | { kind: 'posts_index' };

export function parseRouteSnapshot(snapshot: RouteLocationSnapshot): ParsedRoute {
  const pathname = snapshot.pathname === '/' ? '/posts' : snapshot.pathname;
  const searchParams = new URLSearchParams(snapshot.search || '');
  return {
    pathname,
    searchParams,
    transitionKey: resolveRouteTransitionKey(pathname, searchParams.toString()),
  };
}

export function resolveActiveRoute(route: ParsedRoute): ActiveRouteDescriptor {
  if (route.pathname === '/auth') {
    return { kind: 'auth' };
  }

  if (route.pathname.startsWith('/editor')) {
    if (route.pathname === '/editor/files') {
      return { kind: 'editor_files' };
    }
    const editingPostId = route.searchParams.get('id');
    if (editingPostId) {
      return { kind: 'editor_post', postId: editingPostId };
    }
    return { kind: 'editor_dashboard' };
  }

  if (route.pathname.startsWith('/admin')) {
    return { kind: 'admin' };
  }

  if (route.pathname.startsWith('/tags/')) {
    const tagName = decodeURIComponent(route.pathname.replace('/tags/', ''));
    return { kind: 'tag_detail', tagName };
  }

  if (route.pathname === '/tags') {
    return { kind: 'tags_directory' };
  }

  if (route.pathname.startsWith('/posts/')) {
    const postIdOrSlug = decodeURIComponent(route.pathname.replace('/posts/', ''));
    return {
      kind: 'post_detail',
      postIdOrSlug,
      autoResume: route.searchParams.get('resume') === '1',
    };
  }

  return { kind: 'posts_index' };
}
