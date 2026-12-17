import React, { useEffect, useState, useRef } from 'react';
import {
  Laptop,
  Smartphone,
  Terminal,
  Download,
  Upload,
  Wifi,
  WifiOff,
  Check,
  Copy,
  FileCode,
  HardDrive,
  Layers,
  ShieldCheck,
  History,
  RotateCcw,
  Image as ImageIcon,
  Trash2,
  AlertTriangle,
} from 'lucide-react';
import {
  cacheAllReferencedMediaAssets,
  clearOfflineMediaCache,
  createManualOfflineVaultSnapshot,
  exportOfflineVaultJsonString,
  getOfflineVaultHealth,
  getOfflineVaultStats,
  importOfflineVaultJsonString,
  isOfflineLocalModeEnabled,
  isTauriDesktopOrMobile,
  restoreOfflineVaultSnapshot,
  setOfflineLocalModeEnabled,
} from '../lib/offlineEngine';
import type { VaultHealthReport } from '../lib/vaultDurability';
import { apiFetch, formatBytes, formatDateShort } from '../lib/utils';
import { t, toPersianDigits } from '../lib/i18n';
import { Button, buttonVariants } from './ui/button';
import { Badge } from './ui/badge';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from './ui/dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from './ui/tabs';

interface TauriPlatformItem {
  id: 'windows' | 'linux' | 'macos' | 'android';
  name: string;
  architectures: string[];
  bundles: string[];
  command: string;
  outputDir: string;
}

interface TauriBlueprintData {
  tauriVersion: string;
  identifier: string;
  productName: string;
  platforms: TauriPlatformItem[];
  files: Record<string, string>;
}

const DEFAULT_PLATFORMS: TauriPlatformItem[] = [
  {
    id: 'windows',
    name: 'Windows (10 / 11)',
    architectures: ['x86_64-pc-windows-msvc', 'aarch64-pc-windows-msvc'],
    bundles: ['.msi (Windows Installer)', '.exe (NSIS Setup)'],
    command: 'npm run tauri:build:windows',
    outputDir: 'src-tauri/target/release/bundle/msi/ & nsis/',
  },
  {
    id: 'linux',
    name: 'Linux (Ubuntu / Debian / Fedora / Arch)',
    architectures: ['x86_64-unknown-linux-gnu', 'aarch64-unknown-linux-gnu'],
    bundles: ['.deb (Debian/Ubuntu)', '.AppImage (Portable Linux)', '.rpm (Fedora/RHEL)'],
    command: 'npm run tauri:build:linux',
    outputDir: 'src-tauri/target/release/bundle/deb/ & appimage/',
  },
  {
    id: 'macos',
    name: 'macOS (Apple Silicon & Intel)',
    architectures: ['aarch64-apple-darwin', 'x86_64-apple-darwin', 'universal-apple-darwin'],
    bundles: ['.dmg (macOS Disk Image)', '.app (Application Bundle)'],
    command: 'npm run tauri:build:macos',
    outputDir: 'src-tauri/target/release/bundle/dmg/ & macos/',
  },
  {
    id: 'android',
    name: 'Android (Mobile & Tablet — API 24+)',
    architectures: ['aarch64-linux-android', 'armv7-linux-androideabi', 'x86_64-linux-android'],
    bundles: ['.apk (Universal Android Package)', '.aab (Play Store Bundle)'],
    command: 'npm run tauri:android:init && npm run tauri:build:android',
    outputDir: 'src-tauri/gen/android/app/build/outputs/apk/universal/release/',
  },
];

interface TauriOfflineModalProps {
  isOpen: boolean;
  onClose: () => void;
  onVaultChanged: () => void;
  onOpenTeamSyncModal?: () => void;
}

export const TauriOfflineModal: React.FC<TauriOfflineModalProps> = ({
  isOpen,
  onClose,
  onVaultChanged,
  onOpenTeamSyncModal,
}) => {
  const [activeTab, setActiveTab] = useState<'platforms' | 'offline-vault' | 'source-files'>(
    'platforms'
  );
  const [selectedPlatform, setSelectedPlatform] = useState<
    'windows' | 'linux' | 'macos' | 'android'
  >('windows');
  const [blueprint, setBlueprint] = useState<TauriBlueprintData | null>(null);
  const [selectedFileKey, setSelectedFileKey] = useState<string>('src-tauri/tauri.conf.json');
  const [offlineEnabled, setOfflineEnabled] = useState<boolean>(isOfflineLocalModeEnabled);
  const [vaultStats, setVaultStats] = useState(getOfflineVaultStats);
  const [vaultHealth, setVaultHealth] = useState<VaultHealthReport | null>(null);
  const [cachingMedia, setCachingMedia] = useState<boolean>(false);
  const [restoringSnapId, setRestoringSnapId] = useState<string | null>(null);
  const [copiedCmd, setCopiedCmd] = useState<string | null>(null);
  const [importStatus, setImportStatus] = useState<{ ok?: boolean; message?: string } | null>(
    null
  );
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const refreshVaultMetrics = () => {
    setVaultStats(getOfflineVaultStats());
    void getOfflineVaultHealth()
      .then((h) => setVaultHealth(h))
      .catch(() => {});
  };

  useEffect(() => {
    if (!isOpen) return;
    setOfflineEnabled(isOfflineLocalModeEnabled());
    refreshVaultMetrics();

    apiFetch('/api/tauri/blueprint')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d && d.platforms) {
          setBlueprint(d);
        }
      })
      .catch(() => {});
  }, [isOpen]);

  const platforms = blueprint?.platforms || DEFAULT_PLATFORMS;
  const activePlatformObj =
    platforms.find((p) => p.id === selectedPlatform) || platforms[0];
  const isNativeTauri = isTauriDesktopOrMobile();

  const handleToggleOfflineMode = (next: boolean) => {
    setOfflineLocalModeEnabled(next);
    setOfflineEnabled(next);
    setVaultStats(getOfflineVaultStats());
    onVaultChanged();
  };

  const handleCopy = (text: string, id: string) => {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedCmd(id);
    setTimeout(() => setCopiedCmd(null), 2000);
  };

  const handleDownloadBuildScript = (platform: TauriPlatformItem) => {
    const isWin = platform.id === 'windows';
    const ext = isWin ? 'ps1' : 'sh';
    const filename = `build-folio-${platform.id}.${ext}`;
    const scriptContent = isWin
      ? `# Folio Tauri v2 — Windows Installer Build Script (.msi & .exe)\nWrite-Host "Building Folio Offline Native App for Windows..." -ForegroundColor Cyan\nnpm install\n${platform.command}\nWrite-Host "Build complete! Installers ready at: ${platform.outputDir}" -ForegroundColor Green\n`
      : `#!/usr/bin/env bash\n# Folio Tauri v2 — ${platform.name} Build Script\nset -e\necho "Building Folio Offline Native App for ${platform.name}..."\nnpm install\n${platform.command}\necho "Build complete! Artifacts ready at: ${platform.outputDir}"\n`;

    const blob = new Blob([scriptContent], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleExportLocalVaultJson = () => {
    const jsonStr = exportOfflineVaultJsonString();
    const blob = new Blob([jsonStr], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `folio-offline-vault-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleImportVaultFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result || '');
      const result = importOfflineVaultJsonString(text);
      if (result.ok) {
        refreshVaultMetrics();
        setImportStatus({
          ok: true,
          message: t('tauri.import_success', { count: toPersianDigits(result.postsCount || 0) }),
        });
        onVaultChanged();
      } else {
        setImportStatus({
          ok: false,
          message: result.error || t('tauri.import_error'),
        });
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleCreateCheckpoint = () => {
    createManualOfflineVaultSnapshot(undefined, 'manual-checkpoint');
    refreshVaultMetrics();
    setImportStatus({
      ok: true,
      message: t('tauri.durability.integrity_ok'),
    });
  };

  const handleRestoreSnapshot = async (snapshotId: string) => {
    setRestoringSnapId(snapshotId);
    try {
      const res = await restoreOfflineVaultSnapshot(snapshotId);
      if (res.ok) {
        refreshVaultMetrics();
        setImportStatus({
          ok: true,
          message: t('tauri.durability.restored_ok', {
            count: toPersianDigits(res.postsCount || 0),
          }),
        });
        onVaultChanged();
      } else {
        setImportStatus({
          ok: false,
          message: res.error || t('tauri.import_error'),
        });
      }
    } finally {
      setRestoringSnapId(null);
    }
  };

  const handleCacheAllMedia = async () => {
    setCachingMedia(true);
    try {
      const res = await cacheAllReferencedMediaAssets();
      refreshVaultMetrics();
      setImportStatus({
        ok: true,
        message: t('tauri.media_cache.done', { cached: toPersianDigits(res.cachedCount) }),
      });
    } finally {
      setCachingMedia(false);
    }
  };

  const handleClearMediaCache = async () => {
    await clearOfflineMediaCache();
    refreshVaultMetrics();
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-4xl max-h-[90vh] flex flex-col p-0">
        <DialogHeader className="py-4 px-5 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl overflow-hidden shrink-0 shadow-xs border border-[var(--primary)]/20">
              <img src="/logo-gradient-bg.svg" alt="Folio App Icon" className="w-10 h-10 object-cover" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <DialogTitle className="text-base">{t('tauri.modal.title')}</DialogTitle>
                <Badge variant="default" className="font-mono text-[10px]" dir="ltr">
                  Tauri v2.12 + Rust
                </Badge>
                {isNativeTauri && (
                  <Badge variant="success" className="text-[10px]">
                    {t('tauri.native_active')}
                  </Badge>
                )}
              </div>
              <DialogDescription className="mt-0.5">
                {t('tauri.modal.subtitle')}
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        {/* Live Offline Mode Switch Bar */}
        <div className="px-5 sm:px-6 py-3 bg-surface/60 border-b border-border flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            {offlineEnabled || isNativeTauri ? (
              <div className="flex items-center gap-2 text-[var(--on-tertiary-container)] dark:text-[var(--tertiary)] text-xs font-semibold">
                <WifiOff className="w-4 h-4" />
                <span>{t('tauri.status.offline_active')}</span>
              </div>
            ) : (
              <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-400 text-xs font-medium">
                <Wifi className="w-4 h-4" />
                <span>{t('tauri.status.online_active')}</span>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {onOpenTeamSyncModal && (
              <Button
                type="button"
                variant="subtlePrimary"
                size="sm"
                onClick={() => {
                  onClose();
                  onOpenTeamSyncModal();
                }}
              >
                <Upload className="w-3.5 h-3.5" />
                <span>{t('tauri.connect_team_btn')}</span>
              </Button>
            )}

            <Button
              type="button"
              variant={offlineEnabled ? 'amber' : 'default'}
              size="sm"
              onClick={() => handleToggleOfflineMode(!offlineEnabled)}
            >
              {offlineEnabled ? (
                <>
                  <Wifi className="w-3.5 h-3.5" />
                  <span>{t('tauri.switch_to_online')}</span>
                </>
              ) : (
                <>
                  <WifiOff className="w-3.5 h-3.5" />
                  <span>{t('tauri.switch_to_offline')}</span>
                </>
              )}
            </Button>
          </div>
        </div>

        {/* Radix Tabs */}
        <Tabs
          value={activeTab}
          onValueChange={(val) =>
            setActiveTab(val as 'platforms' | 'offline-vault' | 'source-files')
          }
          className="flex-1 flex flex-col min-h-0"
        >
          <div className="px-5 sm:px-6 pt-3 pb-2.5 border-b border-border bg-background">
            <TabsList className="w-full sm:w-auto justify-start">
              <TabsTrigger value="platforms">
                <Laptop className="w-3.5 h-3.5" />
                <span>{t('tauri.tab.platforms')}</span>
              </TabsTrigger>
              <TabsTrigger value="offline-vault">
                <HardDrive className="w-3.5 h-3.5" />
                <span>
                  {t('tauri.tab.vault', { count: toPersianDigits(vaultStats.postsCount) })}
                </span>
              </TabsTrigger>
              <TabsTrigger value="source-files">
                <FileCode className="w-3.5 h-3.5" />
                <span>{t('tauri.tab.source_files')}</span>
              </TabsTrigger>
            </TabsList>
          </div>

          {/* Modal Body */}
          <div className="flex-1 overflow-y-auto p-5 sm:p-6">
            <TabsContent value="platforms" className="space-y-6 mt-0">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {platforms.map((p) => {
                  const isSelected = p.id === selectedPlatform;
                  const Icon = p.id === 'android' ? Smartphone : Laptop;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setSelectedPlatform(p.id)}
                      className={`text-right p-4 rounded-xl border transition-all flex flex-col justify-between gap-3 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                        isSelected
                          ? 'border-[var(--primary)] dark:border-[var(--primary)] bg-[var(--primary)]/5 dark:bg-[var(--primary)]/10 shadow-xs'
                          : 'border-border bg-surface/60 hover:border-[var(--text-muted)]'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <Icon
                          className={`w-5 h-5 ${
                            isSelected
                              ? 'text-[var(--primary)] dark:text-[var(--primary)]'
                              : 'text-muted-foreground'
                          }`}
                        />
                        <Badge variant="secondary" className="text-[10px] font-mono uppercase">
                          {p.id}
                        </Badge>
                      </div>
                      <div>
                        <div className="text-xs font-bold text-foreground" dir="ltr">
                          {p.name}
                        </div>
                        <div className="text-[11px] text-muted-foreground mt-1" dir="ltr">
                          {p.bundles.join(' • ')}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="rounded-xl border border-border bg-surface/60 p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <h3 className="text-sm font-bold text-foreground">
                      {t('tauri.platform.guide_title', { name: activePlatformObj.name })}
                    </h3>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      {t('tauri.platform.arch_label')}{' '}
                      <span className="font-mono text-[11px]" dir="ltr">
                        {activePlatformObj.architectures.join(', ')}
                      </span>
                    </p>
                  </div>

                  <Button
                    type="button"
                    size="sm"
                    onClick={() => handleDownloadBuildScript(activePlatformObj)}
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>
                      {t('tauri.platform.download_script', {
                        ext: activePlatformObj.id === 'windows' ? '.ps1' : '.sh',
                      })}
                    </span>
                  </Button>
                </div>

                <div className="space-y-2">
                  <div className="text-xs font-medium text-text-secondary">
                    {t('tauri.platform.cli_label')}
                  </div>
                  <div
                    className="flex items-center justify-between gap-3 px-4 py-3 rounded-lg bg-[var(--foreground)] text-[var(--surface-container-low)] font-mono text-xs"
                    dir="ltr"
                  >
                    <div className="flex items-center gap-2 overflow-x-auto">
                      <Terminal className="w-4 h-4 text-[var(--primary)] shrink-0" />
                      <span>{activePlatformObj.command}</span>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="xs"
                      onClick={() => handleCopy(activePlatformObj.command, 'cmd')}
                      className="bg-[var(--outline-variant)] hover:bg-[var(--on-surface-variant)] text-[var(--surface-container-low)] hover:text-white shrink-0"
                    >
                      {copiedCmd === 'cmd' ? (
                        <>
                          <Check className="w-3 h-3 text-emerald-400" />
                          <span>{t('common.copied')}</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3" />
                          <span>Copy</span>
                        </>
                      )}
                    </Button>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
                  <div className="p-3.5 rounded-lg bg-card border border-border">
                    <div className="text-[11px] text-muted-foreground">
                      {t('tauri.platform.bundles_label')}
                    </div>
                    <div className="text-xs font-semibold mt-1" dir="ltr">
                      {activePlatformObj.bundles.join('   |   ')}
                    </div>
                  </div>
                  <div className="p-3.5 rounded-lg bg-card border border-border">
                    <div className="text-[11px] text-muted-foreground">
                      {t('tauri.platform.output_dir_label')}
                    </div>
                    <div className="text-xs font-mono mt-1 break-all" dir="ltr">
                      {activePlatformObj.outputDir}
                    </div>
                  </div>
                </div>
              </div>
            </TabsContent>

            <TabsContent value="offline-vault" className="space-y-5 mt-0">
              <div className="rounded-xl border border-[var(--primary)]/30 dark:border-[var(--primary)]/30 bg-[var(--primary)]/5 dark:bg-[var(--primary)]/10 p-5 flex flex-wrap items-center justify-between gap-4">
                <div className="space-y-1 max-w-xl">
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 text-[var(--primary)] dark:text-[var(--primary)]" />
                    <h3 className="text-sm font-bold">{t('tauri.portable.title')}</h3>
                  </div>
                  <p className="text-xs text-text-secondary leading-relaxed">
                    {t('tauri.portable.desc')}
                  </p>
                </div>

                <a
                  href="/api/tauri/export-standalone-html"
                  download
                  className={buttonVariants({ variant: 'default', size: 'default' })}
                >
                  <Download className="w-4 h-4" />
                  <span>{t('tauri.portable.download_btn')}</span>
                </a>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-4 rounded-xl border border-border bg-surface/60">
                  <div className="text-[11px] text-muted-foreground">
                    {t('tauri.stats.posts')}
                  </div>
                  <div className="text-xl font-bold mt-1">
                    {t('common.articles_count', { count: toPersianDigits(vaultStats.postsCount) })}
                  </div>
                </div>
                <div className="p-4 rounded-xl border border-border bg-surface/60">
                  <div className="text-[11px] text-muted-foreground">
                    {t('tauri.stats.tags')}
                  </div>
                  <div className="text-xl font-bold mt-1">
                    {toPersianDigits(vaultStats.tagsCount)}
                  </div>
                </div>
                <div className="p-4 rounded-xl border border-border bg-surface/60">
                  <div className="text-[11px] text-muted-foreground">
                    {t('tauri.stats.notes')}
                  </div>
                  <div className="text-xl font-bold mt-1">
                    {t('common.notes_count', { count: toPersianDigits(vaultStats.notesCount) })}
                  </div>
                </div>
                <div className="p-4 rounded-xl border border-border bg-surface/60">
                  <div className="text-[11px] text-muted-foreground">
                    {t('tauri.stats.storage')}
                  </div>
                  <div className="text-xl font-bold mt-1">
                    {formatBytes(vaultStats.storageBytes)}
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-border bg-surface/50 p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <h4 className="text-sm font-bold">{t('tauri.backup.title')}</h4>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      {t('tauri.backup.desc')}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      variant="default"
                      size="sm"
                      onClick={handleExportLocalVaultJson}
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>{t('tauri.backup.export_btn')}</span>
                    </Button>

                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => fileInputRef.current?.click()}
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>{t('tauri.backup.import_btn')}</span>
                    </Button>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".json,application/json"
                      className="hidden"
                      onChange={handleImportVaultFile}
                    />
                  </div>
                </div>

                {importStatus && (
                  <div
                    className={`p-3 rounded-lg text-xs font-medium ${
                      importStatus.ok
                        ? 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 border border-emerald-500/30'
                        : 'bg-destructive/15 text-destructive dark:text-[var(--error)] border border-destructive/30'
                    }`}
                  >
                    {importStatus.message}
                  </div>
                )}
              </div>

              {/* Durable Versioned Storage, Integrity & Snapshot Recovery */}
              <div className="rounded-xl border border-border bg-surface/50 p-5 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <History className="w-4 h-4 text-[var(--primary)] dark:text-[var(--primary)]" />
                      <h4 className="text-sm font-bold">{t('tauri.durability.title')}</h4>
                      {vaultHealth && (
                        <Badge variant="secondary" className="text-[10px]">
                          {vaultHealth.storageEngine === 'tauri-sqlite-wal'
                            ? t('tauri.durability.engine_sqlite')
                            : t('tauri.durability.engine_web')}
                        </Badge>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground">{t('tauri.durability.desc')}</p>
                  </div>

                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={handleCreateCheckpoint}
                  >
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>{t('tauri.durability.checkpoint_btn')}</span>
                  </Button>
                </div>

                {vaultHealth?.recoveredFromBackup && vaultHealth.recoveryReason && (
                  <div className="p-3 rounded-lg border border-amber-500/40 bg-amber-500/10 text-xs text-amber-800 dark:text-amber-300 flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>
                      {t('tauri.durability.recovered_banner', {
                        reason: vaultHealth.recoveryReason,
                      })}
                    </span>
                  </div>
                )}

                {vaultHealth && (
                  <div className="flex flex-wrap items-center gap-3 text-[11px] text-muted-foreground">
                    <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-semibold">
                      <ShieldCheck className="w-3.5 h-3.5" />
                      {t('tauri.durability.integrity_ok')}
                    </span>
                    <span>|</span>
                    <span>
                      {t('tauri.durability.revision', {
                        rev: toPersianDigits(vaultHealth.revision),
                      })}
                    </span>
                    {vaultHealth.checksum && (
                      <>
                        <span>|</span>
                        <span className="font-mono" dir="ltr">
                          FNV64:{vaultHealth.checksum.slice(0, 10)}
                        </span>
                      </>
                    )}
                  </div>
                )}

                {vaultHealth && vaultHealth.snapshots.length > 0 ? (
                  <div className="space-y-2 max-h-44 overflow-y-auto">
                    {vaultHealth.snapshots.map((snap) => (
                      <div
                        key={snap.id}
                        className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg border border-border bg-card text-xs"
                      >
                        <div className="flex flex-wrap items-center gap-2 text-[11px]">
                          <span className="font-semibold text-foreground">
                            {t('tauri.durability.revision', {
                              rev: toPersianDigits(snap.revision),
                            })}
                          </span>
                          <span className="text-muted-foreground">|</span>
                          <span className="text-muted-foreground">
                            {t('common.articles_count', { count: toPersianDigits(snap.postsCount) })}
                          </span>
                          <span className="text-muted-foreground">|</span>
                          <span className="text-muted-foreground">
                            {formatBytes(snap.sizeBytes)}
                          </span>
                          <span className="text-muted-foreground">|</span>
                          <span className="text-muted-foreground">
                            {formatDateShort(snap.savedAt)}
                          </span>
                        </div>
                        <Button
                          type="button"
                          variant="ghost"
                          size="xs"
                          disabled={restoringSnapId === snap.id}
                          onClick={() => void handleRestoreSnapshot(snap.id)}
                        >
                          <RotateCcw className="w-3 h-3" />
                          <span>{t('tauri.durability.restore_btn')}</span>
                        </Button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-muted-foreground">
                    {t('tauri.durability.no_snapshots')}
                  </p>
                )}
              </div>

              {/* Offline Binary Media Cache */}
              <div className="rounded-xl border border-border bg-surface/50 p-5 flex flex-wrap items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <ImageIcon className="w-4 h-4 text-[var(--primary)] dark:text-[var(--primary)]" />
                    <h4 className="text-sm font-bold">{t('tauri.media_cache.title')}</h4>
                  </div>
                  <p className="text-xs text-muted-foreground">{t('tauri.media_cache.desc')}</p>
                  {vaultHealth && (
                    <div className="text-[11px] font-medium text-foreground pt-1">
                      {t('tauri.media_cache.stats', {
                        count: toPersianDigits(vaultHealth.mediaCache.count),
                        size: formatBytes(vaultHealth.mediaCache.totalBytes),
                      })}
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={cachingMedia}
                    onClick={() => void handleCacheAllMedia()}
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>
                      {cachingMedia
                        ? t('tauri.media_cache.caching_btn')
                        : t('tauri.media_cache.cache_now_btn')}
                    </span>
                  </Button>
                  {vaultHealth && vaultHealth.mediaCache.count > 0 && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => void handleClearMediaCache()}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>{t('tauri.media_cache.clear_btn')}</span>
                    </Button>
                  )}
                </div>
              </div>
            </TabsContent>

            <TabsContent value="source-files" className="space-y-4 mt-0">
              <div className="flex flex-wrap items-center gap-2">
                {Object.keys(
                  blueprint?.files || {
                    'src-tauri/tauri.conf.json': '',
                    'src-tauri/Cargo.toml': '',
                    'src-tauri/src/lib.rs': '',
                    '.github/workflows/tauri-release.yml': '',
                  }
                ).map((fileKey) => (
                  <Button
                    key={fileKey}
                    type="button"
                    size="xs"
                    variant={selectedFileKey === fileKey ? 'default' : 'outline'}
                    onClick={() => setSelectedFileKey(fileKey)}
                    className="font-mono"
                    dir="ltr"
                  >
                    {fileKey}
                  </Button>
                ))}
              </div>

              <div className="rounded-xl border border-border bg-[var(--foreground)] text-[var(--surface-container-low)] overflow-hidden">
                <div
                  className="px-4 py-2.5 bg-[var(--outline-variant)] border-b border-[var(--on-surface-variant)] flex items-center justify-between text-xs font-mono"
                  dir="ltr"
                >
                  <span className="flex items-center gap-2 text-[var(--primary)]">
                    <Layers className="w-3.5 h-3.5" />
                    {selectedFileKey}
                  </span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="xs"
                    onClick={() =>
                      handleCopy(blueprint?.files?.[selectedFileKey] || '', selectedFileKey)
                    }
                    className="bg-[var(--on-surface-variant)] hover:bg-[var(--text-secondary)] text-[var(--surface-container-low)] hover:text-white"
                  >
                    {copiedCmd === selectedFileKey ? (
                      <>
                        <Check className="w-3 h-3 text-emerald-400" />
                        <span>{t('common.copied')}</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" />
                        <span>Copy</span>
                      </>
                    )}
                  </Button>
                </div>
                <pre
                  className="p-4 text-xs font-mono overflow-x-auto max-h-80 leading-relaxed text-[var(--outline-variant)]"
                  dir="ltr"
                >
                  {blueprint?.files?.[selectedFileKey] || t('tauri.source_placeholder')}
                </pre>
              </div>
            </TabsContent>
          </div>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
};
