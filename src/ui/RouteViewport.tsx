import React, { Suspense, lazy } from 'react';
import { Button } from '../components/ui/button';
import {
  GuestPostsIndexView,
  GuestPostDetailLoader,
} from '../components/GuestPublicationViews';
import { RouteTransitionContainer } from '../components/MotionPrimitives';
import type { WorkspaceController } from '../logic/controllers/useWorkspaceController';
import { resolvePostAuthRedirect } from '../logic/domain/accessControl';
import { t } from '../lib/i18n';

// Code-split secondary route views to keep initial reader load lean
const TagsDirectoryView = lazy(() =>
  import('../components/TagPagesViews').then((m) => ({ default: m.TagsDirectoryView }))
);
const TagSynthesizedArticleView = lazy(() =>
  import('../components/TagPagesViews').then((m) => ({ default: m.TagSynthesizedArticleView }))
);
const EditorDashboardView = lazy(() =>
  import('../components/EditorDashboardAndFiles').then((m) => ({ default: m.EditorDashboardView }))
);
const EditorFilesView = lazy(() =>
  import('../components/EditorDashboardAndFiles').then((m) => ({ default: m.EditorFilesView }))
);
const StaffPostEditorLoader = lazy(() =>
  import('../components/StaffPostEditorLoader').then((m) => ({ default: m.StaffPostEditorLoader }))
);
const AuthLoginView = lazy(() =>
  import('../components/AdminAndAuthViews').then((m) => ({ default: m.AuthLoginView }))
);
const AdminDashboardView = lazy(() =>
  import('../components/AdminAndAuthViews').then((m) => ({ default: m.AdminDashboardView }))
);

export interface RouteViewportProps {
  state: WorkspaceController['state'];
  actions: WorkspaceController['actions'];
}

/**
 * LAYER 3 (UI) — PURE ROUTE VIEWPORT RENDERER
 * Switches strictly on `state.activeRoute.kind` resolved by Layer 2 Logic.
 */
export const RouteViewport: React.FC<RouteViewportProps> = ({ state, actions }) => {
  const {
    route,
    activeRoute,
    authChecked,
    currentUser,
    effectiveEditorUser,
    canAccessEditor,
    offlineModeActive,
    visitorProfile,
    fieldDefinitions,
    tags,
  } = state;

  const renderActiveScreen = () => {
    if (!authChecked) {
      return (
        <div className="max-w-6xl mx-auto px-6 py-24 text-center text-sm text-[var(--text-muted)] font-sans-ui">
          {t('app.loading_archive')}
        </div>
      );
    }

    switch (activeRoute.kind) {
      case 'auth':
        return (
          <AuthLoginView
            onLoginSuccess={(user) => void actions.completeStaffLogin(user)}
            onOpenTeamSyncModal={() => actions.setTeamSyncModalOpen(true)}
          />
        );

      case 'editor_files':
      case 'editor_post':
      case 'editor_dashboard': {
        if (!effectiveEditorUser || effectiveEditorUser.role === 'READER') {
          return (
            <AuthLoginView
              onLoginSuccess={(user) =>
                void actions.completeStaffLogin(
                  user,
                  resolvePostAuthRedirect(user, route.pathname, route.searchParams.toString())
                )
              }
              onOpenTeamSyncModal={() => actions.setTeamSyncModalOpen(true)}
            />
          );
        }

        if (activeRoute.kind === 'editor_files') {
          return (
            <EditorFilesView
              onBackToEditor={() => actions.navigate('/editor')}
              onOpenPost={(postId) => actions.navigate(`/editor?id=${postId}`)}
            />
          );
        }

        if (activeRoute.kind === 'editor_post') {
          return (
            <StaffPostEditorLoader
              key={activeRoute.postId}
              postIdOrSlug={activeRoute.postId}
              fieldDefinitions={fieldDefinitions}
              availableTags={tags}
              currentUser={effectiveEditorUser}
              offlineModeActive={offlineModeActive}
              onBackToDashboard={() => actions.navigate('/editor')}
              onNavigatePost={(postId) => actions.openPost(postId)}
            />
          );
        }

        return (
          <EditorDashboardView
            fieldDefinitions={fieldDefinitions}
            currentUser={effectiveEditorUser}
            offlineModeActive={offlineModeActive}
            onOpenEditor={(postId) => actions.navigate(`/editor?id=${postId}`)}
            onPreviewPost={(postId) => actions.openPost(postId)}
            onCreateNewPost={() => void actions.createNewPost()}
            onOpenObsidianModal={() => actions.setObsidianModalOpen(true)}
            onOpenTeamSyncModal={() => actions.setTeamSyncModalOpen(true)}
            onSubmitPostForReview={actions.submitPostForReview}
            onDeletePost={actions.deletePost}
            onNavigateFiles={() => actions.navigate('/editor/files')}
          />
        );
      }

      case 'admin': {
        if (!currentUser) {
          return (
            <AuthLoginView
              onLoginSuccess={(user) =>
                void actions.completeStaffLogin(user, '/admin/users')
              }
              onOpenTeamSyncModal={() => actions.setTeamSyncModalOpen(true)}
            />
          );
        }

        if (currentUser.role !== 'ADMIN') {
          return (
            <div className="max-w-xl mx-auto px-6 py-20 text-center space-y-4 font-sans-ui">
              <h1 className="text-2xl font-serif-display font-semibold text-[var(--foreground)] dark:text-[var(--surface-container-lowest)]">
                {t('app.admin_required.title')}
              </h1>
              <p className="text-xs text-[var(--text-muted)] dark:text-[var(--text-secondary)] leading-relaxed">
                {t('app.admin_required.desc')}
              </p>
              <Button type="button" size="sm" onClick={() => actions.navigate('/editor')}>
                {t('app.admin_required.back')}
              </Button>
            </div>
          );
        }

        return (
          <AdminDashboardView
            currentUser={currentUser}
            fieldDefinitions={fieldDefinitions}
            tags={tags}
            onRefreshSchema={() => void actions.refreshWorkspace()}
            onOpenEditor={(postId) => actions.navigate(`/editor?id=${postId}`)}
            onPreviewPost={(postId) => actions.openPost(postId)}
          />
        );
      }

      case 'tag_detail':
        return (
          <TagSynthesizedArticleView
            key={activeRoute.tagName}
            tagNameOrSlug={activeRoute.tagName}
            isAdmin={currentUser?.role === 'ADMIN'}
            onBackToTags={() => actions.navigate('/tags')}
            onBackToPosts={() => actions.navigate('/posts')}
            onOpenPost={(postId) => actions.openPost(postId)}
            onOpenTag={(nextTagName) => actions.openTag(nextTagName, true)}
            onTagUpdated={() => void actions.refreshWorkspace()}
          />
        );

      case 'tags_directory':
        return (
          <TagsDirectoryView
            onOpenTag={(tagName) => actions.openTag(tagName, true)}
            onBackToPosts={() => actions.navigate('/posts')}
          />
        );

      case 'post_detail':
        return (
          <GuestPostDetailLoader
            key={activeRoute.postIdOrSlug}
            postIdOrSlug={activeRoute.postIdOrSlug}
            fieldDefinitions={fieldDefinitions}
            canEdit={canAccessEditor}
            visitorProfile={visitorProfile}
            autoResumeOnMount={activeRoute.autoResume}
            onToggleLikePost={(id) => void actions.toggleLikePost(id)}
            onToggleReadLaterPost={(id) => void actions.toggleReadLaterPost(id)}
            onCreateReaderNote={(postId, selectedText, noteText) =>
              void actions.createReaderNote(postId, selectedText, noteText)
            }
            onUpdateReaderNote={(noteId, noteText) =>
              void actions.updateReaderNote(noteId, noteText)
            }
            onDeleteReaderNote={(noteId) => void actions.deleteReaderNote(noteId)}
            onOpenNotesDrawer={() => actions.openHistoryDrawer('notes')}
            onRecordReadingProgress={(postId, dwell, pct, inc) =>
              void actions.recordReadingProgress(postId, dwell, pct, inc)
            }
            onUpdateVisitorPreferences={(prefs) =>
              void actions.updateVisitorPreferences(prefs)
            }
            onBack={() => actions.navigate('/posts')}
            onNavigatePost={(id) => actions.openPost(id)}
            onEditPost={(id) => actions.navigate(`/editor?id=${id}`)}
            onOpenTag={(tagName) => actions.openTag(tagName, true)}
          />
        );

      case 'posts_index':
      default:
        return (
          <GuestPostsIndexView
            fieldDefinitions={fieldDefinitions}
            tags={tags}
            visitorProfile={visitorProfile}
            onToggleLikePost={(id) => void actions.toggleLikePost(id)}
            onToggleReadLaterPost={(id) => void actions.toggleReadLaterPost(id)}
            onOpenHistoryDrawer={() => actions.openHistoryDrawer()}
            onOpenPost={(postId, resume) => actions.openPost(postId, resume)}
            onOpenTag={(tagName) => actions.openTag(tagName, true)}
            onOpenTagsDirectory={() => actions.navigate('/tags')}
          />
        );
    }
  };

  return (
    <main className="flex-1">
      <RouteTransitionContainer routeKey={route.transitionKey}>
        <Suspense
          fallback={
            <div className="max-w-6xl mx-auto px-6 py-16 text-center text-xs text-[var(--text-muted)] dark:text-[var(--text-secondary)] font-sans-ui">
              {t('common.loading')}
            </div>
          }
        >
          {renderActiveScreen()}
        </Suspense>
      </RouteTransitionContainer>
    </main>
  );
};
