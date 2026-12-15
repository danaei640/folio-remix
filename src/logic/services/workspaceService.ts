import type {
  ArchitectureContainer,
  LoginReaderInput,
  RegisterReaderInput,
} from '../../architecture/ports';
import type {
  FieldDefinition,
  PostRecord,
  TagRecord,
  UserRecord,
  VisitorPreferences,
  VisitorProfile,
} from '../../types/folio';
import { createDefaultMonographPayload } from '../domain/postFactory';
import { t } from '../../lib/i18n';

/**
 * LAYER 2 (LOGIC / SERVICES) — APPLICATION USE-CASE SERVICE
 *
 * Orchestrates workspace workflows exclusively via `ArchitectureContainer` ports.
 * Contains zero React hooks, zero JSX, and zero direct DOM/fetch calls so every
 * workflow can be tested headlessly and reused across any UI implementation.
 */

export interface WorkspaceBootstrapSnapshot {
  user: UserRecord | null;
  fields: FieldDefinition[];
  tags: TagRecord[];
  visitorProfile: VisitorProfile | null;
  preferredDarkMode?: boolean;
}

export interface AuthWorkflowOutcome {
  ok: boolean;
  error?: string;
  user?: UserRecord;
  profile?: VisitorProfile;
}

export function collectReferencedReaderPostIds(profile: VisitorProfile | null): string[] {
  if (!profile) return [];
  const ids = new Set<string>();
  for (const entry of profile.readingHistory || []) ids.add(entry.postId);
  for (const id of profile.readLaterPostIds || []) ids.add(id);
  for (const note of profile.notes || []) ids.add(note.postId);
  return Array.from(ids);
}

export function createWorkspaceService(arch: ArchitectureContainer) {
  return {
    async hydrateAndBootstrap(): Promise<WorkspaceBootstrapSnapshot> {
      try {
        await arch.offlineRuntime.hydrateFromHost();
      } catch {
        // Proceed even if host runtime hydration fails
      }
      return this.loadWorkspaceSnapshot();
    },

    async loadWorkspaceSnapshot(): Promise<WorkspaceBootstrapSnapshot> {
      const [session, schema, profile] = await Promise.all([
        arch.auth.getCurrentUser(),
        arch.posts.getSchema(),
        arch.visitor.getProfile(),
      ]);

      return {
        user: session.user,
        fields: schema.fields,
        tags: schema.tags,
        visitorProfile: profile,
        preferredDarkMode:
          profile?.preferences?.darkMode !== undefined
            ? Boolean(profile.preferences.darkMode)
            : undefined,
      };
    },

    async fetchMissingReaderPosts(
      ids: string[],
      cachedById: Record<string, PostRecord>
    ): Promise<PostRecord[]> {
      const missing = Array.from(new Set(ids.filter(Boolean))).filter(
        (id) => !cachedById[id]
      );
      if (missing.length === 0) return [];
      try {
        return await arch.posts.fetchSummaries(missing);
      } catch {
        return [];
      }
    },

    async registerReaderAndMerge(
      payload: RegisterReaderInput
    ): Promise<AuthWorkflowOutcome> {
      try {
        const result = await arch.auth.registerReaderAndMerge(payload);
        if (!result.ok) {
          return { ok: false, error: result.error || t('app.auth.error_register') };
        }
        if (result.token) {
          arch.auth.persistAuthToken(result.token);
        }
        if (result.mergedCookieHash) {
          arch.auth.persistVisitorCookieHash(result.mergedCookieHash);
        }
        return {
          ok: true,
          user: result.user,
          profile: result.profile,
        };
      } catch {
        return { ok: false, error: t('app.auth.error_server') };
      }
    },

    async loginReaderAndMerge(
      payload: LoginReaderInput
    ): Promise<AuthWorkflowOutcome> {
      try {
        const result = await arch.auth.loginReaderAndMerge(payload);
        if (!result.ok) {
          return { ok: false, error: result.error || t('app.auth.error_login') };
        }
        if (result.token) {
          arch.auth.persistAuthToken(result.token);
        }
        if (result.mergedCookieHash) {
          arch.auth.persistVisitorCookieHash(result.mergedCookieHash);
        }
        return {
          ok: true,
          user: result.user,
          profile: result.profile,
        };
      } catch {
        return { ok: false, error: t('app.auth.error_server') };
      }
    },

    async logout(): Promise<WorkspaceBootstrapSnapshot> {
      await arch.auth.logout();
      arch.auth.clearAuthToken();
      return this.loadWorkspaceSnapshot();
    },

    acceptCookieConsent(): Promise<VisitorProfile | null> {
      return arch.visitor.acceptConsent();
    },

    updateVisitorPreferences(
      prefs: Partial<VisitorPreferences>
    ): Promise<VisitorProfile | null> {
      return arch.visitor.updatePreferences(prefs);
    },

    toggleDirectLike(postId: string): Promise<VisitorProfile | null> {
      return arch.visitor.toggleLike(postId);
    },

    toggleDirectReadLater(postId: string): Promise<VisitorProfile | null> {
      return arch.visitor.toggleReadLater(postId);
    },

    createReaderNote(
      postId: string,
      selectedText: string,
      noteText: string
    ): Promise<VisitorProfile | null> {
      return arch.visitor.createNote(postId, selectedText, noteText);
    },

    updateReaderNote(
      noteId: string,
      noteText: string
    ): Promise<VisitorProfile | null> {
      return arch.visitor.updateNote(noteId, noteText);
    },

    deleteReaderNote(noteId: string): Promise<VisitorProfile | null> {
      return arch.visitor.deleteNote(noteId);
    },

    recordReadingProgress(
      postId: string,
      dwellSecondsDelta: number,
      scrollPct: number,
      incrementView = false
    ): Promise<VisitorProfile | null> {
      return arch.visitor.recordReadingProgress({
        postId,
        dwellSecondsDelta,
        scrollPct,
        incrementView,
      });
    },

    resetVisitorProfile(): Promise<VisitorProfile | null> {
      return arch.visitor.resetProfile();
    },

    async createNewDraftPost(now?: Date): Promise<PostRecord | null> {
      const payload = createDefaultMonographPayload(now);
      return arch.posts.createPost(payload);
    },

    deletePost(postId: string): Promise<boolean> {
      return arch.posts.deletePost(postId);
    },

    submitPostForReview(postId: string): Promise<boolean> {
      return arch.posts.submitPostForReview(postId);
    },

    trackTagArticleView(tagName: string): void {
      arch.telemetry.track({
        category: 'FEATURE_USE',
        action: 'tag_article_view',
        targetId: tagName,
        metadata: { tag: tagName },
      });
    },
  };
}

export type WorkspaceService = ReturnType<typeof createWorkspaceService>;
