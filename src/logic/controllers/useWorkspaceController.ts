import { useState, useEffect, useCallback, useMemo } from 'react';
import type { ArchitectureContainer } from '../../architecture/ports';
import { defaultArchitecture } from '../../architecture/repositories';
import type {
  FieldDefinition,
  PostRecord,
  TagRecord,
  UserRecord,
  VisitorPreferences,
  VisitorProfile,
} from '../../types/folio';
import {
  canUserAccessAdmin,
  canUserAccessEditor,
  resolveEffectiveEditorUser,
  resolvePostAuthRedirect,
} from '../domain/accessControl';
import {
  parseRouteSnapshot,
  resolveActiveRoute,
  type ActiveRouteDescriptor,
  type ParsedRoute,
} from '../domain/routing';
import {
  normalizeThemeMode,
  resolveEffectiveDarkMode,
  toggleThemeModeBinary,
  type ThemeMode,
} from '../domain/theme';
import { matchGlobalShortcut } from '../../lib/keyboardShortcuts';
import {
  collectReferencedReaderPostIds,
  createWorkspaceService,
} from '../services/workspaceService';

export type HistoryDrawerTab = 'history' | 'read-later' | 'notes' | 'liked' | 'preferences';

export interface WorkspaceControllerState {
  route: ParsedRoute;
  activeRoute: ActiveRouteDescriptor;
  authChecked: boolean;
  currentUser: UserRecord | null;
  effectiveEditorUser: UserRecord | null;
  canAccessEditor: boolean;
  canAccessAdmin: boolean;
  offlineModeActive: boolean;
  themeMode: ThemeMode;
  darkMode: boolean;
  visitorProfile: VisitorProfile | null;
  fieldDefinitions: FieldDefinition[];
  tags: TagRecord[];
  postsForReader: PostRecord[];
  pendingLikePost: PostRecord | null;
  pendingReadLaterPost: PostRecord | null;
  modals: {
    obsidianOpen: boolean;
    historyDrawerOpen: boolean;
    historyDrawerTab: HistoryDrawerTab;
    accountMergeOpen: boolean;
    tauriOpen: boolean;
    teamSyncOpen: boolean;
    shortcutsOpen: boolean;
    commandPaletteOpen: boolean;
    mobileMenuOpen: boolean;
  };
}

export interface WorkspaceControllerActions {
  navigate: (url: string) => void;
  openTag: (tagName: string, trackTelemetry?: boolean) => void;
  openPost: (postId: string, resume?: boolean) => void;
  openGlobalGraph: () => void;
  refreshWorkspace: () => Promise<void>;
  setThemeMode: (mode: ThemeMode) => void;
  toggleDarkMode: () => void;
  acceptCookieConsent: () => Promise<void>;
  updateVisitorPreferences: (prefs: Partial<VisitorPreferences>) => Promise<void>;
  toggleLikePost: (postId: string) => Promise<void>;
  toggleReadLaterPost: (postId: string) => Promise<void>;
  likeWithCookieOnly: (postId: string) => Promise<void>;
  readLaterWithCookieOnly: (postId: string) => Promise<void>;
  registerReaderAndMerge: (payload: {
    username: string;
    displayName: string;
    password: string;
    pendingLikePostId?: string;
    pendingReadLaterPostId?: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  loginReaderAndMerge: (payload: {
    username: string;
    password: string;
    pendingLikePostId?: string;
    pendingReadLaterPostId?: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  completeStaffLogin: (user: UserRecord, targetUrl?: string) => Promise<void>;
  completeTeamSyncLogin: (user: UserRecord) => Promise<void>;
  createReaderNote: (postId: string, selectedText: string, noteText: string) => Promise<void>;
  updateReaderNote: (noteId: string, noteText: string) => Promise<void>;
  deleteReaderNote: (noteId: string) => Promise<void>;
  recordReadingProgress: (
    postId: string,
    dwellSecondsDelta: number,
    scrollPct: number,
    incrementView?: boolean
  ) => Promise<void>;
  resetVisitorProfile: () => Promise<void>;
  logout: () => Promise<void>;
  createNewPost: () => Promise<void>;
  deletePost: (postId: string) => Promise<boolean>;
  submitPostForReview: (postId: string) => Promise<boolean>;
  setObsidianModalOpen: (open: boolean) => void;
  openHistoryDrawer: (tab?: HistoryDrawerTab) => void;
  closeHistoryDrawer: () => void;
  openAccountMergeModal: () => void;
  closeAccountMergeModal: () => void;
  setTauriModalOpen: (open: boolean) => void;
  setTeamSyncModalOpen: (open: boolean) => void;
  setShortcutsModalOpen: (open: boolean) => void;
  setCommandPaletteOpen: (open: boolean) => void;
  setMobileMenuOpen: (open: boolean) => void;
}

export interface WorkspaceController {
  state: WorkspaceControllerState;
  actions: WorkspaceControllerActions;
}

/**
 * LAYER 2 (LOGIC / CONTROLLERS) — HEADLESS WORKSPACE VIEWMODEL
 *
 * Encapsulates all application state, lifecycle effects, global keyboard
 * intents, and action handlers with zero JSX or styling dependencies.
 * Swapping the UI layer only requires rendering against `WorkspaceController`.
 */
export function useWorkspaceController(
  arch: ArchitectureContainer = defaultArchitecture
): WorkspaceController {
  const service = useMemo(() => createWorkspaceService(arch), [arch]);

  const [route, setRoute] = useState<ParsedRoute>(() =>
    parseRouteSnapshot(arch.router.getLocation())
  );
  const [currentUser, setCurrentUser] = useState<UserRecord | null>(null);
  const [authChecked, setAuthChecked] = useState<boolean>(false);

  const [readerPostCache, setReaderPostCache] = useState<Record<string, PostRecord>>({});
  const [fieldDefinitions, setFieldDefinitions] = useState<FieldDefinition[]>([]);
  const [tags, setTags] = useState<TagRecord[]>([]);
  const [themeMode, setThemeModeState] = useState<ThemeMode>(() =>
    normalizeThemeMode(arch.themeSurface.readThemeMode?.(), false)
  );
  const [systemPrefersDark, setSystemPrefersDark] = useState<boolean>(
    () => arch.themeSurface.getSystemPrefersDark?.() ?? false
  );
  const darkMode = useMemo(
    () => resolveEffectiveDarkMode(themeMode, systemPrefersDark),
    [themeMode, systemPrefersDark]
  );
  const [visitorProfile, setVisitorProfile] = useState<VisitorProfile | null>(null);
  const [offlineModeActive, setOfflineModeActive] = useState<boolean>(() =>
    arch.offlineRuntime.isOfflineActive()
  );

  // Modal & drawer state
  const [obsidianOpen, setObsidianOpen] = useState<boolean>(false);
  const [historyDrawerOpen, setHistoryDrawerOpen] = useState<boolean>(false);
  const [historyDrawerTab, setHistoryDrawerTab] = useState<HistoryDrawerTab>('history');
  const [accountMergeOpen, setAccountMergeOpen] = useState<boolean>(false);
  const [pendingLikePostId, setPendingLikePostId] = useState<string | null>(null);
  const [pendingReadLaterPostId, setPendingReadLaterPostId] = useState<string | null>(null);
  const [tauriOpen, setTauriOpen] = useState<boolean>(false);
  const [teamSyncOpen, setTeamSyncOpen] = useState<boolean>(false);
  const [shortcutsOpen, setShortcutsOpen] = useState<boolean>(false);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState<boolean>(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState<boolean>(false);

  const navigate = useCallback(
    (url: string) => {
      arch.router.push(url);
      setRoute(parseRouteSnapshot(arch.router.getLocation()));
    },
    [arch]
  );

  useEffect(() => {
    arch.auth.ensureVisitorCookieHash();
    return arch.router.subscribe((snapshot) => {
      setRoute(parseRouteSnapshot(snapshot));
    });
  }, [arch]);

  useEffect(() => {
    return arch.themeSurface.subscribeSystemTheme?.((prefersDark) => {
      setSystemPrefersDark(prefersDark);
    });
  }, [arch]);

  useEffect(() => {
    arch.themeSurface.applyDarkMode(darkMode);
  }, [arch, darkMode]);

  const applySnapshot = useCallback(
    (snapshot: Awaited<ReturnType<typeof service.loadWorkspaceSnapshot>>) => {
      setCurrentUser(snapshot.user);
      setFieldDefinitions(snapshot.fields);
      setTags(snapshot.tags);
      if (snapshot.visitorProfile) {
        setVisitorProfile(snapshot.visitorProfile);
      }
      const storedMode = arch.themeSurface.readThemeMode?.();
      if (!storedMode && snapshot.preferredDarkMode !== undefined) {
        setThemeModeState(snapshot.preferredDarkMode ? 'dark' : 'light');
      }
    },
    [arch]
  );

  const refreshWorkspace = useCallback(async () => {
    try {
      const snapshot = await service.loadWorkspaceSnapshot();
      applySnapshot(snapshot);
    } finally {
      setAuthChecked(true);
    }
  }, [service, applySnapshot]);

  useEffect(() => {
    void service
      .hydrateAndBootstrap()
      .then((snapshot) => {
        applySnapshot(snapshot);
      })
      .finally(() => {
        setAuthChecked(true);
      });
  }, [service, applySnapshot]);

  useEffect(() => {
    return arch.events.subscribe('folio-offline-mode-changed', () => {
      setOfflineModeActive(arch.offlineRuntime.isOfflineActive());
      void refreshWorkspace();
    });
  }, [arch, refreshWorkspace]);

  // Global keyboard-first navigation & shortcuts
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onGlobalKeyDown = (e: KeyboardEvent) => {
      const intent = matchGlobalShortcut(e);
      if (!intent) return;
      e.preventDefault();
      if (intent === 'OPEN_COMMAND_PALETTE') {
        setCommandPaletteOpen((open) => !open);
      } else if (intent === 'OPEN_HELP') {
        setShortcutsOpen((open) => !open);
      } else if (intent === 'NAV_POSTS') {
        navigate('/posts');
      } else if (intent === 'NAV_TAGS') {
        navigate('/tags');
      } else if (intent === 'NAV_EDITOR') {
        if (canUserAccessEditor(currentUser, offlineModeActive)) {
          navigate('/editor');
        }
      } else if (intent === 'TOGGLE_LIBRARY') {
        setHistoryDrawerOpen((open) => !open);
      } else if (intent === 'TOGGLE_THEME') {
        setThemeModeState((prev) => {
          const next = toggleThemeModeBinary(prev, systemPrefersDark);
          arch.themeSurface.writeThemeMode?.(next);
          return next;
        });
      }
    };
    window.addEventListener('keydown', onGlobalKeyDown);
    return () => window.removeEventListener('keydown', onGlobalKeyDown);
  }, [navigate, currentUser, offlineModeActive, systemPrefersDark, arch]);

  const ensureReaderPosts = useCallback(
    async (ids: string[]) => {
      const fetched = await service.fetchMissingReaderPosts(ids, readerPostCache);
      if (fetched.length === 0) return;
      setReaderPostCache((previous) => {
        const next = { ...previous };
        for (const post of fetched) next[post.id] = post;
        return next;
      });
    },
    [service, readerPostCache]
  );

  const postsForReader = useMemo(
    () => Object.values(readerPostCache),
    [readerPostCache]
  );

  useEffect(() => {
    if (!historyDrawerOpen) return;
    const ids = collectReferencedReaderPostIds(visitorProfile);
    if (ids.length > 0) void ensureReaderPosts(ids);
  }, [historyDrawerOpen, visitorProfile, ensureReaderPosts]);

  const acceptCookieConsent = useCallback(async () => {
    const profile = await service.acceptCookieConsent();
    if (profile) setVisitorProfile(profile);
  }, [service]);

  const updateVisitorPreferences = useCallback(
    async (prefs: Partial<VisitorPreferences>) => {
      const profile = await service.updateVisitorPreferences(prefs);
      if (profile) setVisitorProfile(profile);
    },
    [service]
  );

  const setThemeMode = useCallback(
    (mode: ThemeMode) => {
      setThemeModeState(mode);
      arch.themeSurface.writeThemeMode?.(mode);
      const effectiveDark = resolveEffectiveDarkMode(mode, systemPrefersDark);
      void updateVisitorPreferences({ darkMode: effectiveDark });
    },
    [arch, systemPrefersDark, updateVisitorPreferences]
  );

  const toggleDarkMode = useCallback(() => {
    const nextMode = toggleThemeModeBinary(themeMode, systemPrefersDark);
    setThemeMode(nextMode);
  }, [themeMode, systemPrefersDark, setThemeMode]);

  const likeWithCookieOnly = useCallback(
    async (postId: string) => {
      const profile = await service.toggleDirectLike(postId);
      if (profile) setVisitorProfile(profile);
    },
    [service]
  );

  const readLaterWithCookieOnly = useCallback(
    async (postId: string) => {
      const profile = await service.toggleDirectReadLater(postId);
      if (profile) setVisitorProfile(profile);
    },
    [service]
  );

  const toggleLikePost = useCallback(
    async (postId: string) => {
      if (!currentUser) {
        void ensureReaderPosts([postId]);
        setPendingLikePostId(postId);
        setPendingReadLaterPostId(null);
        setAccountMergeOpen(true);
        return;
      }
      await likeWithCookieOnly(postId);
    },
    [currentUser, ensureReaderPosts, likeWithCookieOnly]
  );

  const toggleReadLaterPost = useCallback(
    async (postId: string) => {
      await readLaterWithCookieOnly(postId);
    },
    [readLaterWithCookieOnly]
  );

  const registerReaderAndMerge = useCallback(
    async (payload: {
      username: string;
      displayName: string;
      password: string;
      pendingLikePostId?: string;
      pendingReadLaterPostId?: string;
    }) => {
      const outcome = await service.registerReaderAndMerge(payload);
      if (outcome.ok) {
        if (outcome.user) setCurrentUser(outcome.user);
        if (outcome.profile) setVisitorProfile(outcome.profile);
        setPendingLikePostId(null);
        setPendingReadLaterPostId(null);
      }
      return { ok: outcome.ok, error: outcome.error };
    },
    [service]
  );

  const loginReaderAndMerge = useCallback(
    async (payload: {
      username: string;
      password: string;
      pendingLikePostId?: string;
      pendingReadLaterPostId?: string;
    }) => {
      const outcome = await service.loginReaderAndMerge(payload);
      if (outcome.ok) {
        if (outcome.user) setCurrentUser(outcome.user);
        if (outcome.profile) setVisitorProfile(outcome.profile);
        setPendingLikePostId(null);
        setPendingReadLaterPostId(null);
      }
      return { ok: outcome.ok, error: outcome.error };
    },
    [service]
  );

  const completeStaffLogin = useCallback(
    async (user: UserRecord, targetUrl?: string) => {
      setCurrentUser(user);
      await refreshWorkspace();
      navigate(targetUrl || resolvePostAuthRedirect(user));
    },
    [refreshWorkspace, navigate]
  );

  const completeTeamSyncLogin = useCallback(
    async (user: UserRecord) => {
      setCurrentUser(user);
      setOfflineModeActive(false);
      await refreshWorkspace();
      navigate(resolvePostAuthRedirect(user));
    },
    [refreshWorkspace, navigate]
  );

  const createReaderNote = useCallback(
    async (postId: string, selectedText: string, noteText: string) => {
      const profile = await service.createReaderNote(postId, selectedText, noteText);
      if (profile) setVisitorProfile(profile);
    },
    [service]
  );

  const updateReaderNote = useCallback(
    async (noteId: string, noteText: string) => {
      const profile = await service.updateReaderNote(noteId, noteText);
      if (profile) setVisitorProfile(profile);
    },
    [service]
  );

  const deleteReaderNote = useCallback(
    async (noteId: string) => {
      const profile = await service.deleteReaderNote(noteId);
      if (profile) setVisitorProfile(profile);
    },
    [service]
  );

  const recordReadingProgress = useCallback(
    async (
      postId: string,
      dwellSecondsDelta: number,
      scrollPct: number,
      incrementView = false
    ) => {
      const profile = await service.recordReadingProgress(
        postId,
        dwellSecondsDelta,
        scrollPct,
        incrementView
      );
      if (profile) setVisitorProfile(profile);
    },
    [service]
  );

  const resetVisitorProfile = useCallback(async () => {
    const profile = await service.resetVisitorProfile();
    if (profile) setVisitorProfile(profile);
  }, [service]);

  const logout = useCallback(async () => {
    setCurrentUser(null);
    const snapshot = await service.logout();
    applySnapshot(snapshot);
    navigate('/posts');
  }, [service, applySnapshot, navigate]);

  const createNewPost = useCallback(async () => {
    const post = await service.createNewDraftPost();
    if (post) {
      navigate(`/editor?id=${post.id}`);
    }
  }, [service, navigate]);

  const deletePost = useCallback(
    (postId: string) => service.deletePost(postId),
    [service]
  );

  const submitPostForReview = useCallback(
    (postId: string) => service.submitPostForReview(postId),
    [service]
  );

  const openTag = useCallback(
    (tagName: string, trackTelemetry = true) => {
      if (trackTelemetry) {
        service.trackTagArticleView(tagName);
      }
      navigate(`/tags/${encodeURIComponent(tagName)}`);
    },
    [service, navigate]
  );

  const openPost = useCallback(
    (postId: string, resume = false) => {
      navigate(resume ? `/posts/${postId}?resume=1` : `/posts/${postId}`);
    },
    [navigate]
  );

  const openGlobalGraph = useCallback(() => {
    if (route.pathname !== '/posts') {
      navigate('/posts');
      setTimeout(() => {
        arch.events.emit('folio-open-global-graph');
      }, 120);
    } else {
      arch.events.emit('folio-open-global-graph');
    }
  }, [route.pathname, navigate, arch]);

  const openHistoryDrawer = useCallback((tab?: HistoryDrawerTab) => {
    if (tab) setHistoryDrawerTab(tab);
    setHistoryDrawerOpen(true);
  }, []);

  const closeHistoryDrawer = useCallback(() => {
    setHistoryDrawerOpen(false);
  }, []);

  const openAccountMergeModal = useCallback(() => {
    setPendingLikePostId(null);
    setPendingReadLaterPostId(null);
    setAccountMergeOpen(true);
  }, []);

  const closeAccountMergeModal = useCallback(() => {
    setAccountMergeOpen(false);
    setPendingLikePostId(null);
    setPendingReadLaterPostId(null);
  }, []);

  const activeRoute = useMemo(() => resolveActiveRoute(route), [route]);
  const canAccessEditor = canUserAccessEditor(currentUser, offlineModeActive);
  const canAccessAdmin = canUserAccessAdmin(currentUser);
  const effectiveEditorUser = useMemo(
    () =>
      resolveEffectiveEditorUser({
        currentUser,
        offlineModeActive,
        visitorCookieHash: visitorProfile?.cookieHash,
        buildLocalVaultOwner: arch.offlineRuntime.getLocalVaultOwner,
      }),
    [currentUser, offlineModeActive, visitorProfile?.cookieHash, arch]
  );

  const pendingLikePost = pendingLikePostId ? readerPostCache[pendingLikePostId] || null : null;
  const pendingReadLaterPost = pendingReadLaterPostId
    ? readerPostCache[pendingReadLaterPostId] || null
    : null;

  return {
    state: {
      route,
      activeRoute,
      authChecked,
      currentUser,
      effectiveEditorUser,
      canAccessEditor,
      canAccessAdmin,
      offlineModeActive,
      themeMode,
      darkMode,
      visitorProfile,
      fieldDefinitions,
      tags,
      postsForReader,
      pendingLikePost,
      pendingReadLaterPost,
      modals: {
        obsidianOpen,
        historyDrawerOpen,
        historyDrawerTab,
        accountMergeOpen,
        tauriOpen,
        teamSyncOpen,
        shortcutsOpen,
        commandPaletteOpen,
        mobileMenuOpen,
      },
    },
    actions: {
      navigate,
      openTag,
      openPost,
      openGlobalGraph,
      refreshWorkspace,
      setThemeMode,
      toggleDarkMode,
      acceptCookieConsent,
      updateVisitorPreferences,
      toggleLikePost,
      toggleReadLaterPost,
      likeWithCookieOnly,
      readLaterWithCookieOnly,
      registerReaderAndMerge,
      loginReaderAndMerge,
      completeStaffLogin,
      completeTeamSyncLogin,
      createReaderNote,
      updateReaderNote,
      deleteReaderNote,
      recordReadingProgress,
      resetVisitorProfile,
      logout,
      createNewPost,
      deletePost,
      submitPostForReview,
      setObsidianModalOpen: setObsidianOpen,
      openHistoryDrawer,
      closeHistoryDrawer,
      openAccountMergeModal,
      closeAccountMergeModal,
      setTauriModalOpen: setTauriOpen,
      setTeamSyncModalOpen: setTeamSyncOpen,
      setShortcutsModalOpen: setShortcutsOpen,
      setCommandPaletteOpen,
      setMobileMenuOpen,
    },
  };
}
