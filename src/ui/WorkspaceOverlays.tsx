import React, { Suspense, lazy } from 'react';
import {
  PersistentCookieBanner,
  ReaderAccountMergeModal,
  ReaderHistoryDrawer,
} from '../components/CookieBannerAndHistoryDrawer';
import { useStickyModalMount } from '../components/MotionPrimitives';
import type { WorkspaceController } from '../logic/controllers/useWorkspaceController';

// Lazy-loaded heavy modals (mounted on first open and retained for Radix exit transitions)
const ObsidianImportModal = lazy(() =>
  import('../components/ObsidianImportModal').then((m) => ({ default: m.ObsidianImportModal }))
);
const TauriOfflineModal = lazy(() =>
  import('../components/TauriOfflineModal').then((m) => ({ default: m.TauriOfflineModal }))
);
const TeamServerSyncModal = lazy(() =>
  import('../components/TeamServerSyncModal').then((m) => ({ default: m.TeamServerSyncModal }))
);
const KeyboardShortcutsModal = lazy(() =>
  import('../components/KeyboardShortcutsModal').then((m) => ({
    default: m.KeyboardShortcutsModal,
  }))
);
const CommandPaletteModal = lazy(() =>
  import('../components/CommandPaletteModal').then((m) => ({ default: m.CommandPaletteModal }))
);

export interface WorkspaceOverlaysProps {
  state: WorkspaceController['state'];
  actions: WorkspaceController['actions'];
}

/**
 * LAYER 3 (UI) — PURE PRESENTATIONAL MODAL, BANNER & DRAWER HOST
 */
export const WorkspaceOverlays: React.FC<WorkspaceOverlaysProps> = ({ state, actions }) => {
  const {
    currentUser,
    canAccessEditor,
    canAccessAdmin,
    offlineModeActive,
    darkMode,
    visitorProfile,
    tags,
    postsForReader,
    pendingLikePost,
    pendingReadLaterPost,
    modals,
  } = state;

  const mountTauriModal = useStickyModalMount(modals.tauriOpen);
  const mountTeamSyncModal = useStickyModalMount(modals.teamSyncOpen);
  const mountObsidianModal = useStickyModalMount(modals.obsidianOpen);
  const mountShortcutsModal = useStickyModalMount(modals.shortcutsOpen);
  const mountCommandPaletteModal = useStickyModalMount(modals.commandPaletteOpen);

  return (
    <>
      <PersistentCookieBanner
        visitorProfile={visitorProfile}
        onAcceptConsent={() => void actions.acceptCookieConsent()}
        onOpenHistoryDrawer={() => actions.openHistoryDrawer()}
      />

      <ReaderHistoryDrawer
        isOpen={modals.historyDrawerOpen}
        initialTab={modals.historyDrawerTab}
        onClose={actions.closeHistoryDrawer}
        visitorProfile={visitorProfile}
        currentUser={currentUser}
        posts={postsForReader}
        darkMode={darkMode}
        onToggleDarkMode={actions.toggleDarkMode}
        onUpdatePreferences={(prefs) => void actions.updateVisitorPreferences(prefs)}
        onToggleLikePost={(id) => void actions.toggleLikePost(id)}
        onToggleReadLaterPost={(id) => void actions.toggleReadLaterPost(id)}
        onUpdateReaderNote={(id, text) => void actions.updateReaderNote(id, text)}
        onDeleteReaderNote={(id) => void actions.deleteReaderNote(id)}
        onOpenAccountMergeModal={actions.openAccountMergeModal}
        onResetProfile={() => void actions.resetVisitorProfile()}
        onAcceptConsent={() => void actions.acceptCookieConsent()}
        onOpenPost={(postId, resume) => actions.openPost(postId, resume)}
        onOpenTag={(tagName) => actions.openTag(tagName, false)}
      />

      <ReaderAccountMergeModal
        isOpen={modals.accountMergeOpen}
        onClose={actions.closeAccountMergeModal}
        visitorProfile={visitorProfile}
        pendingLikePost={pendingLikePost}
        pendingReadLaterPost={pendingReadLaterPost}
        onRegisterReaderAndMerge={actions.registerReaderAndMerge}
        onLoginReaderAndMerge={actions.loginReaderAndMerge}
        onLikeWithCookieOnly={(id) => void actions.likeWithCookieOnly(id)}
        onReadLaterWithCookieOnly={(id) => void actions.readLaterWithCookieOnly(id)}
      />

      {mountTauriModal && (
        <Suspense fallback={null}>
          <TauriOfflineModal
            isOpen={modals.tauriOpen}
            onClose={() => actions.setTauriModalOpen(false)}
            onVaultChanged={() => void actions.refreshWorkspace()}
            onOpenTeamSyncModal={() => actions.setTeamSyncModalOpen(true)}
          />
        </Suspense>
      )}

      {mountTeamSyncModal && (
        <Suspense fallback={null}>
          <TeamServerSyncModal
            isOpen={modals.teamSyncOpen}
            onClose={() => actions.setTeamSyncModalOpen(false)}
            currentUser={currentUser}
            offlineModeActive={offlineModeActive}
            onConnectedAndSynced={(user) => void actions.completeTeamSyncLogin(user)}
          />
        </Suspense>
      )}

      {mountObsidianModal && (
        <Suspense fallback={null}>
          <ObsidianImportModal
            isOpen={modals.obsidianOpen}
            onClose={() => actions.setObsidianModalOpen(false)}
            onImportComplete={(createdPost) => {
              actions.setObsidianModalOpen(false);
              actions.navigate(`/editor?id=${createdPost.id}`);
            }}
          />
        </Suspense>
      )}

      {mountShortcutsModal && (
        <Suspense fallback={null}>
          <KeyboardShortcutsModal
            isOpen={modals.shortcutsOpen}
            onClose={() => actions.setShortcutsModalOpen(false)}
          />
        </Suspense>
      )}

      {mountCommandPaletteModal && (
        <Suspense fallback={null}>
          <CommandPaletteModal
            isOpen={modals.commandPaletteOpen}
            onClose={() => actions.setCommandPaletteOpen(false)}
            tags={tags}
            canAccessEditor={canAccessEditor}
            canAccessAdmin={canAccessAdmin}
            offlineModeActive={offlineModeActive}
            darkMode={darkMode}
            onNavigate={actions.navigate}
            onCreateNewPost={() => void actions.createNewPost()}
            onOpenLibrary={() => actions.openHistoryDrawer()}
            onOpenGraph={actions.openGlobalGraph}
            onToggleDarkMode={actions.toggleDarkMode}
            onOpenShortcuts={() => actions.setShortcutsModalOpen(true)}
            onOpenDesktopModal={() => actions.setTauriModalOpen(true)}
            onOpenTeamSyncModal={() => actions.setTeamSyncModalOpen(true)}
          />
        </Suspense>
      )}
    </>
  );
};
