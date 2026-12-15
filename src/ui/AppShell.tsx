import React from 'react';
import { DirectionProvider } from '@radix-ui/react-direction';
import { TooltipProvider } from '../components/ui/tooltip';
import { EditorialFooter } from '../components/EditorialFooter';
import type { WorkspaceController } from '../logic/controllers/useWorkspaceController';
import { HeaderBar } from './HeaderBar';
import { MobileNavSheet } from './MobileNavSheet';
import { RouteViewport } from './RouteViewport';
import { WorkspaceOverlays } from './WorkspaceOverlays';

export interface AppShellProps {
  workspace: WorkspaceController;
}

/**
 * LAYER 3 (UI) — ROOT APPLICATION SHELL
 *
 * Pure presentational frame consuming the headless `WorkspaceController`
 * from Layer 2 Logic. Replacing or restyling this shell has zero effect on
 * Architecture (Layer 1) or Logic (Layer 2).
 */
export const AppShell: React.FC<AppShellProps> = ({ workspace }) => {
  const { state, actions } = workspace;

  return (
    <DirectionProvider dir="rtl">
      <TooltipProvider delayDuration={250}>
        <div
          className="min-h-screen flex flex-col bg-background text-foreground transition-colors"
          dir="rtl"
        >
          <HeaderBar state={state} actions={actions} />

          <RouteViewport state={state} actions={actions} />

          <EditorialFooter
            navigate={actions.navigate}
            onOpenHistoryDrawer={(tab) => actions.openHistoryDrawer(tab)}
            onOpenTauriModal={() => actions.setTauriModalOpen(true)}
            onOpenTeamSyncModal={() => actions.setTeamSyncModalOpen(true)}
            onOpenAccountModal={actions.openAccountMergeModal}
            onResetProfile={() => void actions.resetVisitorProfile()}
            currentUser={state.currentUser}
            canAccessEditor={state.canAccessEditor}
            canAccessAdmin={state.canAccessAdmin}
            offlineModeActive={state.offlineModeActive}
            darkMode={state.darkMode}
            onToggleDarkMode={actions.toggleDarkMode}
            visitorProfile={state.visitorProfile}
          />

          <WorkspaceOverlays state={state} actions={actions} />

          <MobileNavSheet state={state} actions={actions} />
        </div>
      </TooltipProvider>
    </DirectionProvider>
  );
};
