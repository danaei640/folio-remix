/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useWorkspaceController } from './logic/controllers/useWorkspaceController';
import { AppShell } from './ui/AppShell';

/**
 * COMPOSITION ROOT
 *
 * Connects Layer 2 (Headless Workspace Logic Controller) to Layer 3 (UI Shell).
 * Swapping the UI layer only requires changing the component rendered below.
 */
export default function App() {
  const workspace = useWorkspaceController();
  return <AppShell workspace={workspace} />;
}
