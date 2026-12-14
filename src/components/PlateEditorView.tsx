import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  ArrowLeft,
  Save,
  Eye,
  Edit3,
  Lock,
  Unlock,
  Plus,
  GripVertical,
  Trash2,
  Copy,
  ArrowUp,
  ArrowDown,
  AlignLeft,
  AlignJustify,
  Languages,
  Link2,
  Image as ImageIcon,
  Film,
  Grid,
  Table as TableIcon,
  Code,
  Sigma,
  GitBranch,
  BookOpen,
  Heading1,
  Heading2,
  Heading3,
  List,
  ListOrdered,
  CheckSquare,
  Square,
  Quote,
  Minus,
  CheckCircle2,
  Upload,
  FileCode,
  Users,
  ChevronDown,
  ChevronRight,
  Type,
  Sparkles,
  Info,
  AlertTriangle,
  Lightbulb,
  MoreHorizontal,
  Hash,
  Keyboard,
  Bug,
} from 'lucide-react';
import type {
  CalloutVariant,
  FieldDefinition,
  MediaAlignment,
  MediaAssetRecord,
  MediaGroupItem,
  PlateBlock,
  PlateBlockType,
  PostFieldValueMap,
  PostRecord,
  PostStatus,
  TagRecord,
  TextDirection,
  UserRecord,
} from '../types/folio';
import { BlockRenderer, renderInlineObsidianContent } from './BlockRenderer';
import { MediaGroupGrid, ImageWithFallback } from './MediaGroupAndLightbox';
import { KnowledgeGraphView } from './KnowledgeGraphView';
import { Portal } from './Portal';
import { blocksToObsidianMarkdown, parseObsidianMarkdown } from '../lib/obsidianParser';
import { apiFetch, uploadMediaFileToMinio, isVideoMedia, formatBytes } from '../lib/utils';
import { t, toPersianDigits } from '../lib/i18n';

interface PlateEditorViewProps {
  post: PostRecord;
  allPosts: PostRecord[];
  fieldDefinitions: FieldDefinition[];
  availableTags: TagRecord[];
  currentUser: UserRecord;
  offlineModeActive?: boolean;
  onBackToDashboard: () => void;
  onPostUpdated: (updated: PostRecord) => void;
  onNavigatePost: (postId: string) => void;
}

interface SlashCommandItem {
  id: string;
  label: string;
  description: string;
  shortcut: string;
  category: string;
  icon: React.ComponentType<{ className?: string }>;
  action: (blockIndex: number) => void;
}

const getCalloutVariants = (): {
  variant: CalloutVariant;
  label: string;
  description: string;
}[] => [
  { variant: 'note', label: '[!NOTE]', description: t('plate.callout.note') },
  { variant: 'tip', label: '[!TIP]', description: t('plate.callout.tip') },
  { variant: 'info', label: '[!INFO]', description: t('plate.callout.info') },
  { variant: 'success', label: '[!SUCCESS]', description: t('plate.callout.success') },
  { variant: 'warning', label: '[!WARNING]', description: t('plate.callout.warning') },
  { variant: 'danger', label: '[!DANGER]', description: t('plate.callout.danger') },
  { variant: 'quote', label: '[!QUOTE]', description: t('plate.callout.quote') },
  { variant: 'example', label: '[!EXAMPLE]', description: t('plate.callout.example') },
  { variant: 'bug', label: '[!BUG]', description: t('plate.callout.bug') },
];

const propertiesToCopy = [
  'direction',
  'boxSizing',
  'width',
  'height',
  'overflowX',
  'overflowY',
  'borderTopWidth',
  'borderRightWidth',
  'borderBottomWidth',
  'borderLeftWidth',
  'borderStyle',
  'paddingTop',
  'paddingRight',
  'paddingBottom',
  'paddingLeft',
  'fontStyle',
  'fontVariant',
  'fontWeight',
  'fontStretch',
  'fontSize',
  'fontSizeAdjust',
  'lineHeight',
  'fontFamily',
  'textAlign',
  'textTransform',
  'textIndent',
  'textDecoration',
  'letterSpacing',
  'wordSpacing',
  'tabSize',
  'whiteSpace',
  'wordWrap',
  'wordBreak',
] as const;

export function getCaretCoordinates(
  element: HTMLTextAreaElement | HTMLInputElement,
  position: number
): { top: number; left: number; height: number } {
  if (typeof window === 'undefined' || !element) {
    return { top: 0, left: 0, height: 24 };
  }

  const isInput = element.nodeName === 'INPUT';
  const computed = window.getComputedStyle(element);

  const div = document.createElement('div');
  div.id = 'input-textarea-caret-position-mirror-div';
  document.body.appendChild(div);

  const style = div.style;
  style.whiteSpace = isInput ? 'nowrap' : 'pre-wrap';
  if (!isInput) {
    style.wordWrap = 'break-word';
  }
  style.position = 'absolute';
  style.visibility = 'hidden';
  style.pointerEvents = 'none';
  style.top = '0px';
  style.left = '0px';

  for (const prop of propertiesToCopy) {
    const cssName = prop.replace(/([A-Z])/g, '-$1').toLowerCase();
    const val = computed.getPropertyValue(cssName);
    if (val) {
      style.setProperty(cssName, val);
    }
  }

  style.width = `${element.clientWidth}px`;

  const textContent = element.value.substring(0, position);
  div.textContent = textContent;

  if (isInput) {
    div.textContent = textContent.replace(/\s/g, '\u00a0');
  }

  const span = document.createElement('span');
  span.textContent = element.value.substring(position) || '.';
  div.appendChild(span);

  const borderTop = parseInt(computed.borderTopWidth || '0', 10) || 0;
  const borderLeft = parseInt(computed.borderLeftWidth || '0', 10) || 0;
  const lineHeight = parseInt(computed.lineHeight || '24', 10) || 24;

  const coordinates = {
    top: span.offsetTop + borderTop,
    left: span.offsetLeft + borderLeft,
    height: span.offsetHeight || lineHeight,
  };

  document.body.removeChild(div);

  return coordinates;
}

export function computeSlashMenuPosition(
  textarea: HTMLTextAreaElement,
  charIndex: number,
  isRtl: boolean
): { top: number; left: number } {
  const caret = getCaretCoordinates(textarea, charIndex);
  const blockEl = textarea.closest('.group.relative') as HTMLElement | null;

  const textareaRect = textarea.getBoundingClientRect();
  const blockRect = blockEl ? blockEl.getBoundingClientRect() : textareaRect;

  const textareaTopInBlock = textareaRect.top - blockRect.top;
  const textareaLeftInBlock = textareaRect.left - blockRect.left;

  const cursorYInBlock = textareaTopInBlock + caret.top - textarea.scrollTop;
  const cursorXInBlock = textareaLeftInBlock + caret.left - textarea.scrollLeft;
  const cursorHeight = caret.height || 24;

  const menuHeight = 280;
  const menuWidth = 320;
  const blockWidth = blockEl ? blockEl.clientWidth : textarea.clientWidth;

  // Viewport bounds awareness: if dropdown overflows viewport bottom, flip upwards above cursor
  const screenY = textareaRect.top + caret.top - textarea.scrollTop + cursorHeight + 6;
  const spaceBelow = window.innerHeight - screenY;
  const spaceAbove = textareaRect.top + caret.top - textarea.scrollTop;
  const opensUpward = spaceBelow < menuHeight && spaceAbove > spaceBelow;

  const top = opensUpward
    ? Math.max(0, cursorYInBlock - menuHeight - 6)
    : cursorYInBlock + cursorHeight + 6;

  let left: number;
  if (isRtl) {
    // In RTL, align right edge of floating menu near cursor
    left = cursorXInBlock - menuWidth + 24;
  } else {
    // In LTR, align left edge with cursor
    left = cursorXInBlock;
  }

  // Clamp within block bounds
  left = Math.max(8, Math.min(left, Math.max(8, blockWidth - menuWidth - 8)));

  return { top, left };
}

const AutoResizeTextarea: React.FC<{
  value: string;
  onChange: (val: string, e: React.ChangeEvent<HTMLTextAreaElement>) => void;
  onKeyDown: (e: React.KeyboardEvent<HTMLTextAreaElement>) => void;
  onSelect?: (e: React.SyntheticEvent<HTMLTextAreaElement>) => void;
  onFocus?: () => void;
  onBlur?: () => void;
  placeholder?: string;
  className?: string;
  dir?: 'ltr' | 'rtl';
  disabled?: boolean;
  inputRef?: (el: HTMLTextAreaElement | null) => void;
}> = ({
  value,
  onChange,
  onKeyDown,
  onSelect,
  onFocus,
  onBlur,
  placeholder,
  className = '',
  dir = 'ltr',
  disabled = false,
  inputRef,
}) => {
  const internalRef = useRef<HTMLTextAreaElement | null>(null);

  const adjustHeight = useCallback(() => {
    const el = internalRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.max(28, el.scrollHeight)}px`;
  }, []);

  useEffect(() => {
    adjustHeight();
  }, [value, adjustHeight]);

  useEffect(() => {
    window.addEventListener('resize', adjustHeight);
    return () => window.removeEventListener('resize', adjustHeight);
  }, [adjustHeight]);

  return (
    <textarea
      ref={(el) => {
        internalRef.current = el;
        if (inputRef) inputRef(el);
      }}
      rows={1}
      dir={dir}
      disabled={disabled}
      value={value}
      onChange={(e) => onChange(e.target.value, e)}
      onKeyDown={onKeyDown}
      onSelect={onSelect}
      onFocus={onFocus}
      onBlur={onBlur}
      placeholder={placeholder}
      className={`w-full bg-transparent border-0 focus:outline-none focus:ring-0 resize-none overflow-hidden p-0 m-0 ${className}`}
    />
  );
};

export const PlateEditorView: React.FC<PlateEditorViewProps> = ({
  post,
  allPosts,
  fieldDefinitions,
  availableTags,
  currentUser,
  offlineModeActive = false,
  onBackToDashboard,
  onPostUpdated,
  onNavigatePost,
}) => {
  const [title, setTitle] = useState(post.title);
  const [coverImage, setCoverImage] = useState<string>(post.coverImage || '');
  const [status, setStatus] = useState<PostStatus>(post.status);
  const isLocalOrAdmin =
    offlineModeActive ||
    currentUser.id === 'usr-local-vault' ||
    currentUser.role === 'ADMIN';
  const [direction, setDirection] = useState<TextDirection>(post.direction || 'RTL');
  const [justifyParagraphs, setJustifyParagraphs] = useState<boolean>(post.justifyParagraphs);
  const [blocks, setBlocks] = useState<PlateBlock[]>(
    post.contentBlocks && post.contentBlocks.length > 0
      ? post.contentBlocks
      : [{ id: `blk-${Date.now()}`, type: 'paragraph', content: '', direction: 'RTL' }]
  );
  const [fields, setFields] = useState<PostFieldValueMap>(
    post.fields || { description: '' }
  );
  const [selectedTags, setSelectedTags] = useState<string[]>(post.tags || []);

  const [propertiesExpanded, setPropertiesExpanded] = useState<boolean>(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState<boolean>(false);
  const [shortcutsGuideOpen, setShortcutsGuideOpen] = useState<boolean>(false);

  const [editorMode, setEditorMode] = useState<'write' | 'preview' | 'markdown'>('write');
  const [rawMdDraft, setRawMdDraft] = useState<string>(post.rawMarkdown || '');

  const [focusedBlockId, setFocusedBlockId] = useState<string | null>(
    post.contentBlocks?.[0]?.id || null
  );
  const [hoveredBlockId, setHoveredBlockId] = useState<string | null>(null);
  const [gutterMenuBlockId, setGutterMenuBlockId] = useState<string | null>(null);
  const [selectionRange, setSelectionRange] = useState<{
    blockId: string;
    start: number;
    end: number;
    text: string;
  } | null>(null);

  const blockInputRefs = useRef<Record<string, HTMLTextAreaElement | HTMLInputElement | null>>({});
  const titleInputRef = useRef<HTMLTextAreaElement | null>(null);

  const [slashMenuState, setSlashMenuState] = useState<{
    blockId: string;
    blockIndex: number;
    query: string;
    selectedIndex: number;
    slashIndex: number;
    position: { top: number; left: number };
  } | null>(null);

  const slashMenuContainerRef = useRef<HTMLDivElement | null>(null);
  const slashListRef = useRef<HTMLDivElement | null>(null);
  const slashItemRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const dismissedSlashRef = useRef<{ blockId: string; slashIndex: number } | null>(null);

  const [wikiMenuState, setWikiMenuState] = useState<{
    blockId: string;
    query: string;
    selectedIndex: number;
  } | null>(null);
  const wikiListRef = useRef<HTMLDivElement | null>(null);
  const wikiItemRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const [embedMenuState, setEmbedMenuState] = useState<{
    blockId: string;
    blockIndex: number;
    query: string;
    selectedIndex: number;
  } | null>(null);

  const [tagMenuState, setTagMenuState] = useState<{
    blockId: string;
    query: string;
    selectedIndex: number;
  } | null>(null);
  const tagListRef = useRef<HTMLDivElement | null>(null);
  const tagItemRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const [calloutMenuState, setCalloutMenuState] = useState<{
    blockId: string;
    query: string;
    selectedIndex: number;
  } | null>(null);
  const calloutListRef = useRef<HTMLDivElement | null>(null);
  const calloutItemRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const [saveState, setSaveState] = useState<'saved' | 'saving' | 'unsaved' | 'locked'>('saved');
  const [lastSavedTime, setLastSavedTime] = useState<string>(
    toPersianDigits(
      new Date(post.updatedAt).toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      })
    )
  );
  const [lockHolder, setLockHolder] = useState(post.lock);
  const [isLockedByOther, setIsLockedByOther] = useState<boolean>(
    Boolean(post.lock && post.lock.userId !== currentUser.id)
  );

  const [mediaModalOpen, setMediaModalOpen] = useState<boolean>(false);

  useEffect(() => {
    if (!mediaModalOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setMediaModalOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [mediaModalOpen]);

  // Auto-scroll slash menu selected item into view during arrow navigation
  useEffect(() => {
    if (!slashMenuState) return;
    const listEl = slashListRef.current;
    const itemEl = slashItemRefs.current[slashMenuState.selectedIndex];
    if (!listEl || !itemEl) return;

    const listRect = listEl.getBoundingClientRect();
    const itemRect = itemEl.getBoundingClientRect();

    if (itemRect.bottom > listRect.bottom) {
      listEl.scrollTop += itemRect.bottom - listRect.bottom + 6;
    } else if (itemRect.top < listRect.top) {
      listEl.scrollTop -= listRect.top - itemRect.top + 6;
    }
  }, [slashMenuState?.selectedIndex, slashMenuState?.query]);

  // Click outside to dismiss floating slash menu
  useEffect(() => {
    if (!slashMenuState) return;

    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (
        slashMenuContainerRef.current &&
        slashMenuContainerRef.current.contains(target)
      ) {
        return;
      }
      const activeInput = blockInputRefs.current[slashMenuState.blockId];
      if (activeInput && activeInput.contains(target)) {
        return;
      }
      setSlashMenuState(null);
    };

    document.addEventListener('pointerdown', handlePointerDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
    };
  }, [slashMenuState]);

  // Auto-scroll for wiki menu
  useEffect(() => {
    if (!wikiMenuState) return;
    const listEl = wikiListRef.current;
    const itemEl = wikiItemRefs.current[wikiMenuState.selectedIndex];
    if (!listEl || !itemEl) return;

    const listRect = listEl.getBoundingClientRect();
    const itemRect = itemEl.getBoundingClientRect();

    if (itemRect.bottom > listRect.bottom) {
      listEl.scrollTop += itemRect.bottom - listRect.bottom + 6;
    } else if (itemRect.top < listRect.top) {
      listEl.scrollTop -= listRect.top - itemRect.top + 6;
    }
  }, [wikiMenuState?.selectedIndex, wikiMenuState?.query]);

  // Auto-scroll for tag menu
  useEffect(() => {
    if (!tagMenuState) return;
    const listEl = tagListRef.current;
    const itemEl = tagItemRefs.current[tagMenuState.selectedIndex];
    if (!listEl || !itemEl) return;

    const listRect = listEl.getBoundingClientRect();
    const itemRect = itemEl.getBoundingClientRect();

    if (itemRect.bottom > listRect.bottom) {
      listEl.scrollTop += itemRect.bottom - listRect.bottom + 6;
    } else if (itemRect.top < listRect.top) {
      listEl.scrollTop -= listRect.top - itemRect.top + 6;
    }
  }, [tagMenuState?.selectedIndex, tagMenuState?.query]);

  // Auto-scroll for callout menu
  useEffect(() => {
    if (!calloutMenuState) return;
    const listEl = calloutListRef.current;
    const itemEl = calloutItemRefs.current[calloutMenuState.selectedIndex];
    if (!listEl || !itemEl) return;

    const listRect = listEl.getBoundingClientRect();
    const itemRect = itemEl.getBoundingClientRect();

    if (itemRect.bottom > listRect.bottom) {
      listEl.scrollTop += itemRect.bottom - listRect.bottom + 6;
    } else if (itemRect.top < listRect.top) {
      listEl.scrollTop -= listRect.top - itemRect.top + 6;
    }
  }, [calloutMenuState?.selectedIndex, calloutMenuState?.query]);
  const [mediaModalTarget, setMediaModalTarget] = useState<
    | { mode: 'cover' }
    | { mode: 'single-block'; blockId: string }
    | { mode: 'media-group'; blockId: string }
    | { mode: 'new-media-group'; afterIndex: number }
    | { mode: 'inline-embed'; blockId: string; blockIndex: number }
    | null
  >(null);
  const [vaultAssets, setVaultAssets] = useState<MediaAssetRecord[]>([]);
  const [selectedForGroup, setSelectedForGroup] = useState<string[]>([]);
  const [isUploadingMedia, setIsUploadingMedia] = useState<boolean>(false);
  const fileUploadInputRef = useRef<HTMLInputElement | null>(null);

  const refreshVaultAssets = useCallback(async () => {
    try {
      const res = await apiFetch('/api/files');
      if (res.ok) {
        const data = await res.json();
        setVaultAssets(data.files || []);
      }
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    refreshVaultAssets();
  }, [refreshVaultAssets]);

  const focusBlock = useCallback((blockId: string, cursorPos: 'start' | 'end' | number = 'end') => {
    setFocusedBlockId(blockId);
    requestAnimationFrame(() => {
      const el = blockInputRefs.current[blockId];
      if (el) {
        el.focus();
        const len = el.value.length;
        const pos = cursorPos === 'start' ? 0 : cursorPos === 'end' ? len : cursorPos;
        try {
          el.setSelectionRange(pos, pos);
        } catch {
          // ignore
        }
      }
    });
  }, []);

  const acquireOrHeartbeatLock = useCallback(
    async (force = false) => {
      try {
        const res = await apiFetch(`/api/posts/${post.id}/lock`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ force }),
        });
        const data = await res.json();
        if (res.status === 423 || !data.acquired) {
          setLockHolder(data.lock);
          setIsLockedByOther(true);
          setSaveState('locked');
        } else {
          setLockHolder(data.lock);
          setIsLockedByOther(false);
          setSaveState('saved');
        }
      } catch {
        // Ignore transient network errors
      }
    },
    [post.id]
  );

  useEffect(() => {
    acquireOrHeartbeatLock(false);
    const interval = setInterval(() => {
      if (!isLockedByOther) {
        acquireOrHeartbeatLock(false);
      }
    }, 15000);

    return () => {
      clearInterval(interval);
      apiFetch(`/api/posts/${post.id}/lock`, { method: 'DELETE' }).catch(() => {});
    };
  }, [post.id, isLockedByOther, acquireOrHeartbeatLock]);

  const isFirstRender = useRef(true);
  const saveChanges = useCallback(
    async (forceTakeover = false) => {
      if (isLockedByOther && !forceTakeover) return;
      setSaveState('saving');
      const syncedMarkdown = blocksToObsidianMarkdown(title, blocks, fields, selectedTags);
      setRawMdDraft(syncedMarkdown);

      const mediaAssetLinks: {
        mediaAssetId?: string;
        url?: string;
        usageContext: string;
        caption?: string;
      }[] = [];
      if (coverImage) {
        mediaAssetLinks.push({ url: coverImage, usageContext: 'cover', caption: title });
      }
      for (const blk of blocks) {
        if (blk.type === 'media' && blk.mediaUrl) {
          mediaAssetLinks.push({
            mediaAssetId: blk.mediaAssetId,
            url: blk.mediaUrl,
            usageContext: 'inline-figure',
            caption: blk.mediaCaption,
          });
        }
        if (blk.type === 'media-group' && blk.mediaItems) {
          for (const item of blk.mediaItems) {
            mediaAssetLinks.push({
              mediaAssetId: item.mediaAssetId,
              url: item.url,
              usageContext: 'media-group',
              caption: item.caption,
            });
          }
        }
      }

      try {
        const res = await apiFetch(`/api/posts/${post.id}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            title,
            coverImage: coverImage || null,
            status,
            direction,
            justifyParagraphs,
            contentBlocks: blocks,
            rawMarkdown: syncedMarkdown,
            fields,
            tags: selectedTags,
            mediaAssetLinks,
            forceTakeover,
          }),
        });
        if (res.status === 423) {
          const errData = await res.json();
          setLockHolder(errData.lock);
          setIsLockedByOther(true);
          setSaveState('locked');
          return;
        }
        if (res.ok) {
          const data = await res.json();
          onPostUpdated(data.post);
          setSaveState('saved');
          setLastSavedTime(
            toPersianDigits(
              new Date().toLocaleTimeString([], {
                hour: '2-digit',
                minute: '2-digit',
                second: '2-digit',
              })
            )
          );
        }
      } catch {
        setSaveState('unsaved');
      }
    },
    [
      isLockedByOther,
      title,
      blocks,
      fields,
      selectedTags,
      coverImage,
      status,
      direction,
      justifyParagraphs,
      post.id,
      onPostUpdated,
    ]
  );

  useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false;
      return;
    }
    if (isLockedByOther) return;
    setSaveState('unsaved');
    const timer = setTimeout(() => {
      saveChanges(false);
    }, 900);
    return () => clearTimeout(timer);
  }, [
    title,
    coverImage,
    status,
    direction,
    justifyParagraphs,
    blocks,
    fields,
    selectedTags,
    isLockedByOther,
    saveChanges,
  ]);

  const handleSimulatePeerLock = async () => {
    const res = await apiFetch(`/api/posts/${post.id}/simulate-peer-lock`, {
      method: 'POST',
    });
    if (res.ok) {
      const data = await res.json();
      setLockHolder(data.lock);
      setIsLockedByOther(true);
      setSaveState('locked');
    }
  };

  const handleForceTakeover = async () => {
    await acquireOrHeartbeatLock(true);
    await saveChanges(true);
  };

  const updateBlock = useCallback(
    (id: string, patch: Partial<PlateBlock>) => {
      if (isLockedByOther) return;
      setBlocks((prev) => prev.map((b) => (b.id === id ? { ...b, ...patch } : b)));
    },
    [isLockedByOther]
  );

  const openMediaVaultModal = async (
    target:
      | { mode: 'cover' }
      | { mode: 'single-block'; blockId: string }
      | { mode: 'media-group'; blockId: string }
      | { mode: 'new-media-group'; afterIndex: number }
      | { mode: 'inline-embed'; blockId: string; blockIndex: number }
  ) => {
    setMediaModalTarget(target);
    setSelectedForGroup([]);
    setMediaModalOpen(true);
    await refreshVaultAssets();
  };

  const closeAllAutocompleteMenus = useCallback(() => {
    setSlashMenuState(null);
    setWikiMenuState(null);
    setEmbedMenuState(null);
    setTagMenuState(null);
    setCalloutMenuState(null);
  }, []);

  const transformOrInsertBlock = useCallback(
    (index: number, type: PlateBlockType, extraPatch: Partial<PlateBlock> = {}) => {
      if (isLockedByOther) return;
      const targetBlock = blocks[index];
      if (!targetBlock) return;

      let beforeSlash = targetBlock.content;
      let afterSlash = '';

      if (
        slashMenuState &&
        slashMenuState.blockId === targetBlock.id &&
        slashMenuState.slashIndex >= 0 &&
        slashMenuState.slashIndex < targetBlock.content.length
      ) {
        beforeSlash = targetBlock.content.slice(0, slashMenuState.slashIndex);
        if (beforeSlash.endsWith(' ')) {
          beforeSlash = beforeSlash.slice(0, -1);
        }
        afterSlash = targetBlock.content
          .slice(slashMenuState.slashIndex + 1 + slashMenuState.query.length)
          .trimStart();
      } else {
        beforeSlash = targetBlock.content.replace(/(?:^|\s)\/[^\s/]*$/, '').trimEnd();
      }

      const defaultBlockContent =
        type === 'math'
          ? 'RT_{60} = \\frac{0.161 \\cdot V}{S \\cdot \\alpha}'
          : type === 'mermaid'
          ? 'graph LR\n  A[Obsidian] --> B(Folio)\n  B --> C[Gallery]'
          : type === 'callout'
          ? t('plate.default.callout_body')
          : '';

      const contentToApply = afterSlash || defaultBlockContent;

      if (!beforeSlash.trim() && targetBlock.type === 'paragraph') {
        const patched: PlateBlock = {
          ...targetBlock,
          type,
          content: contentToApply,
          calloutVariant: type === 'callout' ? 'note' : undefined,
          calloutTitle: type === 'callout' ? t('plate.default.callout_title') : undefined,
          tableRows:
            type === 'table'
              ? [
                  ['Material', 'Origin', 'Specification'],
                  ['Honed Travertine', 'Tivoli Quarry', '62% Reflectance'],
                  ['Cotton Rag Paper', '300gsm Unbuffered', 'ISO-11799'],
                ]
              : undefined,
          listItems:
            type === 'ul' || type === 'ol'
              ? [{ text: afterSlash, checked: extraPatch.listItems?.[0]?.checked }]
              : undefined,
          mediaUrl:
            type === 'media'
              ? '/src/assets/images/persian_cobalt_ceramics_studio_1794840013944.jpg'
              : undefined,
          mediaCaption: type === 'media' ? t('plate.default.media_caption') : undefined,
          mediaWidth: type === 'media' ? 90 : undefined,
          mediaAlign: type === 'media' ? 'center' : undefined,
          ...extraPatch,
        };

        setBlocks((prev) => {
          const next = [...prev];
          next[index] = patched;
          if (type === 'divider' && index === next.length - 1) {
            const afterId = `blk-${Math.random().toString(36).slice(2, 8)}`;
            next.push({ id: afterId, type: 'paragraph', content: '', direction });
            setTimeout(() => focusBlock(afterId, 'start'), 10);
          }
          return next;
        });
        closeAllAutocompleteMenus();
        if (type === 'media') {
          openMediaVaultModal({ mode: 'single-block', blockId: targetBlock.id });
        } else if (type !== 'divider') {
          setTimeout(() => focusBlock(targetBlock.id, 'end'), 10);
        }
      } else {
        const newId = `blk-${Math.random().toString(36).slice(2, 8)}`;
        const newBlock: PlateBlock = {
          id: newId,
          type,
          content: contentToApply,
          direction,
          calloutVariant: type === 'callout' ? 'note' : undefined,
          calloutTitle: type === 'callout' ? t('plate.default.callout_title') : undefined,
          tableRows:
            type === 'table'
              ? [
                  ['Material', 'Origin', 'Specification'],
                  ['Honed Travertine', 'Tivoli Quarry', '62% Reflectance'],
                  ['Cotton Rag Paper', '300gsm Unbuffered', 'ISO-11799'],
                ]
              : undefined,
          listItems:
            type === 'ul' || type === 'ol'
              ? [{ text: afterSlash, checked: extraPatch.listItems?.[0]?.checked }]
              : undefined,
          mediaUrl:
            type === 'media'
              ? '/src/assets/images/persian_cobalt_ceramics_studio_1794840013944.jpg'
              : undefined,
          mediaCaption: type === 'media' ? t('plate.default.media_caption') : undefined,
          mediaWidth: type === 'media' ? 90 : undefined,
          mediaAlign: type === 'media' ? 'center' : undefined,
          ...extraPatch,
        };

        setBlocks((prev) => {
          const next = [...prev];
          next[index] = { ...next[index], content: beforeSlash };
          next.splice(index + 1, 0, newBlock);
          return next;
        });
        closeAllAutocompleteMenus();
        if (type === 'media') {
          openMediaVaultModal({ mode: 'single-block', blockId: newId });
        } else {
          setTimeout(() => focusBlock(newId, 'start'), 10);
        }
      }
    },
    [blocks, closeAllAutocompleteMenus, direction, focusBlock, isLockedByOther, slashMenuState]
  );

  const slashCommands: SlashCommandItem[] = [
    {
      id: 'paragraph',
      label: t('plate.slash.p.label'),
      description: t('plate.slash.p.desc'),
      shortcut: 'p',
      category: 'text',
      icon: Type,
      action: (idx) => transformOrInsertBlock(idx, 'paragraph'),
    },
    {
      id: 'h1',
      label: t('plate.slash.h1.label'),
      description: t('plate.slash.h1.desc'),
      shortcut: '# ',
      category: 'text',
      icon: Heading1,
      action: (idx) => transformOrInsertBlock(idx, 'h1'),
    },
    {
      id: 'h2',
      label: t('plate.slash.h2.label'),
      description: t('plate.slash.h2.desc'),
      shortcut: '## ',
      category: 'text',
      icon: Heading2,
      action: (idx) => transformOrInsertBlock(idx, 'h2'),
    },
    {
      id: 'h3',
      label: t('plate.slash.h3.label'),
      description: t('plate.slash.h3.desc'),
      shortcut: '### ',
      category: 'text',
      icon: Heading3,
      action: (idx) => transformOrInsertBlock(idx, 'h3'),
    },
    {
      id: 'h4',
      label: t('plate.slash.h4.label'),
      description: t('plate.slash.h4.desc'),
      shortcut: '#### ',
      category: 'text',
      icon: Heading3,
      action: (idx) => transformOrInsertBlock(idx, 'h4'),
    },
    {
      id: 'ul',
      label: t('plate.slash.ul.label'),
      description: t('plate.slash.ul.desc'),
      shortcut: '- ',
      category: 'text',
      icon: List,
      action: (idx) => transformOrInsertBlock(idx, 'ul'),
    },
    {
      id: 'todo',
      label: t('plate.slash.todo.label'),
      description: t('plate.slash.todo.desc'),
      shortcut: '- [ ] ',
      category: 'text',
      icon: CheckSquare,
      action: (idx) =>
        transformOrInsertBlock(idx, 'ul', {
          listItems: [{ text: '', checked: false }],
        }),
    },
    {
      id: 'ol',
      label: t('plate.slash.ol.label'),
      description: t('plate.slash.ol.desc'),
      shortcut: '1. ',
      category: 'text',
      icon: ListOrdered,
      action: (idx) => transformOrInsertBlock(idx, 'ol'),
    },
    {
      id: 'blockquote',
      label: t('plate.slash.quote.label'),
      description: t('plate.slash.quote.desc'),
      shortcut: '> ',
      category: 'text',
      icon: Quote,
      action: (idx) => transformOrInsertBlock(idx, 'blockquote'),
    },
    {
      id: 'divider',
      label: t('plate.slash.divider.label'),
      description: t('plate.slash.divider.desc'),
      shortcut: '---',
      category: 'text',
      icon: Minus,
      action: (idx) => transformOrInsertBlock(idx, 'divider'),
    },
    {
      id: 'media-group',
      label: t('plate.slash.grid.label'),
      description: t('plate.slash.grid.desc'),
      shortcut: '/grid',
      category: 'media',
      icon: Grid,
      action: (idx) => {
        closeAllAutocompleteMenus();
        openMediaVaultModal({ mode: 'new-media-group', afterIndex: idx });
      },
    },
    {
      id: 'media',
      label: t('plate.slash.media.label'),
      description: t('plate.slash.media.desc'),
      shortcut: '![[',
      category: 'media',
      icon: Film,
      action: (idx) => transformOrInsertBlock(idx, 'media'),
    },
    {
      id: 'callout',
      label: t('plate.slash.callout.label'),
      description: t('plate.slash.callout.desc'),
      shortcut: '> [!note]',
      category: 'obsidian',
      icon: BookOpen,
      action: (idx) => transformOrInsertBlock(idx, 'callout'),
    },
    {
      id: 'wikilink',
      label: t('plate.slash.wiki.label'),
      description: t('plate.slash.wiki.desc'),
      shortcut: '[[',
      category: 'obsidian',
      icon: Link2,
      action: (idx) => {
        const blk = blocks[idx];
        if (!blk) return;
        closeAllAutocompleteMenus();
        setWikiMenuState({ blockId: blk.id, query: '', selectedIndex: 0 });
      },
    },
    {
      id: 'table',
      label: t('plate.slash.table.label'),
      description: t('plate.slash.table.desc'),
      shortcut: '| col |',
      category: 'obsidian',
      icon: TableIcon,
      action: (idx) => transformOrInsertBlock(idx, 'table'),
    },
    {
      id: 'math',
      label: t('plate.slash.math.label'),
      description: t('plate.slash.math.desc'),
      shortcut: '$$',
      category: 'obsidian',
      icon: Sigma,
      action: (idx) => transformOrInsertBlock(idx, 'math'),
    },
    {
      id: 'mermaid',
      label: t('plate.slash.mermaid.label'),
      description: t('plate.slash.mermaid.desc'),
      shortcut: '```mermaid',
      category: 'obsidian',
      icon: GitBranch,
      action: (idx) => transformOrInsertBlock(idx, 'mermaid'),
    },
    {
      id: 'code',
      label: t('plate.slash.code.label'),
      description: t('plate.slash.code.desc'),
      shortcut: '```',
      category: 'obsidian',
      icon: Code,
      action: (idx) => transformOrInsertBlock(idx, 'code'),
    },
  ];

  const calloutVariants = getCalloutVariants();

  const filteredSlashCommands = slashMenuState
    ? slashCommands.filter(
        (cmd) =>
          cmd.label.toLowerCase().includes(slashMenuState.query.toLowerCase()) ||
          cmd.id.toLowerCase().includes(slashMenuState.query.toLowerCase()) ||
          cmd.description.toLowerCase().includes(slashMenuState.query.toLowerCase())
      )
    : [];

  const filteredWikiPosts = wikiMenuState
    ? allPosts.filter(
        (p) =>
          p.id !== post.id &&
          (p.title.toLowerCase().includes(wikiMenuState.query.toLowerCase()) ||
            p.slug.toLowerCase().includes(wikiMenuState.query.toLowerCase()))
      )
    : [];

  const filteredEmbedAssets = embedMenuState
    ? vaultAssets.filter((a) =>
        a.originalName.toLowerCase().includes(embedMenuState.query.toLowerCase())
      )
    : [];

  const filteredTags = tagMenuState
    ? availableTags.filter((tagItem) =>
        tagItem.name.toLowerCase().includes(tagMenuState.query.toLowerCase())
      )
    : [];

  const filteredCalloutVariants = calloutMenuState
    ? calloutVariants.filter(
        (c) =>
          c.variant.includes(calloutMenuState.query.toLowerCase()) ||
          c.description.toLowerCase().includes(calloutMenuState.query.toLowerCase())
      )
    : [];

  const handleBlockTextChange = (
    block: PlateBlock,
    index: number,
    val: string,
    textareaEl?: HTMLTextAreaElement | null
  ) => {
    if (isLockedByOther) return;

    const textarea = textareaEl || (blockInputRefs.current[block.id] as HTMLTextAreaElement | null);
    const cursorPos = textarea ? textarea.selectionStart : val.length;
    const textBeforeCursor = val.slice(0, cursorPos);

    if (
      block.type === 'paragraph' ||
      block.type === 'h1' ||
      block.type === 'h2' ||
      block.type === 'h3' ||
      block.type === 'h4' ||
      block.type === 'h5' ||
      block.type === 'h6'
    ) {
      if (val.startsWith('###### ')) {
        updateBlock(block.id, { type: 'h6', content: val.slice(7) });
        return;
      }
      if (val.startsWith('##### ')) {
        updateBlock(block.id, { type: 'h5', content: val.slice(6) });
        return;
      }
      if (val.startsWith('#### ')) {
        updateBlock(block.id, { type: 'h4', content: val.slice(5) });
        return;
      }
      if (val.startsWith('### ')) {
        updateBlock(block.id, { type: 'h3', content: val.slice(4) });
        return;
      }
      if (val.startsWith('## ')) {
        updateBlock(block.id, { type: 'h2', content: val.slice(3) });
        return;
      }
      if (val.startsWith('# ')) {
        updateBlock(block.id, { type: 'h1', content: val.slice(2) });
        return;
      }
    }

    if (block.type === 'paragraph') {
      if (/^>\s*\[!([a-zA-Z]+)\][-+]?\s/.test(val)) {
        const m = val.match(/^>\s*\[!([a-zA-Z]+)\][-+]?\s(.*)$/);
        const rawType = (m?.[1] || 'note').toLowerCase();
        const rest = m?.[2] || '';
        const validVariants: CalloutVariant[] = [
          'note',
          'info',
          'tip',
          'success',
          'warning',
          'danger',
          'quote',
          'example',
          'bug',
        ];
        updateBlock(block.id, {
          type: 'callout',
          calloutVariant: validVariants.includes(rawType as CalloutVariant)
            ? (rawType as CalloutVariant)
            : 'note',
          calloutTitle: rest || rawType.charAt(0).toUpperCase() + rawType.slice(1),
          content: '',
        });
        closeAllAutocompleteMenus();
        return;
      }

      if (val.startsWith('> ') && !val.startsWith('> [')) {
        updateBlock(block.id, { type: 'blockquote', content: val.slice(2) });
        return;
      }

      if (/^(?:[-*+]\s+)?\[([ xX])?\]\s/.test(val)) {
        const m = val.match(/^(?:[-*+]\s+)?\[([ xX])?\]\s(.*)$/);
        const checked = (m?.[1] || '').toLowerCase() === 'x';
        const rest = m?.[2] || '';
        updateBlock(block.id, {
          type: 'ul',
          listItems: [{ text: rest, checked }],
          content: rest,
        });
        return;
      }

      if ((val.startsWith('- ') || val.startsWith('* ') || val.startsWith('+ ')) && !val.startsWith('- [')) {
        updateBlock(block.id, {
          type: 'ul',
          listItems: [{ text: val.slice(2) }],
          content: val.slice(2),
        });
        return;
      }

      if (/^\d+\.\s/.test(val)) {
        const rest = val.replace(/^\d+\.\s/, '');
        updateBlock(block.id, {
          type: 'ol',
          listItems: [{ text: rest }],
          content: rest,
        });
        return;
      }

      if (val.trim() === '---' || val.trim() === '***' || val.trim() === '___') {
        transformOrInsertBlock(index, 'divider');
        return;
      }

      if (val.trim() === '$$') {
        transformOrInsertBlock(index, 'math');
        return;
      }

      if (val.trim() === '```mermaid') {
        transformOrInsertBlock(index, 'mermaid');
        return;
      }

      if (/^(?:```|~~~)[a-zA-Z0-9_-]*\s$/.test(val) || val.trim() === '```' || val.trim() === '~~~') {
        const lang = val.trim().slice(3).trim() || 'typescript';
        transformOrInsertBlock(index, 'code', { language: lang });
        return;
      }

      if (/^\|.+\|.+\|\s*$/.test(val.trim())) {
        const headers = val
          .trim()
          .replace(/^\||\|$/g, '')
          .split('|')
          .map((c) => c.trim());
        if (headers.length >= 2) {
          transformOrInsertBlock(index, 'table', {
            tableRows: [headers, Array(headers.length).fill('')],
          });
          return;
        }
      }
    }

    updateBlock(block.id, { content: val });

    const calloutMatch = val.match(/^>\s*\[!([a-zA-Z]*)$/);
    if (calloutMatch) {
      setCalloutMenuState({
        blockId: block.id,
        query: calloutMatch[1] || '',
        selectedIndex: 0,
      });
      setSlashMenuState(null);
      setWikiMenuState(null);
      setEmbedMenuState(null);
      setTagMenuState(null);
      return;
    } else if (calloutMenuState?.blockId === block.id) {
      setCalloutMenuState(null);
    }

    const embedMatch = val.match(/!\[\[([^\]]*)$/);
    if (embedMatch) {
      setEmbedMenuState({
        blockId: block.id,
        blockIndex: index,
        query: embedMatch[1] || '',
        selectedIndex: 0,
      });
      setWikiMenuState(null);
      setSlashMenuState(null);
      setTagMenuState(null);
      return;
    } else if (embedMenuState?.blockId === block.id) {
      setEmbedMenuState(null);
    }

    const wikiMatch = val.match(/(?:^|[^!])\[\[([^\]]*)$/);
    if (wikiMatch) {
      setWikiMenuState({
        blockId: block.id,
        query: wikiMatch[1] || '',
        selectedIndex: 0,
      });
      setSlashMenuState(null);
      setEmbedMenuState(null);
      setTagMenuState(null);
      return;
    } else if (wikiMenuState?.blockId === block.id) {
      setWikiMenuState(null);
    }

    const slashMatch =
      textBeforeCursor.match(/(?:^|\s|[([{"'«،,.:;!?-])\/([^\s/]*)$/) ||
      textBeforeCursor.match(/\/([^\s/]*)$/);

    if (slashMatch) {
      const slashIndex = textBeforeCursor.lastIndexOf('/');
      const isDismissed =
        dismissedSlashRef.current &&
        dismissedSlashRef.current.blockId === block.id &&
        dismissedSlashRef.current.slashIndex === slashIndex;

      if (!isDismissed) {
        const query = slashMatch[1] || '';
        const isRtl =
          block.direction === 'RTL' ||
          (block.direction !== 'LTR' && direction === 'RTL');

        const pos = textarea
          ? computeSlashMenuPosition(textarea, slashIndex + 1, isRtl)
          : { top: 32, left: 8 };

        setSlashMenuState({
          blockId: block.id,
          blockIndex: index,
          query,
          selectedIndex: 0,
          slashIndex,
          position: pos,
        });
        setTagMenuState(null);
        return;
      }
    } else if (slashMenuState?.blockId === block.id) {
      setSlashMenuState(null);
    }

    if (
      dismissedSlashRef.current &&
      dismissedSlashRef.current.blockId === block.id &&
      (val.charAt(dismissedSlashRef.current.slashIndex) !== '/' ||
        dismissedSlashRef.current.slashIndex >= val.length)
    ) {
      dismissedSlashRef.current = null;
    }

    const tagMatch = val.match(/(?:^|\s)#([A-Za-z0-9_/-]+)$/);
    if (tagMatch) {
      setTagMenuState({
        blockId: block.id,
        query: tagMatch[1] || '',
        selectedIndex: 0,
      });
      return;
    } else if (tagMenuState?.blockId === block.id) {
      setTagMenuState(null);
    }
  };

  const handleBlockKeyDown = (
    e: React.KeyboardEvent<HTMLTextAreaElement>,
    block: PlateBlock,
    index: number
  ) => {
    if (isLockedByOther) return;

    if (calloutMenuState && calloutMenuState.blockId === block.id) {
      const total = Math.max(1, filteredCalloutVariants.length);
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setCalloutMenuState((prev) =>
          prev ? { ...prev, selectedIndex: (prev.selectedIndex + 1) % total } : null
        );
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setCalloutMenuState((prev) =>
          prev ? { ...prev, selectedIndex: (prev.selectedIndex - 1 + total) % total } : null
        );
        return;
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault();
        const chosen = filteredCalloutVariants[calloutMenuState.selectedIndex];
        if (chosen) {
          updateBlock(block.id, {
            type: 'callout',
            calloutVariant: chosen.variant,
            calloutTitle: chosen.variant.charAt(0).toUpperCase() + chosen.variant.slice(1),
            content: '',
          });
        }
        setCalloutMenuState(null);
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        setCalloutMenuState(null);
        return;
      }
    }

    if (embedMenuState && embedMenuState.blockId === block.id) {
      const totalOptions = 1 + filteredEmbedAssets.length;
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setEmbedMenuState((prev) =>
          prev ? { ...prev, selectedIndex: (prev.selectedIndex + 1) % totalOptions } : null
        );
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setEmbedMenuState((prev) =>
          prev
            ? { ...prev, selectedIndex: (prev.selectedIndex - 1 + totalOptions) % totalOptions }
            : null
        );
        return;
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault();
        if (embedMenuState.selectedIndex === 0) {
          const targetBlkId = block.id;
          const targetIdx = index;
          setEmbedMenuState(null);
          openMediaVaultModal({
            mode: 'inline-embed',
            blockId: targetBlkId,
            blockIndex: targetIdx,
          });
        } else {
          const chosenAsset = filteredEmbedAssets[embedMenuState.selectedIndex - 1];
          if (chosenAsset) {
            insertMediaEmbedIntoBlock(block.id, index, chosenAsset);
          }
        }
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        setEmbedMenuState(null);
        return;
      }
    }

    if (slashMenuState && slashMenuState.blockId === block.id) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSlashMenuState((prev) => {
          if (!prev) return null;
          const total = filteredSlashCommands.length;
          if (total === 0) return prev;
          return {
            ...prev,
            selectedIndex: (prev.selectedIndex + 1) % total,
          };
        });
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSlashMenuState((prev) => {
          if (!prev) return null;
          const total = filteredSlashCommands.length;
          if (total === 0) return prev;
          return {
            ...prev,
            selectedIndex: (prev.selectedIndex - 1 + total) % total,
          };
        });
        return;
      }
      if (e.key === 'Home') {
        e.preventDefault();
        setSlashMenuState((prev) => (prev ? { ...prev, selectedIndex: 0 } : null));
        return;
      }
      if (e.key === 'End') {
        e.preventDefault();
        setSlashMenuState((prev) =>
          prev
            ? { ...prev, selectedIndex: Math.max(0, filteredSlashCommands.length - 1) }
            : null
        );
        return;
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault();
        const chosen = filteredSlashCommands[slashMenuState.selectedIndex];
        if (chosen) {
          chosen.action(index);
        } else {
          setSlashMenuState(null);
        }
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        dismissedSlashRef.current = {
          blockId: slashMenuState.blockId,
          slashIndex: slashMenuState.slashIndex,
        };
        setSlashMenuState(null);
        return;
      }
    }

    if (wikiMenuState && wikiMenuState.blockId === block.id) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setWikiMenuState((prev) =>
          prev
            ? {
                ...prev,
                selectedIndex:
                  filteredWikiPosts.length > 0
                    ? (prev.selectedIndex + 1) % filteredWikiPosts.length
                    : 0,
              }
            : null
        );
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setWikiMenuState((prev) =>
          prev
            ? {
                ...prev,
                selectedIndex:
                  filteredWikiPosts.length > 0
                    ? (prev.selectedIndex - 1 + filteredWikiPosts.length) %
                      filteredWikiPosts.length
                    : 0,
              }
            : null
        );
        return;
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault();
        const chosenPost = filteredWikiPosts[wikiMenuState.selectedIndex];
        if (chosenPost) {
          insertWikiLinkIntoBlock(block.id, chosenPost);
        } else {
          setWikiMenuState(null);
        }
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        setWikiMenuState(null);
        return;
      }
    }

    if (tagMenuState && tagMenuState.blockId === block.id) {
      const total = Math.max(1, filteredTags.length);
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setTagMenuState((prev) =>
          prev ? { ...prev, selectedIndex: (prev.selectedIndex + 1) % total } : null
        );
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setTagMenuState((prev) =>
          prev ? { ...prev, selectedIndex: (prev.selectedIndex - 1 + total) % total } : null
        );
        return;
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault();
        const chosenTag = filteredTags[tagMenuState.selectedIndex]?.name || tagMenuState.query;
        if (chosenTag) {
          insertHashtagIntoBlock(block.id, chosenTag);
        } else {
          setTagMenuState(null);
        }
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        setTagMenuState(null);
        return;
      }
    }

    if (e.metaKey || e.ctrlKey) {
      const target = e.currentTarget;
      const start = target.selectionStart ?? 0;
      const end = target.selectionEnd ?? 0;
      const key = e.key.toLowerCase();

      if (e.shiftKey && key === 's') {
        e.preventDefault();
        wrapSelectionWithTokens(block.id, start, end, '~~');
        return;
      }
      if (e.shiftKey && key === 'h') {
        e.preventDefault();
        wrapSelectionWithTokens(block.id, start, end, '==');
        return;
      }
      if (!e.shiftKey && key === 'b') {
        e.preventDefault();
        wrapSelectionWithTokens(block.id, start, end, '**');
        return;
      }
      if (!e.shiftKey && key === 'i') {
        e.preventDefault();
        wrapSelectionWithTokens(block.id, start, end, '*');
        return;
      }
      if (!e.shiftKey && key === 'e') {
        e.preventDefault();
        wrapSelectionWithTokens(block.id, start, end, '`');
        return;
      }
      if (!e.shiftKey && key === 'm') {
        e.preventDefault();
        wrapSelectionWithTokens(block.id, start, end, '$');
        return;
      }
      if (!e.shiftKey && key === 'k') {
        e.preventDefault();
        const selected = block.content.slice(start, end) || 'link text';
        const before = block.content.slice(0, start);
        const after = block.content.slice(end);
        const replacement = `[${selected}](https://)`;
        updateBlock(block.id, { content: `${before}${replacement}${after}` });
        setTimeout(() => focusBlock(block.id, start + replacement.length - 1), 10);
        return;
      }
    }

    if (
      e.key === 'Enter' &&
      !e.shiftKey &&
      (block.type === 'paragraph' ||
        block.type === 'h1' ||
        block.type === 'h2' ||
        block.type === 'h3' ||
        block.type === 'h4' ||
        block.type === 'h5' ||
        block.type === 'h6' ||
        block.type === 'blockquote')
    ) {
      e.preventDefault();
      const target = e.currentTarget;
      const cursor = target.selectionStart ?? block.content.length;
      const beforeText = block.content.slice(0, cursor);
      const afterText = block.content.slice(cursor);
      const newBlockId = `blk-${Math.random().toString(36).slice(2, 8)}`;

      setBlocks((prev) => {
        const next = [...prev];
        next[index] = { ...block, content: beforeText };
        next.splice(index + 1, 0, {
          id: newBlockId,
          type: 'paragraph',
          content: afterText,
          direction: block.direction || direction,
          justify: block.justify,
        });
        return next;
      });
      setTimeout(() => focusBlock(newBlockId, 'start'), 10);
      return;
    }

    if (e.key === 'Backspace') {
      const target = e.currentTarget;
      const cursor = target.selectionStart ?? 0;
      const selEnd = target.selectionEnd ?? 0;
      if (cursor === 0 && selEnd === 0) {
        if (block.type !== 'paragraph') {
          e.preventDefault();
          updateBlock(block.id, { type: 'paragraph' });
          return;
        }
        if (index > 0) {
          e.preventDefault();
          const prevBlock = blocks[index - 1];
          if (
            prevBlock.type === 'paragraph' ||
            prevBlock.type === 'h1' ||
            prevBlock.type === 'h2' ||
            prevBlock.type === 'h3' ||
            prevBlock.type === 'h4' ||
            prevBlock.type === 'h5' ||
            prevBlock.type === 'h6' ||
            prevBlock.type === 'blockquote'
          ) {
            const joinPos = prevBlock.content.length;
            const mergedContent = prevBlock.content + block.content;
            setBlocks((prev) => {
              const next = [...prev];
              next[index - 1] = { ...prevBlock, content: mergedContent };
              next.splice(index, 1);
              return next;
            });
            setTimeout(() => focusBlock(prevBlock.id, joinPos), 10);
          } else if (!block.content) {
            setBlocks((prev) => prev.filter((_, i) => i !== index));
            setTimeout(() => focusBlock(prevBlock.id, 'end'), 10);
          }
          return;
        }
      }
    }

    if (e.key === 'ArrowUp') {
      const target = e.currentTarget;
      if ((target.selectionStart ?? 0) === 0 && index > 0) {
        e.preventDefault();
        focusBlock(blocks[index - 1].id, 'end');
      } else if ((target.selectionStart ?? 0) === 0 && index === 0) {
        e.preventDefault();
        titleInputRef.current?.focus();
      }
    }

    if (e.key === 'ArrowDown') {
      const target = e.currentTarget;
      if ((target.selectionEnd ?? 0) === block.content.length && index < blocks.length - 1) {
        e.preventDefault();
        focusBlock(blocks[index + 1].id, 'start');
      }
    }
  };

  const wrapSelectionWithTokens = (
    blockId: string,
    start: number,
    end: number,
    token: string
  ) => {
    const blk = blocks.find((b) => b.id === blockId);
    if (!blk) return;
    const before = blk.content.slice(0, start);
    const selected = blk.content.slice(start, end);
    const after = blk.content.slice(end);
    updateBlock(blockId, {
      content: `${before}${token}${selected}${token}${after}`,
    });
    setSelectionRange(null);
    const nextCursor = selected.length > 0 ? end + token.length * 2 : start + token.length;
    setTimeout(() => focusBlock(blockId, nextCursor), 10);
  };

  const insertWikiLinkIntoBlock = (blockId: string, targetPost: PostRecord) => {
    if (isLockedByOther) return;
    const blk = blocks.find((b) => b.id === blockId);
    if (!blk) return;
    const cleaned = blk.content.replace(/\[\[[^\]]*$/, '');
    const updated = `${cleaned}[[${targetPost.title}]] `;
    updateBlock(blockId, { content: updated });
    setWikiMenuState(null);
    setTimeout(() => focusBlock(blockId, 'end'), 10);
  };

  const insertMediaEmbedIntoBlock = (
    blockId: string,
    blockIndex: number,
    asset: MediaAssetRecord
  ) => {
    if (isLockedByOther) return;
    const blk = blocks.find((b) => b.id === blockId);
    if (!blk) return;
    const cleaned = blk.content.replace(/!\[\[[^\]]*$/, '').trim();
    const caption = asset.originalName.replace(/\.[^.]+$/, '').replace(/[-_]/g, ' ');

    if (!cleaned && blk.type === 'paragraph') {
      updateBlock(blockId, {
        type: 'media',
        mediaUrl: asset.publicUrl,
        mediaAssetId: asset.id,
        mediaCaption: caption,
        mediaAlt: asset.originalName,
        mediaWidth: 100,
        mediaAlign: 'center',
        content: caption,
      });
    } else {
      updateBlock(blockId, { content: cleaned });
      const newMediaId = `blk-${Math.random().toString(36).slice(2, 8)}`;
      setBlocks((prev) => {
        const next = [...prev];
        next.splice(blockIndex + 1, 0, {
          id: newMediaId,
          type: 'media',
          mediaUrl: asset.publicUrl,
          mediaAssetId: asset.id,
          mediaCaption: caption,
          mediaAlt: asset.originalName,
          mediaWidth: 100,
          mediaAlign: 'center',
          content: caption,
          direction,
        });
        return next;
      });
    }
    setEmbedMenuState(null);
  };

  const insertHashtagIntoBlock = (blockId: string, tagName: string) => {
    if (isLockedByOther) return;
    const blk = blocks.find((b) => b.id === blockId);
    if (!blk) return;
    const normalizedTag = tagName.replace(/^#/, '').trim();
    const cleaned = blk.content.replace(/#[A-Za-z0-9_/-]*$/, '');
    updateBlock(blockId, { content: `${cleaned}#${normalizedTag.replace(/\s+/g, '-')} ` });
    if (normalizedTag && !selectedTags.includes(normalizedTag)) {
      setSelectedTags((prev) => [...prev, normalizedTag]);
    }
    setTagMenuState(null);
    setTimeout(() => focusBlock(blockId, 'end'), 10);
  };

  const removeBlock = (index: number) => {
    if (isLockedByOther) return;
    if (blocks.length <= 1) {
      updateBlock(blocks[0].id, { type: 'paragraph', content: '' });
      return;
    }
    const prevId = blocks[Math.max(0, index - 1)]?.id;
    setBlocks((prev) => prev.filter((_, i) => i !== index));
    setGutterMenuBlockId(null);
    if (prevId) setTimeout(() => focusBlock(prevId, 'end'), 10);
  };

  const duplicateBlock = (index: number) => {
    if (isLockedByOther) return;
    const source = blocks[index];
    if (!source) return;
    const copyId = `blk-${Math.random().toString(36).slice(2, 8)}`;
    const copyBlock: PlateBlock = {
      ...JSON.parse(JSON.stringify(source)),
      id: copyId,
    };
    setBlocks((prev) => {
      const next = [...prev];
      next.splice(index + 1, 0, copyBlock);
      return next;
    });
    setGutterMenuBlockId(null);
    setTimeout(() => focusBlock(copyId, 'end'), 10);
  };

  const moveBlock = (index: number, delta: -1 | 1) => {
    if (isLockedByOther) return;
    const target = index + delta;
    if (target < 0 || target >= blocks.length) return;
    setBlocks((prev) => {
      const next = [...prev];
      const [item] = next.splice(index, 1);
      next.splice(target, 0, item);
      return next;
    });
    setGutterMenuBlockId(null);
  };

  const handleUploadNewMediaToMinio = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;
    setIsUploadingMedia(true);

    try {
      let lastUploadedAsset: MediaAssetRecord | null = null;
      for (let i = 0; i < fileList.length; i++) {
        const file = fileList[i];
        const uploaded = await uploadMediaFileToMinio(file, {
          postId: post.id,
          usageContext: 'editor-upload',
        });
        if (uploaded && uploaded.asset) {
          const newRecord: MediaAssetRecord = {
            ...uploaded.asset,
            linkedPosts: [],
          };
          lastUploadedAsset = newRecord;
          setVaultAssets((prev) => {
            const exists = prev.some((a) => a.id === newRecord.id);
            return exists ? prev : [newRecord, ...prev];
          });
        }
      }

      if (lastUploadedAsset && fileList.length === 1 && mediaModalTarget) {
        if (mediaModalTarget.mode === 'inline-embed') {
          insertMediaEmbedIntoBlock(
            mediaModalTarget.blockId,
            mediaModalTarget.blockIndex,
            lastUploadedAsset
          );
          setMediaModalOpen(false);
        } else if (mediaModalTarget.mode === 'single-block') {
          applySelectedVaultAsset(lastUploadedAsset);
        }
      }
    } finally {
      setIsUploadingMedia(false);
      if (e.target) e.target.value = '';
    }
  };

  const applySelectedVaultAsset = (asset: MediaAssetRecord) => {
    if (!mediaModalTarget) return;
    if (mediaModalTarget.mode === 'cover') {
      setCoverImage(asset.publicUrl);
      setMediaModalOpen(false);
    } else if (mediaModalTarget.mode === 'single-block') {
      updateBlock(mediaModalTarget.blockId, {
        mediaUrl: asset.publicUrl,
        mediaAssetId: asset.id,
        mediaCaption: asset.originalName.replace(/\.[^.]+$/, '').replace(/[-_]/g, ' '),
        mediaAlt: asset.originalName,
      });
      setMediaModalOpen(false);
    } else if (mediaModalTarget.mode === 'inline-embed') {
      insertMediaEmbedIntoBlock(
        mediaModalTarget.blockId,
        mediaModalTarget.blockIndex,
        asset
      );
      setMediaModalOpen(false);
    } else if (mediaModalTarget.mode === 'media-group') {
      const blk = blocks.find((b) => b.id === mediaModalTarget.blockId);
      if (blk) {
        const nextItems: MediaGroupItem[] = [
          ...(blk.mediaItems || []),
          {
            id: `mitem-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
            mediaAssetId: asset.id,
            url: asset.publicUrl,
            caption: asset.originalName.replace(/\.[^.]+$/, '').replace(/[-_]/g, ' '),
            alt: asset.originalName,
            originalName: asset.originalName,
            sha256Hash: asset.sha256Hash,
            mimeType: asset.mimeType,
          },
        ];
        updateBlock(blk.id, { mediaItems: nextItems });
      }
      setMediaModalOpen(false);
    }
  };

  const createMediaGroupFromSelection = () => {
    const chosen = vaultAssets.filter((a) => selectedForGroup.includes(a.id));
    if (chosen.length === 0) return;
    const afterIndex =
      mediaModalTarget?.mode === 'new-media-group'
        ? mediaModalTarget.afterIndex
        : blocks.length - 1;

    const newGroupBlock: PlateBlock = {
      id: `mgrp-${Date.now()}`,
      type: 'media-group',
      content: `${chosen.length} media attachments`,
      mediaItems: chosen.map((a, idx) => ({
        id: `mitem-${a.id}-${idx}`,
        mediaAssetId: a.id,
        url: a.publicUrl,
        caption: `${a.originalName.replace(/\.[^.]+$/, '').replace(/[-_]/g, ' ')}`,
        alt: a.originalName,
        originalName: a.originalName,
        sha256Hash: a.sha256Hash,
        mimeType: a.mimeType,
      })),
    };
    setBlocks((prev) => {
      const next = [...prev];
      next.splice(afterIndex + 1, 0, newGroupBlock);
      return next;
    });
    setMediaModalOpen(false);
  };

  const populatedFieldCount = fieldDefinitions.filter(
    (f) => fields[f.name] !== undefined && fields[f.name] !== null && fields[f.name] !== ''
  ).length;

  return (
    <div
      className="min-h-screen bg-[#F8FAFC] dark:bg-[#0B111E] font-sans-ui pb-32"
      onClick={() => {
        if (gutterMenuBlockId) setGutterMenuBlockId(null);
        if (moreMenuOpen) setMoreMenuOpen(false);
      }}
    >
      {/* CONCURRENCY LOCK BANNER */}
      {isLockedByOther && lockHolder && (
        <div className="bg-[#CA8A04]/15 border-b border-[#CA8A04]/40 px-6 py-2.5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 text-xs text-[#A16207] dark:text-[#EAB308]">
            <Lock className="w-4 h-4 shrink-0" />
            <span>
              {t('plate.lock.banner_text', {
                name: lockHolder.displayName,
                username: lockHolder.username,
              })}
            </span>
          </div>
          <button
            type="button"
            onClick={handleForceTakeover}
            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-[#1E40AF] text-white text-xs font-medium hover:bg-[#1E3A8A] transition-colors whitespace-nowrap shrink-0"
          >
            <Unlock className="w-3.5 h-3.5" />
            <span>{t('plate.lock.takeover_btn')}</span>
          </button>
        </div>
      )}

      {/* MINIMAL STICKY DOCUMENT HEADER */}
      <div className="sticky top-[68px] z-20 border-b border-[#E2E8F0] dark:border-[#1E293B] bg-[#F8FAFC]/95 dark:bg-[#0B111E]/95 backdrop-blur-md px-6 py-2">
        <div className="max-w-5xl mx-auto flex flex-wrap items-center justify-between gap-3">
          {/* Left: Back + Concurrency Badge + Auto-save Status */}
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onBackToDashboard}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium text-[#475569] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-white hover:bg-[#F1F5F9] dark:hover:bg-[#111A2E] transition-colors whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>{t('plate.header.back_to_list')}</span>
            </button>

            <span className="text-[#E2E8F0] dark:text-[#1E293B]">/</span>

            <div
              className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[11px] font-medium border ${
                isLockedByOther
                  ? 'border-[#CA8A04]/50 bg-[#CA8A04]/10 text-[#A16207] dark:text-[#EAB308]'
                  : 'border-emerald-600/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
              }`}
            >
              <Lock className="w-2.5 h-2.5" />
              <span>
                {isLockedByOther
                  ? t('plate.header.editing_by', { name: lockHolder?.displayName || '' })
                  : t('plate.header.editing_by', { name: currentUser.displayName })}
              </span>
            </div>

            <span className="text-[11px] text-[#64748B]  hidden md:inline">
              {saveState === 'saving'
                ? t('common.saving')
                : saveState === 'unsaved'
                ? t('plate.header.unsaved')
                : saveState === 'locked'
                ? t('plate.header.readonly')
                : t('plate.header.saved_at', { time: lastSavedTime })}
            </span>
          </div>

          {/* Center: Mode Tabs Component + More Menu */}
          <div className="flex items-center gap-1.5">
            <div className="flex items-center gap-1 p-0.5 rounded-lg bg-[#F1F5F9] dark:bg-[#111A2E] border border-[#E2E8F0] dark:border-[#1E293B]">
              <button
                type="button"
                onClick={() => setEditorMode('write')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  editorMode === 'write'
                    ? 'bg-[#F8FAFC] dark:bg-[#0B111E] text-[#1E40AF] dark:text-[#38BDF8] shadow-2xs'
                    : 'text-[#64748B] hover:text-[#0F172A] dark:hover:text-white'
                }`}
              >
                <Edit3 className="w-3 h-3" />
                <span>{t('plate.mode.write')}</span>
              </button>
              <button
                type="button"
                onClick={() => setEditorMode('preview')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  editorMode === 'preview'
                    ? 'bg-[#F8FAFC] dark:bg-[#0B111E] text-[#1E40AF] dark:text-[#38BDF8] shadow-2xs'
                    : 'text-[#64748B] hover:text-[#0F172A] dark:hover:text-white'
                }`}
              >
                <Eye className="w-3 h-3" />
                <span>{t('plate.mode.preview')}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setRawMdDraft(blocksToObsidianMarkdown(title, blocks, fields, selectedTags));
                  setEditorMode('markdown');
                }}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  editorMode === 'markdown'
                    ? 'bg-[#F8FAFC] dark:bg-[#0B111E] text-[#1E40AF] dark:text-[#38BDF8] shadow-2xs'
                    : 'text-[#64748B] hover:text-[#0F172A] dark:hover:text-white'
                }`}
              >
                <FileCode className="w-3 h-3" />
                <span>{t('plate.mode.markdown')}</span>
              </button>
            </div>

            <div className="relative" onClick={(e) => e.stopPropagation()}>
              <button
                type="button"
                onClick={() => setMoreMenuOpen((prev) => !prev)}
                className={`inline-flex items-center gap-1 px-2 py-1.5 rounded-lg border text-xs font-medium transition-colors ${
                  moreMenuOpen
                    ? 'border-[#1E40AF] bg-[#1E40AF]/10 text-[#1E40AF] dark:text-[#38BDF8]'
                    : 'border-[#E2E8F0] dark:border-[#1E293B] bg-[#F1F5F9] dark:bg-[#111A2E] text-[#475569] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-white'
                }`}
              >
                <MoreHorizontal className="w-4 h-4" />
              </button>

              {moreMenuOpen && (
                <div className="absolute right-0 sm:left-0 top-full mt-1.5 z-50 w-64 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F8FAFC] dark:bg-[#0B111E] shadow-2xl p-1.5 font-sans-ui text-xs space-y-1">
                  <button
                    type="button"
                    onClick={() => setDirection((d) => (d === 'RTL' ? 'LTR' : 'RTL'))}
                    className="w-full px-2.5 py-2 rounded-lg hover:bg-[#F1F5F9] dark:hover:bg-[#111A2E] flex items-center justify-between transition-colors"
                  >
                    <span className="flex items-center gap-2 text-[#0F172A] dark:text-[#F1F5F9]">
                      <Languages className="w-3.5 h-3.5 text-[#1E40AF] dark:text-[#38BDF8]" />
                      <span>{t('plate.menu.direction')}</span>
                    </span>
                    <span className=" px-1.5 py-0.5 rounded bg-[#E2E8F0] dark:bg-[#1E293B] text-[#1E40AF] dark:text-[#38BDF8] font-semibold">
                      {direction === 'RTL' ? t('reader.direction_rtl') : t('reader.direction_ltr')}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setJustifyParagraphs((j) => !j)}
                    className="w-full px-2.5 py-2 rounded-lg hover:bg-[#F1F5F9] dark:hover:bg-[#111A2E] flex items-center justify-between transition-colors"
                  >
                    <span className="flex items-center gap-2 text-[#0F172A] dark:text-[#F1F5F9]">
                      {justifyParagraphs ? (
                        <AlignJustify className="w-3.5 h-3.5 text-[#1E40AF] dark:text-[#38BDF8]" />
                      ) : (
                        <AlignLeft className="w-3.5 h-3.5 text-[#64748B]" />
                      )}
                      <span>{t('reader.justify_on')}</span>
                    </span>
                    <span
                      className={` px-1.5 py-0.5 rounded ${
                        justifyParagraphs
                          ? 'bg-[#1E40AF]/15 text-[#1E40AF] dark:text-[#38BDF8] font-semibold'
                          : 'bg-[#E2E8F0] dark:bg-[#1E293B] text-[#64748B]'
                      }`}
                    >
                      {justifyParagraphs ? 'ON' : 'OFF'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setPropertiesExpanded((v) => !v);
                      setMoreMenuOpen(false);
                    }}
                    className="w-full px-2.5 py-2 rounded-lg hover:bg-[#F1F5F9] dark:hover:bg-[#111A2E] flex items-center justify-between transition-colors"
                  >
                    <span className="text-[#0F172A] dark:text-[#F1F5F9]">
                      {t('plate.menu.properties')}
                    </span>
                  </button>

                  <div className="border-t border-[#E2E8F0] dark:border-[#1E293B] my-1 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setShortcutsGuideOpen((v) => !v);
                        setMoreMenuOpen(false);
                      }}
                      className="w-full px-2.5 py-2 rounded-lg hover:bg-[#F1F5F9] dark:hover:bg-[#111A2E] flex items-center justify-between text-[#1E40AF] dark:text-[#38BDF8] font-medium"
                    >
                      <span className="flex items-center gap-2">
                        <Keyboard className="w-3.5 h-3.5" />
                        <span>{t('plate.menu.shortcuts')}</span>
                      </span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Right: Test Peer Lock + Draft/Released Status + Save */}
          <div className="flex items-center gap-2">
            {!isLockedByOther && (
              <button
                type="button"
                onClick={handleSimulatePeerLock}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-[#E2E8F0] dark:border-[#1E293B] text-[11px] text-[#64748B] hover:text-[#0F172A] dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
              >
                <Users className="w-3 h-3 text-[#CA8A04]" />
                <span className="hidden lg:inline">{t('plate.header.simulate_lock')}</span>
              </button>
            )}

            <select
              value={status}
              disabled={isLockedByOther}
              onChange={(e) => setStatus(e.target.value as PostStatus)}
              className="px-2.5 py-1 rounded-lg border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F1F5F9] dark:bg-[#111A2E] text-xs font-medium"
            >
              <option value="DRAFT">{t('editor.status.draft')}</option>
              {!offlineModeActive && currentUser.id !== 'usr-local-vault' && (
                <option value="PENDING_REVIEW">{t('editor.status.pending_review')}</option>
              )}
              {status === 'REJECTED' && (
                <option value="REJECTED">{t('editor.status.rejected')}</option>
              )}
              {(isLocalOrAdmin || status === 'RELEASED') && (
                <option value="RELEASED">{t('editor.status.released')}</option>
              )}
            </select>

            {!isLocalOrAdmin && (status === 'DRAFT' || status === 'REJECTED') && (
              <button
                type="button"
                disabled={isLockedByOther}
                onClick={() => setStatus('PENDING_REVIEW')}
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-[#1E40AF] text-white text-xs font-medium hover:bg-[#1E3A8A] disabled:opacity-40 transition-colors whitespace-nowrap shrink-0"
              >
                <CheckCircle2 className="w-3 h-3" />
                <span>{t('editor.action.submit_review')}</span>
              </button>
            )}

            <button
              type="button"
              disabled={isLockedByOther}
              onClick={() => saveChanges(false)}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-[#1E40AF] text-white text-xs font-medium hover:bg-[#1E3A8A] disabled:opacity-40 transition-colors whitespace-nowrap shrink-0"
            >
              <Save className="w-3 h-3" />
              <span>{t('common.save')}</span>
            </button>
          </div>
        </div>
      </div>

      {/* EDITORIAL MODERATION STATUS & FEEDBACK BANNER */}
      {(status === 'PENDING_REVIEW' || status === 'REJECTED' || post.reviewNote) && (
        <div
          className={`border-b px-6 py-2.5 text-xs ${
            status === 'REJECTED'
              ? 'bg-red-500/10 border-red-500/30 text-red-900 dark:text-red-200'
              : 'bg-[#1E40AF]/10 border-[#1E40AF]/30 text-[#1E40AF] dark:text-[#38BDF8]'
          }`}
          dir="rtl"
        >
          <div className="max-w-4xl mx-auto flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Info className="w-4 h-4 shrink-0" />
              <span>
                {status === 'PENDING_REVIEW'
                  ? t('plate.moderation.pending_notice')
                  : post.reviewNote || t('editor.status.rejected')}
              </span>
            </div>

            {status === 'REJECTED' && !isLockedByOther && (
              <button
                type="button"
                onClick={() => setStatus('PENDING_REVIEW')}
                className="px-3 py-1 rounded-lg bg-[#1E40AF] text-white text-xs font-semibold hover:bg-[#1E3A8A] transition-colors whitespace-nowrap shrink-0"
              >
                {t('editor.action.submit_review')}
              </button>
            )}
          </div>
        </div>
      )}

      {/* COLLAPSIBLE MARKDOWN & OBSIDIAN KEYBOARD TRIGGERS BAR */}
      {shortcutsGuideOpen && (
        <div className="border-b border-[#E2E8F0] dark:border-[#1E293B] bg-[#F1F5F9] dark:bg-[#111A2E] px-6 py-3">
          <div className="max-w-4xl mx-auto flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5  text-[11px] text-[#475569] dark:text-[#94A3B8]">
              <span>
                <strong className="text-[#1E40AF] dark:text-[#38BDF8]">/</strong> Slash Menu
              </span>
              <span>
                <strong className="text-[#1E40AF] dark:text-[#38BDF8]">[[</strong> Link Post
              </span>
              <span>
                <strong className="text-[#1E40AF] dark:text-[#38BDF8]">![[</strong> Embed Media
              </span>
              <span>
                <strong className="text-[#1E40AF] dark:text-[#38BDF8]">#tag</strong> Tag
              </span>
              <span>
                <strong className="text-[#1E40AF] dark:text-[#38BDF8]">&gt; [!</strong> Callout
              </span>
              <span>
                <strong className="text-[#1E40AF] dark:text-[#38BDF8]">#..######</strong> H1–H6
              </span>
              <span>
                <strong className="text-[#1E40AF] dark:text-[#38BDF8]">**B** *I* ~~S~~ ==H== `C` $M$</strong>
              </span>
            </div>
            <button
              type="button"
              onClick={() => setShortcutsGuideOpen(false)}
              className="text-xs text-[#64748B] hover:text-[#0F172A]"
            >
              {t('common.close')}
            </button>
          </div>
        </div>
      )}

      {/* FLOATING SELECTION FORMATTING TOOLBAR */}
      {selectionRange && !isLockedByOther && editorMode === 'write' && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-40 flex flex-wrap items-center gap-1 px-3 py-1.5 rounded-xl bg-[#0F172A] text-[#F1F5F9] shadow-2xl border border-white/15">
          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              wrapSelectionWithTokens(
                selectionRange.blockId,
                selectionRange.start,
                selectionRange.end,
                '**'
              );
            }}
            className="px-2 py-1 rounded hover:bg-white/15 text-xs font-bold"
          >
            B
          </button>
          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              wrapSelectionWithTokens(
                selectionRange.blockId,
                selectionRange.start,
                selectionRange.end,
                '*'
              );
            }}
            className="px-2 py-1 rounded hover:bg-white/15 text-xs italic font-serif-prose"
          >
            I
          </button>
          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              wrapSelectionWithTokens(
                selectionRange.blockId,
                selectionRange.start,
                selectionRange.end,
                '~~'
              );
            }}
            className="px-2 py-1 rounded hover:bg-white/15 text-xs line-through"
          >
            S
          </button>
          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              wrapSelectionWithTokens(
                selectionRange.blockId,
                selectionRange.start,
                selectionRange.end,
                '=='
              );
            }}
            className="px-2 py-1 rounded hover:bg-white/15 text-xs text-yellow-300 font-medium"
          >
            ==Hi==
          </button>
          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              wrapSelectionWithTokens(
                selectionRange.blockId,
                selectionRange.start,
                selectionRange.end,
                '`'
              );
            }}
            className="px-2 py-1 rounded hover:bg-white/15 text-xs "
          >
            `Code`
          </button>
          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              wrapSelectionWithTokens(
                selectionRange.blockId,
                selectionRange.start,
                selectionRange.end,
                '$'
              );
            }}
            className="px-2 py-1 rounded hover:bg-white/15 text-xs font-serif-display italic"
          >
            $Math$
          </button>
          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              const blk = blocks.find((b) => b.id === selectionRange.blockId);
              if (blk) {
                const before = blk.content.slice(0, selectionRange.start);
                const selected = blk.content.slice(selectionRange.start, selectionRange.end);
                const after = blk.content.slice(selectionRange.end);
                updateBlock(blk.id, { content: `${before}[[${selected}]]${after}` });
                setSelectionRange(null);
              }
            }}
            className="px-2 py-1 rounded hover:bg-white/15 text-xs text-[#38BDF8] font-medium"
          >
            [[WikiLink]]
          </button>
        </div>
      )}

      {/* CENTERED FLUID DOCUMENT PAGE CANVAS */}
      <div className="max-w-3xl mx-auto px-8 sm:px-14 pt-8">
        {editorMode === 'write' && (
          <div>
            {/* 1. COVER IMAGE BANNER */}
            {coverImage ? (
              <div className="group relative mb-8 -mx-4 sm:-mx-8 rounded-xl overflow-hidden border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F1F5F9] dark:bg-[#111A2E] aspect-[21/9]">
                <ImageWithFallback
                  src={coverImage}
                  alt={title}
                  controls={true}
                  className="w-full h-full object-cover"
                />
                {!isLockedByOther && (
                  <div className="absolute top-3 right-3 flex items-center gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                    <button
                      type="button"
                      onClick={() => openMediaVaultModal({ mode: 'cover' })}
                      className="px-2.5 py-1 rounded-lg bg-slate-950/75 text-white text-xs font-medium hover:bg-slate-950"
                    >
                      {t('plate.cover.change')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setCoverImage('')}
                      className="px-2.5 py-1 rounded-lg bg-slate-950/75 text-white text-xs hover:bg-red-700"
                    >
                      {t('plate.cover.remove')}
                    </button>
                  </div>
                )}
              </div>
            ) : (
              !isLockedByOther && (
                <div className="mb-3 flex items-center gap-4 text-xs text-[#64748B] opacity-75 hover:opacity-100 transition-opacity">
                  <button
                    type="button"
                    onClick={() => openMediaVaultModal({ mode: 'cover' })}
                    className="inline-flex items-center gap-1.5 hover:text-[#0F172A] dark:hover:text-white"
                  >
                    <ImageIcon className="w-3.5 h-3.5" />
                    <span>{t('plate.cover.add')}</span>
                  </button>
                </div>
              )
            )}

            {/* 2. CANONICAL POST METADATA HEADER */}
            <div
              dir={direction === 'RTL' ? 'rtl' : 'ltr'}
              className="flex flex-wrap items-center gap-2 mb-2.5 text-xs font-sans-ui"
            >
              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-[#1E40AF]/30 bg-[#1E40AF]/10 text-[#1E40AF] dark:text-[#38BDF8]">
                <Hash className="w-3 h-3 shrink-0" />
                <select
                  disabled={isLockedByOther}
                  value={String(fields.type || t('app.new_post.default_type'))}
                  onChange={(e) => {
                    const nextType = e.target.value;
                    setFields((prev) => ({ ...prev, type: nextType }));
                    if (nextType && !selectedTags.includes(nextType)) {
                      setSelectedTags((prev) => [nextType, ...prev]);
                    }
                  }}
                  className="bg-transparent border-0 focus:outline-none font-semibold text-xs text-[#1E40AF] dark:text-[#38BDF8] cursor-pointer"
                >
                  {[
                    t('app.new_post.default_type'),
                    ...availableTags.map((tagItem) => tagItem.name),
                  ]
                    .filter((val, idx, arr) => arr.indexOf(val) === idx)
                    .map((opt) => (
                      <option
                        key={opt}
                        value={opt}
                        className="bg-[#F8FAFC] dark:bg-[#0B111E] text-[#0F172A] dark:text-[#F1F5F9]"
                      >
                        {opt}
                      </option>
                    ))}
                </select>
              </div>

              <span className="text-[#64748B]/50" aria-hidden="true">
                •
              </span>

              <input
                type="text"
                dir={direction === 'RTL' ? 'rtl' : 'ltr'}
                disabled={isLockedByOther}
                value={String(fields.subSubtitle || '')}
                onChange={(e) =>
                  setFields((prev) => ({ ...prev, subSubtitle: e.target.value }))
                }
                placeholder={t('plate.placeholder.subsubtitle')}
                className="flex-1 min-w-[220px] bg-transparent border-0 focus:outline-none text-xs  text-[#64748B] dark:text-[#94A3B8] placeholder:text-[#64748B]/45"
              />
            </div>

            {/* 3. SEAMLESS DOCUMENT TITLE */}
            <AutoResizeTextarea
              inputRef={(el) => {
                titleInputRef.current = el;
              }}
              dir={direction === 'RTL' ? 'rtl' : 'ltr'}
              disabled={isLockedByOther}
              value={title}
              onChange={(val) => setTitle(val)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === 'ArrowDown') {
                  e.preventDefault();
                  if (blocks[0]) {
                    focusBlock(blocks[0].id, 'start');
                  }
                }
              }}
              placeholder={t('plate.placeholder.title')}
              className="text-3xl sm:text-5xl font-serif-display font-black text-[#0F172A] dark:text-[#F1F5F9] leading-[1.15] tracking-tight placeholder:text-[#64748B]/40 mb-2"
            />

            {/* 4. SEAMLESS SUBTITLE */}
            <AutoResizeTextarea
              dir={direction === 'RTL' ? 'rtl' : 'ltr'}
              disabled={isLockedByOther}
              value={String(fields.subtitle || '')}
              onChange={(val) =>
                setFields((prev) => ({
                  ...prev,
                  subtitle: val,
                }))
              }
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  if (blocks[0]) focusBlock(blocks[0].id, 'start');
                }
              }}
              placeholder={t('plate.placeholder.subtitle')}
              className="text-lg sm:text-2xl font-serif-display font-bold text-[#334155] dark:text-[#CBD5E1] leading-relaxed placeholder:text-[#64748B]/40 mb-4"
            />

            {/* 5. INLINE TAGS BAR */}
            <div
              dir={direction === 'RTL' ? 'rtl' : 'ltr'}
              className="flex flex-wrap items-center gap-1.5 mb-4 font-sans-ui"
            >
              {availableTags.map((tag) => {
                const active = selectedTags.includes(tag.name);
                return (
                  <button
                    key={tag.id}
                    type="button"
                    disabled={isLockedByOther}
                    onClick={() =>
                      setSelectedTags((prev) =>
                        active
                          ? prev.filter((item) => item !== tag.name)
                          : [...prev, tag.name]
                      )
                    }
                    className={`px-2.5 py-0.5 rounded-md text-[11px] transition-colors ${
                      active
                        ? 'bg-[#1E40AF] text-white font-medium'
                        : 'bg-[#F1F5F9] dark:bg-[#111A2E] text-[#64748B] hover:text-[#0F172A] dark:hover:text-white'
                    }`}
                  >
                    #{tag.name}
                  </button>
                );
              })}
            </div>

            {/* 6. EDITORIAL ABSTRACT BLOCK */}
            <div
              dir={direction === 'RTL' ? 'rtl' : 'ltr'}
              className="mb-4 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F1F5F9]/60 dark:bg-[#111A2E]/60 p-3.5"
            >
              <div className="flex items-center justify-between text-[10px]  uppercase tracking-wider text-[#64748B] mb-1">
                <span>{t('reader.abstract_heading')}</span>
              </div>
              <AutoResizeTextarea
                dir={direction === 'RTL' ? 'rtl' : 'ltr'}
                disabled={isLockedByOther}
                value={String(fields.abstract ?? fields.description ?? '')}
                onChange={(val) =>
                  setFields((prev) => ({
                    ...prev,
                    abstract: val,
                    description: val,
                  }))
                }
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    if (blocks[0]) focusBlock(blocks[0].id, 'start');
                  }
                }}
                placeholder={t('plate.placeholder.abstract')}
                className="text-sm font-serif-prose text-[#334155] dark:text-[#CBD5E1] leading-relaxed placeholder:text-[#64748B]/50"
              />
            </div>

            {/* 7. COLLAPSIBLE PAGE PROPERTIES HEADER */}
            <div className="mb-8 border-y border-[#E2E8F0] dark:border-[#1E293B] py-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setPropertiesExpanded((v) => !v)}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[#64748B] hover:text-[#0F172A] dark:hover:text-white transition-colors"
                >
                  {propertiesExpanded ? (
                    <ChevronDown className="w-3.5 h-3.5 text-[#1E40AF] dark:text-[#38BDF8]" />
                  ) : (
                    <ChevronRight className="w-3.5 h-3.5 text-[#1E40AF] dark:text-[#38BDF8]" />
                  )}
                  <span>{t('plate.menu.properties')}</span>
                  <span aria-hidden="true">•</span>
                  <span className="">
                    {toPersianDigits(populatedFieldCount)} / {toPersianDigits(fieldDefinitions.length)}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setShortcutsGuideOpen((v) => !v)}
                  className="text-[11px]  text-[#64748B] hover:text-[#1E40AF] dark:hover:text-[#38BDF8] transition-colors"
                >
                  / • [[ • ![[ • #
                </button>
              </div>

              {propertiesExpanded && (
                <div className="mt-3 pt-3 border-t border-[#E2E8F0]/60 dark:border-[#1E293B] space-y-2 text-xs">
                  {fieldDefinitions
                    .filter((f) => f.name !== 'description')
                    .map((fieldDef) => {
                      const val =
                        fieldDef.name === 'abstract'
                          ? fields.abstract ?? fields.description ?? ''
                          : fields[fieldDef.name] ?? '';
                      return (
                        <div
                          key={fieldDef.id}
                          className="grid grid-cols-1 sm:grid-cols-12 items-start sm:items-center gap-1 sm:gap-3 py-1 rounded-lg hover:bg-[#F1F5F9]/60 dark:hover:bg-[#111A2E]/60 px-2"
                        >
                          <label className="sm:col-span-4 text-[#64748B] font-medium flex items-center gap-1.5">
                            <span>{fieldDef.label}</span>
                          </label>
                          <div className="sm:col-span-8">
                            {fieldDef.name === 'abstract' ? (
                              <input
                                type="text"
                                disabled={isLockedByOther}
                                value={String(val)}
                                onChange={(e) =>
                                  setFields((prev) => ({
                                    ...prev,
                                    abstract: e.target.value,
                                    description: e.target.value,
                                  }))
                                }
                                className="w-full bg-transparent border-0 focus:outline-none focus:ring-0 text-[#0F172A] dark:text-[#F1F5F9]"
                              />
                            ) : fieldDef.type === 'KEYWORD' &&
                              fieldDef.options &&
                              fieldDef.options.length > 0 ? (
                              <select
                                disabled={isLockedByOther}
                                value={String(val)}
                                onChange={(e) => {
                                  const nextVal = e.target.value;
                                  setFields((prev) => ({
                                    ...prev,
                                    [fieldDef.name]: nextVal,
                                  }));
                                  if (
                                    fieldDef.name === 'type' &&
                                    nextVal &&
                                    !selectedTags.includes(nextVal)
                                  ) {
                                    setSelectedTags((prev) => [nextVal, ...prev]);
                                  }
                                }}
                                className="bg-transparent border-0 focus:outline-none text-[#0F172A] dark:text-[#F1F5F9]"
                              >
                                <option value="">—</option>
                                {fieldDef.options.map((opt) => (
                                  <option key={opt} value={opt}>
                                    {opt}
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <input
                                type={
                                  fieldDef.type === 'NUMBER'
                                    ? 'number'
                                    : fieldDef.type === 'DATE'
                                    ? 'date'
                                    : 'text'
                                }
                                disabled={isLockedByOther}
                                value={String(val)}
                                onChange={(e) =>
                                  setFields((prev) => ({
                                    ...prev,
                                    [fieldDef.name]:
                                      fieldDef.type === 'NUMBER'
                                        ? e.target.value === ''
                                          ? null
                                          : Number(e.target.value)
                                        : e.target.value,
                                  }))
                                }
                                className="w-full bg-transparent border-0 focus:outline-none  text-[#0F172A] dark:text-[#F1F5F9]"
                              />
                            )}
                          </div>
                        </div>
                      );
                    })}
                </div>
              )}
            </div>

            {/* 4. CONTINUOUS BORDERLESS DOCUMENT BLOCK STREAM */}
            <div
              dir={direction === 'RTL' ? 'rtl' : 'ltr'}
              className="space-y-3 font-serif-prose text-[17px] leading-[1.82] text-[#1E293B] dark:text-[#E2E8F0]"
            >
              {blocks.map((block, index) => {
                const isFocused = focusedBlockId === block.id;
                const isHovered = hoveredBlockId === block.id;
                const isGutterMenuOpen = gutterMenuBlockId === block.id;
                const blockDir =
                  block.direction === 'RTL'
                    ? 'rtl'
                    : block.direction === 'LTR'
                    ? 'ltr'
                    : direction === 'RTL'
                    ? 'rtl'
                    : 'ltr';
                const shouldJustify = block.justify ?? justifyParagraphs;

                return (
                  <div
                    key={block.id}
                    onMouseEnter={() => setHoveredBlockId(block.id)}
                    onMouseLeave={() =>
                      setHoveredBlockId((prev) => (prev === block.id ? null : prev))
                    }
                    className="group relative py-0.5"
                  >
                    {/* LEFT MARGIN HOVER GUTTER */}
                    {!isLockedByOther && (
                      <div
                        dir="ltr"
                        className={`hidden sm:flex items-center gap-0.5 absolute -left-13 top-1.5 select-none transition-opacity duration-100 ${
                          isHovered || isFocused || isGutterMenuOpen
                            ? 'opacity-100'
                            : 'opacity-0 pointer-events-none'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            const newId = `blk-${Math.random().toString(36).slice(2, 8)}`;
                            setBlocks((prev) => {
                              const next = [...prev];
                              next.splice(index + 1, 0, {
                                id: newId,
                                type: 'paragraph',
                                content: '/',
                                direction,
                              });
                              return next;
                            });
                            setSlashMenuState({
                              blockId: newId,
                              blockIndex: index + 1,
                              query: '',
                              selectedIndex: 0,
                              slashIndex: 0,
                              position: { top: 32, left: direction === 'RTL' ? 8 : 8 },
                            });
                            setTimeout(() => focusBlock(newId, 'end'), 10);
                          }}
                          className="w-5 h-6 rounded flex items-center justify-center text-[#64748B] hover:text-[#0F172A] dark:hover:text-white hover:bg-[#E2E8F0] dark:hover:bg-[#1E293B]"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>

                        <div className="relative">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setGutterMenuBlockId((prev) =>
                                prev === block.id ? null : block.id
                              );
                            }}
                            className="w-5 h-6 rounded flex items-center justify-center text-[#64748B] hover:text-[#0F172A] dark:hover:text-white hover:bg-[#E2E8F0] dark:hover:bg-[#1E293B]"
                          >
                            <GripVertical className="w-3.5 h-3.5" />
                          </button>

                          {isGutterMenuOpen && (
                            <div
                              onClick={(e) => e.stopPropagation()}
                              className="absolute left-0 top-full mt-1 z-50 w-56 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F8FAFC] dark:bg-[#0B111E] shadow-xl p-1.5 font-sans-ui text-xs space-y-1"
                            >
                              {(
                                [
                                  { type: 'paragraph', label: t('plate.slash.p.label') },
                                  { type: 'h1', label: t('plate.slash.h1.label') },
                                  { type: 'h2', label: t('plate.slash.h2.label') },
                                  { type: 'h3', label: t('plate.slash.h3.label') },
                                  { type: 'h4', label: t('plate.slash.h4.label') },
                                  { type: 'blockquote', label: t('plate.slash.quote.label') },
                                  { type: 'callout', label: t('plate.slash.callout.label') },
                                  { type: 'ul', label: t('plate.slash.ul.label') },
                                  { type: 'code', label: t('plate.slash.code.label') },
                                ] as const
                              ).map((opt) => (
                                <button
                                  key={opt.type}
                                  type="button"
                                  onClick={() => {
                                    updateBlock(block.id, { type: opt.type });
                                    setGutterMenuBlockId(null);
                                  }}
                                  className={`w-full text-right px-2 py-1 rounded hover:bg-[#F1F5F9] dark:hover:bg-[#111A2E] flex items-center justify-between ${
                                    block.type === opt.type
                                      ? 'text-[#1E40AF] dark:text-[#38BDF8] font-semibold'
                                      : ''
                                  }`}
                                >
                                  <span>{opt.label}</span>
                                </button>
                              ))}

                              <div className="border-t border-[#E2E8F0] dark:border-[#1E293B] my-1 pt-1">
                                <button
                                  type="button"
                                  onClick={() => duplicateBlock(index)}
                                  className="w-full text-left px-2 py-1 rounded hover:bg-[#F1F5F9] dark:hover:bg-[#111A2E] flex items-center gap-2"
                                >
                                  <Copy className="w-3 h-3" />
                                  <span>Duplicate</span>
                                </button>

                                <div className="flex items-center gap-1 pt-0.5">
                                  <button
                                    type="button"
                                    disabled={index === 0}
                                    onClick={() => moveBlock(index, -1)}
                                    className="flex-1 px-2 py-1 rounded hover:bg-[#F1F5F9] dark:hover:bg-[#111A2E] disabled:opacity-30 flex items-center justify-center gap-1"
                                  >
                                    <ArrowUp className="w-3 h-3" />
                                  </button>
                                  <button
                                    type="button"
                                    disabled={index === blocks.length - 1}
                                    onClick={() => moveBlock(index, 1)}
                                    className="flex-1 px-2 py-1 rounded hover:bg-[#F1F5F9] dark:hover:bg-[#111A2E] disabled:opacity-30 flex items-center justify-center gap-1"
                                  >
                                    <ArrowDown className="w-3 h-3" />
                                  </button>
                                </div>

                                <button
                                  type="button"
                                  onClick={() => removeBlock(index)}
                                  className="w-full text-left px-2 py-1 rounded hover:bg-red-500/10 text-red-600 flex items-center gap-2 mt-0.5"
                                >
                                  <Trash2 className="w-3 h-3" />
                                  <span>{t('common.delete')}</span>
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      </div>
                    )}

                    {/* A. STANDARD PROSE & HEADING BLOCKS */}
                    {(block.type === 'paragraph' ||
                      block.type === 'h1' ||
                      block.type === 'h2' ||
                      block.type === 'h3' ||
                      block.type === 'h4' ||
                      block.type === 'h5' ||
                      block.type === 'h6' ||
                      block.type === 'blockquote') && (
                      <div
                        onClick={() => {
                          if (!isFocused) {
                            focusBlock(block.id, 'end');
                          }
                        }}
                        className={
                          block.type === 'h1'
                            ? 'pt-5 pb-1'
                            : block.type === 'h2'
                            ? 'pt-4 pb-1 border-b border-[#E2E8F0] dark:border-[#1E293B]'
                            : block.type === 'h3'
                            ? 'pt-2'
                            : block.type === 'h4'
                            ? 'pt-1.5'
                            : block.type === 'blockquote'
                            ? 'my-4 py-3 px-6 border-y border-[#E2E8F0] dark:border-[#1E293B] bg-[#F1F5F9]/50 dark:bg-[#111A2E]/50 text-center'
                            : ''
                        }
                      >
                        {!isFocused &&
                        block.content.trim() !== '' &&
                        /(!\[\[|!\[|\[\[|\[[^\]]+\]\(|\*\*|__|~~|==|\*|_|\$|`|\s#[a-zA-Z]|\[\^|\[[a-zA-Z0-9_-]+::)/.test(
                          block.content
                        ) ? (
                          <div
                            dir={blockDir}
                            className={`cursor-text ${
                              block.type === 'h1'
                                ? 'text-3xl sm:text-4xl lg:text-[40px] font-serif-display font-black text-[#0F172A] dark:text-[#F1F5F9] tracking-tight leading-tight'
                                : block.type === 'h2'
                                ? 'text-2xl sm:text-[30px] font-serif-display font-extrabold text-[#0F172A] dark:text-[#F1F5F9] tracking-tight leading-snug'
                                : block.type === 'h3'
                                ? 'text-xl sm:text-2xl font-serif-display font-bold text-[#0F172A] dark:text-[#F1F5F9] leading-snug'
                                : block.type === 'h4'
                                ? 'text-lg sm:text-xl font-serif-display font-bold text-[#1E293B] dark:text-[#E2E8F0] leading-snug'
                                : block.type === 'h5'
                                ? 'text-base font-serif-display font-semibold text-[#334155] dark:text-[#CBD5E1] leading-snug'
                                : block.type === 'h6'
                                ? 'text-sm font-serif-display font-semibold uppercase tracking-wider text-[#64748B] dark:text-[#94A3B8] leading-snug'
                                : block.type === 'blockquote'
                                ? 'text-xl sm:text-2xl font-serif-display italic text-[#0F172A] dark:text-[#F1F5F9]'
                                : shouldJustify
                                ? 'text-justify'
                                : ''
                            }`}
                          >
                            {renderInlineObsidianContent(
                              block.content,
                              allPosts,
                              onNavigatePost,
                              vaultAssets
                            )}
                          </div>
                        ) : (
                          <AutoResizeTextarea
                            inputRef={(el) => {
                              blockInputRefs.current[block.id] = el;
                            }}
                            dir={blockDir}
                            disabled={isLockedByOther}
                            value={block.content}
                            onFocus={() => setFocusedBlockId(block.id)}
                            onSelect={(e) => {
                              const targetEl = e.currentTarget;
                              const s = targetEl.selectionStart ?? 0;
                              const end = targetEl.selectionEnd ?? 0;
                              if (end > s) {
                                setSelectionRange({
                                  blockId: block.id,
                                  start: s,
                                  end,
                                  text: block.content.slice(s, end),
                                });
                              } else if (selectionRange?.blockId === block.id) {
                                setSelectionRange(null);
                              }
                              if (slashMenuState && slashMenuState.blockId === block.id) {
                                const textBefore = targetEl.value.slice(0, s);
                                const slashMatch = textBefore.match(/\/([^\s/]*)$/);
                                if (!slashMatch) {
                                  setSlashMenuState(null);
                                }
                              }
                            }}
                            onChange={(val, e) => handleBlockTextChange(block, index, val, e.target)}
                            onKeyDown={(e) => handleBlockKeyDown(e, block, index)}
                            placeholder={
                              isFocused || blocks.length === 1
                                ? t('plate.placeholder.block')
                                : ''
                            }
                            className={`${
                              block.type === 'h1'
                                ? 'text-3xl sm:text-4xl lg:text-[40px] font-serif-display font-black text-[#0F172A] dark:text-[#F1F5F9] tracking-tight leading-tight'
                                : block.type === 'h2'
                                ? 'text-2xl sm:text-[30px] font-serif-display font-extrabold text-[#0F172A] dark:text-[#F1F5F9] tracking-tight leading-snug'
                                : block.type === 'h3'
                                ? 'text-xl sm:text-2xl font-serif-display font-bold text-[#0F172A] dark:text-[#F1F5F9] leading-snug'
                                : block.type === 'h4'
                                ? 'text-lg sm:text-xl font-serif-display font-bold text-[#1E293B] dark:text-[#E2E8F0] leading-snug'
                                : block.type === 'h5'
                                ? 'text-base font-serif-display font-semibold text-[#334155] dark:text-[#CBD5E1] leading-snug'
                                : block.type === 'h6'
                                ? 'text-sm font-serif-display font-semibold uppercase tracking-wider text-[#64748B] dark:text-[#94A3B8] leading-snug'
                                : block.type === 'blockquote'
                                ? 'text-xl sm:text-2xl font-serif-display italic text-[#0F172A] dark:text-[#F1F5F9] text-center'
                                : `font-serif-prose text-[17px] leading-[1.82] ${
                                    shouldJustify ? 'text-justify' : ''
                                  }`
                            } placeholder:text-[#64748B]/45`}
                          />
                        )}
                      </div>
                    )}

                    {/* B. OBSIDIAN CALLOUT BLOCK */}
                    {block.type === 'callout' && (
                      <div
                        dir={blockDir}
                        onClick={() => setFocusedBlockId(block.id)}
                        className="my-4 p-4 sm:p-5 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F1F5F9]/85 dark:bg-[#111A2E] font-sans-ui space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 flex-1">
                            <button
                              type="button"
                              onClick={() => {
                                const order: CalloutVariant[] = [
                                  'note',
                                  'info',
                                  'tip',
                                  'success',
                                  'warning',
                                  'danger',
                                  'quote',
                                  'example',
                                  'bug',
                                ];
                                const nextVariant =
                                  order[
                                    (order.indexOf(block.calloutVariant || 'note') + 1) %
                                      order.length
                                  ];
                                updateBlock(block.id, { calloutVariant: nextVariant });
                              }}
                              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#1E40AF]/10 text-[#1E40AF] dark:text-[#38BDF8] text-[11px]  uppercase"
                            >
                              {block.calloutVariant === 'warning' ||
                              block.calloutVariant === 'danger' ? (
                                <AlertTriangle className="w-3.5 h-3.5" />
                              ) : block.calloutVariant === 'tip' ? (
                                <Lightbulb className="w-3.5 h-3.5" />
                              ) : block.calloutVariant === 'info' ? (
                                <Info className="w-3.5 h-3.5" />
                              ) : block.calloutVariant === 'bug' ? (
                                <Bug className="w-3.5 h-3.5" />
                              ) : block.calloutVariant === 'example' ? (
                                <Sparkles className="w-3.5 h-3.5" />
                              ) : (
                                <BookOpen className="w-3.5 h-3.5" />
                              )}
                              <span>[!{block.calloutVariant || 'note'}]</span>
                            </button>

                            <input
                              type="text"
                              disabled={isLockedByOther}
                              value={block.calloutTitle || ''}
                              onChange={(e) =>
                                updateBlock(block.id, { calloutTitle: e.target.value })
                              }
                              className="flex-1 bg-transparent border-0 focus:outline-none text-xs font-semibold text-[#0F172A] dark:text-[#F1F5F9]"
                            />
                          </div>
                        </div>

                        <AutoResizeTextarea
                          inputRef={(el) => {
                            blockInputRefs.current[block.id] = el;
                          }}
                          dir={blockDir}
                          disabled={isLockedByOther}
                          value={block.content}
                          onFocus={() => setFocusedBlockId(block.id)}
                          onChange={(val, e) => handleBlockTextChange(block, index, val, e.target)}
                          onKeyDown={(e) => handleBlockKeyDown(e, block, index)}
                          className="text-sm text-[#1E293B] dark:text-[#E2E8F0] leading-relaxed"
                        />
                      </div>
                    )}

                    {/* C. FLUID BULLET, TASK CHECKLIST & NUMBERED LISTS */}
                    {(block.type === 'ul' || block.type === 'ol') && (
                      <div dir={blockDir} className="my-2 space-y-1.5 pl-1">
                        {(block.listItems && block.listItems.length > 0
                          ? block.listItems
                          : [{ text: block.content || '' }]
                        ).map((li, lIdx, arr) => (
                          <div key={lIdx} className="flex items-start gap-2.5">
                            {block.type === 'ul' ? (
                              typeof li.checked === 'boolean' ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    const nextList = arr.map((item, ii) =>
                                      ii === lIdx ? { ...item, checked: !item.checked } : item
                                    );
                                    updateBlock(block.id, { listItems: nextList });
                                  }}
                                  className="mt-1.5 text-[#1E40AF] dark:text-[#38BDF8] shrink-0"
                                >
                                  {li.checked ? (
                                    <CheckSquare className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
                                  ) : (
                                    <Square className="w-4 h-4 text-[#64748B]" />
                                  )}
                                </button>
                              ) : (
                                <span className="mt-2.5 w-1.5 h-1.5 rounded-full bg-[#64748B] shrink-0" />
                              )
                            ) : (
                              <span className="mt-0.5 text-sm  text-[#64748B] w-5 shrink-0">
                                {toPersianDigits(lIdx + 1)}.
                              </span>
                            )}

                            <input
                              ref={(el) => {
                                if (lIdx === arr.length - 1) {
                                  blockInputRefs.current[block.id] = el;
                                }
                              }}
                              type="text"
                              disabled={isLockedByOther}
                              value={li.text}
                              onFocus={() => setFocusedBlockId(block.id)}
                              onChange={(e) => {
                                const nextList = arr.map((item, ii) =>
                                  ii === lIdx ? { ...item, text: e.target.value } : item
                                );
                                updateBlock(block.id, {
                                  listItems: nextList,
                                  content: nextList.map((x) => x.text).join('\n'),
                                });
                              }}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  if (!li.text.trim()) {
                                    const remaining = arr.filter((_, ii) => ii !== lIdx);
                                    const newParaId = `blk-${Math.random().toString(36).slice(2, 8)}`;
                                    setBlocks((prev) => {
                                      const next = [...prev];
                                      if (remaining.length === 0) {
                                        next[index] = {
                                          id: newParaId,
                                          type: 'paragraph',
                                          content: '',
                                          direction,
                                        };
                                      } else {
                                        next[index] = { ...block, listItems: remaining };
                                        next.splice(index + 1, 0, {
                                          id: newParaId,
                                          type: 'paragraph',
                                          content: '',
                                          direction,
                                        });
                                      }
                                      return next;
                                    });
                                    setTimeout(() => focusBlock(newParaId, 'start'), 10);
                                  } else {
                                    const nextList = [...arr];
                                    nextList.splice(lIdx + 1, 0, {
                                      text: '',
                                      checked:
                                        typeof li.checked === 'boolean' ? false : undefined,
                                    });
                                    updateBlock(block.id, { listItems: nextList });
                                  }
                                } else if (
                                  e.key === 'Backspace' &&
                                  !li.text &&
                                  arr.length > 1
                                ) {
                                  e.preventDefault();
                                  const nextList = arr.filter((_, ii) => ii !== lIdx);
                                  updateBlock(block.id, { listItems: nextList });
                                } else if (
                                  e.key === 'Backspace' &&
                                  !li.text &&
                                  arr.length === 1
                                ) {
                                  e.preventDefault();
                                  updateBlock(block.id, {
                                    type: 'paragraph',
                                    content: '',
                                    listItems: undefined,
                                  });
                                }
                              }}
                              className={`flex-1 bg-transparent border-0 focus:outline-none font-serif-prose text-[17px] leading-relaxed ${
                                li.checked ? 'line-through opacity-60' : ''
                              }`}
                            />
                          </div>
                        ))}
                      </div>
                    )}

                    {/* D. SINGLE MEDIA FIGURE */}
                    {block.type === 'media' && (
                      <figure
                        style={{ width: `${Math.min(100, Math.max(25, block.mediaWidth || 100))}%` }}
                        className={`my-6 relative group/media ${
                          block.mediaAlign === 'left'
                            ? 'mr-auto'
                            : block.mediaAlign === 'right'
                            ? 'ml-auto'
                            : 'mx-auto'
                        }`}
                      >
                        {!isLockedByOther && (
                          <div className="absolute top-3 left-1/2 -translate-x-1/2 z-10 flex items-center gap-2 px-3 py-1.5 rounded-lg bg-slate-950/80 backdrop-blur-xs text-white text-xs font-sans-ui opacity-0 group-hover/media:opacity-100 transition-opacity whitespace-nowrap">
                            {(['left', 'center', 'right', 'full'] as MediaAlignment[]).map(
                              (alignOpt) => (
                                <button
                                  key={alignOpt}
                                  type="button"
                                  onClick={() => updateBlock(block.id, { mediaAlign: alignOpt })}
                                  className={`px-1.5 py-0.5 rounded capitalize ${
                                    (block.mediaAlign || 'center') === alignOpt
                                      ? 'bg-[#1E40AF] text-white'
                                      : 'text-white/75 hover:text-white'
                                  }`}
                                >
                                  {alignOpt}
                                </button>
                              )
                            )}
                            <span className="h-3 w-px bg-white/25" />
                            <input
                              type="range"
                              min={25}
                              max={100}
                              step={5}
                              value={block.mediaWidth || 100}
                              onChange={(e) =>
                                updateBlock(block.id, { mediaWidth: Number(e.target.value) })
                              }
                              className="w-20 accent-[#38BDF8]"
                            />
                            <span className=" text-[11px]">
                              {toPersianDigits(block.mediaWidth || 100)}٪
                            </span>
                            <span className="h-3 w-px bg-white/25" />
                            <button
                              type="button"
                              onClick={() =>
                                openMediaVaultModal({ mode: 'single-block', blockId: block.id })
                              }
                              className="text-[#38BDF8] hover:underline"
                            >
                              {t('common.edit')}
                            </button>
                          </div>
                        )}

                        <div className="overflow-hidden rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F1F5F9] dark:bg-[#111A2E]">
                          <ImageWithFallback
                            src={block.mediaUrl || ''}
                            alt={block.mediaCaption || ''}
                            controls={true}
                            className="w-full h-auto object-cover"
                          />
                        </div>

                        <input
                          type="text"
                          disabled={isLockedByOther}
                          value={block.mediaCaption || ''}
                          onChange={(e) =>
                            updateBlock(block.id, {
                              mediaCaption: e.target.value,
                              content: e.target.value,
                            })
                          }
                          className="mt-2 w-full bg-transparent border-0 focus:outline-none text-xs font-serif-prose italic text-[#64748B] text-center"
                        />
                      </figure>
                    )}

                    {/* E. 4-CELL MEDIA GROUP GRID */}
                    {block.type === 'media-group' && (
                      <MediaGroupGrid
                        items={block.mediaItems || []}
                        editable={!isLockedByOther}
                        onAddMediaToGroup={() =>
                          openMediaVaultModal({ mode: 'media-group', blockId: block.id })
                        }
                        onRemoveItem={(itemId) => {
                          const filtered = (block.mediaItems || []).filter(
                            (it) => it.id !== itemId
                          );
                          updateBlock(block.id, { mediaItems: filtered });
                        }}
                        onUpdateCaption={(itemId, caption) => {
                          const updated = (block.mediaItems || []).map((it) =>
                            it.id === itemId ? { ...it, caption } : it
                          );
                          updateBlock(block.id, { mediaItems: updated });
                        }}
                      />
                    )}

                    {/* F. INTERACTIVE EDITORIAL TABLE */}
                    {block.type === 'table' && (
                      <div className="my-6 font-sans-ui">
                        <div className="overflow-x-auto rounded-xl border border-[#E2E8F0] dark:border-[#1E293B]">
                          <table className="w-full border-collapse text-xs">
                            <tbody>
                              {(block.tableRows || []).map((row, rIdx) => (
                                <tr
                                  key={rIdx}
                                  className={
                                    rIdx === 0
                                      ? 'bg-[#F1F5F9] dark:bg-[#111A2E] border-b border-[#E2E8F0] dark:border-[#1E293B]'
                                      : 'border-b border-[#E2E8F0]/60 dark:border-[#1E293B]/60 last:border-0'
                                  }
                                >
                                  {row.map((cell, cIdx) => (
                                    <td
                                      key={cIdx}
                                      className="p-2 border-r border-[#E2E8F0]/50 dark:border-[#1E293B]/50 last:border-r-0"
                                    >
                                      <input
                                        type="text"
                                        disabled={isLockedByOther}
                                        value={cell}
                                        onChange={(e) => {
                                          const nextRows = (block.tableRows || []).map((r, ri) =>
                                            ri === rIdx
                                              ? r.map((c, ci) =>
                                                  ci === cIdx ? e.target.value : c
                                                )
                                              : r
                                          );
                                          updateBlock(block.id, { tableRows: nextRows });
                                        }}
                                        className={`w-full bg-transparent border-0 focus:outline-none ${
                                          rIdx === 0
                                            ? 'font-semibold text-[#0F172A] dark:text-[#F1F5F9]'
                                            : ' text-[#1E293B] dark:text-[#E2E8F0]'
                                        }`}
                                      />
                                    </td>
                                  ))}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                        {!isLockedByOther && (
                          <div className="mt-1.5 flex items-center gap-3 text-[11px] text-[#64748B] opacity-0 group-hover:opacity-100 transition-opacity">
                            <button
                              type="button"
                              onClick={() => {
                                const cols = block.tableRows?.[0]?.length || 3;
                                updateBlock(block.id, {
                                  tableRows: [
                                    ...(block.tableRows || []),
                                    Array(cols).fill(''),
                                  ],
                                });
                              }}
                              className="hover:text-[#1E40AF] dark:hover:text-[#38BDF8]"
                            >
                              + Row
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                const nextRows = (block.tableRows || []).map((r, idx) => [
                                  ...r,
                                  idx === 0 ? `Col ${r.length + 1}` : '',
                                ]);
                                updateBlock(block.id, { tableRows: nextRows });
                              }}
                              className="hover:text-[#1E40AF] dark:hover:text-[#38BDF8]"
                            >
                              + Column
                            </button>
                          </div>
                        )}
                      </div>
                    )}

                    {/* G. LIVE KATEX MATH & MERMAID DIAGRAM BLOCKS */}
                    {(block.type === 'math' || block.type === 'mermaid') && (
                      <div
                        onClick={() => setFocusedBlockId(block.id)}
                        className="my-4 cursor-pointer"
                      >
                        <BlockRenderer
                          blocks={[block]}
                          allPosts={allPosts}
                          onNavigatePost={onNavigatePost}
                          documentDirection={direction}
                          justifyParagraphs={justifyParagraphs}
                          enableDropCap={false}
                          vaultAssets={vaultAssets}
                        />
                        {isFocused && !isLockedByOther && (
                          <div className="mt-1 p-3 rounded-lg border border-[#1E40AF]/40 bg-[#F1F5F9] dark:bg-[#111A2E] font-sans-ui">
                            <AutoResizeTextarea
                              inputRef={(el) => {
                                blockInputRefs.current[block.id] = el;
                              }}
                              value={block.content}
                              onChange={(val) => updateBlock(block.id, { content: val })}
                              onKeyDown={(e) => handleBlockKeyDown(e, block, index)}
                              className=" text-xs text-[#0F172A] dark:text-[#F1F5F9]"
                            />
                          </div>
                        )}
                      </div>
                    )}

                    {/* H. CODE BLOCK */}
                    {block.type === 'code' && (
                      <div className="my-4 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#0F172A] text-[#F1F5F9] p-4 ">
                        <div className="flex items-center justify-between text-[11px] text-[#94A3B8] mb-2">
                          <input
                            type="text"
                            value={block.language || 'typescript'}
                            onChange={(e) =>
                              updateBlock(block.id, { language: e.target.value })
                            }
                            className="bg-transparent border-0 focus:outline-none w-28 text-[#38BDF8]"
                          />
                        </div>
                        <AutoResizeTextarea
                          inputRef={(el) => {
                            blockInputRefs.current[block.id] = el;
                          }}
                          disabled={isLockedByOther}
                          value={block.content}
                          onFocus={() => setFocusedBlockId(block.id)}
                          onChange={(val) => updateBlock(block.id, { content: val })}
                          onKeyDown={(e) => handleBlockKeyDown(e, block, index)}
                          className="text-xs  text-[#F1F5F9] leading-relaxed"
                        />
                      </div>
                    )}

                    {/* I. DIVIDER BLOCK */}
                    {block.type === 'divider' && (
                      <div className="py-4">
                        <hr className="border-t border-[#E2E8F0] dark:border-[#1E293B]" />
                      </div>
                    )}

                    {/* FLOATING `/` SLASH COMMAND MENU */}
                    {slashMenuState && slashMenuState.blockId === block.id && (
                      <div
                        ref={slashMenuContainerRef}
                        dir={blockDir}
                        id="slash-command-menu"
                        role="listbox"
                        aria-label="دستورات فرمت و محتوا"
                        tabIndex={-1}
                        style={{
                          top: `${slashMenuState.position.top}px`,
                          left: `${slashMenuState.position.left}px`,
                        }}
                        className="absolute z-50 w-80 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F8FAFC] dark:bg-[#0B111E] shadow-2xl overflow-hidden font-sans-ui transition-[top,left] duration-75"
                      >
                        <div
                          ref={slashListRef}
                          role="presentation"
                          className="max-h-64 overflow-y-auto p-1.5 space-y-0.5 scroll-smooth overscroll-contain"
                        >
                          {filteredSlashCommands.length === 0 ? (
                            <div className="px-3 py-4 text-center text-xs text-[#64748B]">
                              {t('common.no_results') || 'دستوری یافت نشد'}
                            </div>
                          ) : (
                            filteredSlashCommands.map((cmd, cIdx) => {
                              const IconComp = cmd.icon;
                              const isSelected = cIdx === slashMenuState.selectedIndex;
                              return (
                                <button
                                  key={cmd.id}
                                  id={`slash-cmd-${cmd.id}`}
                                  role="option"
                                  aria-selected={isSelected}
                                  ref={(el) => {
                                    slashItemRefs.current[cIdx] = el;
                                  }}
                                  type="button"
                                  onMouseDown={(e) => e.preventDefault()}
                                  onMouseEnter={() =>
                                    setSlashMenuState((prev) =>
                                      prev ? { ...prev, selectedIndex: cIdx } : null
                                    )
                                  }
                                  onClick={() => cmd.action(index)}
                                  className={`w-full ${
                                    blockDir === 'rtl' ? 'text-right' : 'text-left'
                                  } px-2.5 py-2 rounded-lg flex items-center justify-between gap-3 transition-colors ${
                                    isSelected
                                      ? 'bg-[#1E40AF] text-white'
                                      : 'hover:bg-[#F1F5F9] dark:hover:bg-[#111A2E] text-[#0F172A] dark:text-[#F1F5F9]'
                                  }`}
                                >
                                  <div className="flex items-center gap-2.5 min-w-0">
                                    <IconComp
                                      className={`w-4 h-4 shrink-0 ${
                                        isSelected ? 'text-white' : 'text-[#1E40AF] dark:text-[#38BDF8]'
                                      }`}
                                    />
                                    <div className={`truncate ${blockDir === 'rtl' ? 'text-right' : 'text-left'}`}>
                                      <div className="text-xs font-medium truncate">
                                        {cmd.label}
                                      </div>
                                      <div
                                        className={`text-[11px] truncate ${
                                          isSelected ? 'text-white/80' : 'text-[#64748B]'
                                        }`}
                                      >
                                        {cmd.description}
                                      </div>
                                    </div>
                                  </div>
                                  <span
                                    className={`text-[10px] px-1.5 py-0.5 rounded shrink-0 ${
                                      isSelected
                                        ? 'bg-white/20 text-white'
                                        : 'bg-[#E2E8F0] dark:bg-[#1E293B] text-[#64748B]'
                                    }`}
                                    dir="ltr"
                                  >
                                    {cmd.shortcut}
                                  </span>
                                </button>
                              );
                            })
                          )}
                        </div>
                      </div>
                    )}

                    {/* FLOATING `![[` MEDIA EMBED MENU */}
                    {embedMenuState && embedMenuState.blockId === block.id && (
                      <div
                        dir="rtl"
                        className="absolute left-0 top-full mt-1.5 z-50 w-80 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F8FAFC] dark:bg-[#0B111E] shadow-2xl overflow-hidden font-sans-ui"
                      >
                        <div className="max-h-60 overflow-y-auto p-1.5 space-y-0.5">
                          <button
                            type="button"
                            onMouseEnter={() =>
                              setEmbedMenuState((prev) =>
                                prev ? { ...prev, selectedIndex: 0 } : null
                              )
                            }
                            onClick={() => {
                              setEmbedMenuState(null);
                              openMediaVaultModal({
                                mode: 'inline-embed',
                                blockId: block.id,
                                blockIndex: index,
                              });
                            }}
                            className={`w-full text-right px-2.5 py-2 rounded-lg flex items-center gap-2.5 transition-colors ${
                              embedMenuState.selectedIndex === 0
                                ? 'bg-[#1E40AF] text-white'
                                : 'hover:bg-[#F1F5F9] dark:hover:bg-[#111A2E] text-[#1E40AF] dark:text-[#38BDF8]'
                            }`}
                          >
                            <Upload className="w-4 h-4 shrink-0" />
                            <div className="truncate text-right">
                              <div className="text-xs font-semibold">
                                {t('editor.files.upload_btn')}
                              </div>
                            </div>
                          </button>

                          {filteredEmbedAssets.map((asset, aIdx) => {
                            const optionIndex = aIdx + 1;
                            const isSelected = embedMenuState.selectedIndex === optionIndex;
                            const isVid = isVideoMedia(asset.originalName, asset.mimeType);
                            return (
                              <button
                                key={asset.id}
                                type="button"
                                onMouseEnter={() =>
                                  setEmbedMenuState((prev) =>
                                    prev ? { ...prev, selectedIndex: optionIndex } : null
                                  )
                                }
                                onClick={() => insertMediaEmbedIntoBlock(block.id, index, asset)}
                                className={`w-full text-right px-2.5 py-1.5 rounded-lg flex items-center justify-between gap-2 transition-colors ${
                                  isSelected
                                    ? 'bg-[#1E40AF] text-white'
                                    : 'hover:bg-[#F1F5F9] dark:hover:bg-[#111A2E]'
                                }`}
                              >
                                <div className="flex items-center gap-2 min-w-0">
                                  {isVid ? (
                                    <Film className="w-3.5 h-3.5 shrink-0" />
                                  ) : (
                                    <ImageIcon className="w-3.5 h-3.5 shrink-0" />
                                  )}
                                  <span className="text-xs font-medium truncate" dir="ltr">
                                    {asset.originalName}
                                  </span>
                                </div>
                                <span
                                  className={`text-[10px]  shrink-0 ${
                                    isSelected ? 'text-white/80' : 'text-[#64748B]'
                                  }`}
                                >
                                  {formatBytes(asset.sizeBytes)}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* FLOATING `[[` WIKILINK AUTOCOMPLETE MENU */}
                    {wikiMenuState && wikiMenuState.blockId === block.id && (
                      <div
                        dir="rtl"
                        className="absolute left-0 top-full mt-1.5 z-50 w-80 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F8FAFC] dark:bg-[#0B111E] shadow-2xl overflow-hidden font-sans-ui"
                      >
                        <div ref={wikiListRef} className="max-h-56 overflow-y-auto p-1.5 space-y-0.5 scroll-smooth">
                          {filteredWikiPosts.map((target, wIdx) => {
                            const isSelected = wIdx === wikiMenuState.selectedIndex;
                            return (
                              <button
                                key={target.id}
                                ref={(el) => {
                                  wikiItemRefs.current[wIdx] = el;
                                }}
                                type="button"
                                onMouseDown={(e) => e.preventDefault()}
                                onMouseEnter={() =>
                                  setWikiMenuState((prev) =>
                                    prev ? { ...prev, selectedIndex: wIdx } : null
                                  )
                                }
                                onClick={() => insertWikiLinkIntoBlock(block.id, target)}
                                className={`w-full text-right px-2.5 py-2 rounded-lg transition-colors ${
                                  isSelected
                                    ? 'bg-[#1E40AF] text-white'
                                    : 'hover:bg-[#F1F5F9] dark:hover:bg-[#111A2E]'
                                }`}
                              >
                                <div className="text-xs font-medium truncate">
                                  {target.title}
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* FLOATING `#tag` AUTOCOMPLETE MENU */}
                    {tagMenuState && tagMenuState.blockId === block.id && (
                      <div
                        dir="rtl"
                        className="absolute left-0 top-full mt-1.5 z-50 w-64 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F8FAFC] dark:bg-[#0B111E] shadow-2xl overflow-hidden font-sans-ui"
                      >
                        <div ref={tagListRef} className="max-h-48 overflow-y-auto p-1 space-y-0.5 scroll-smooth">
                          {filteredTags.map((tagItem, tIdx) => {
                            const isSelected = tIdx === tagMenuState.selectedIndex;
                            return (
                              <button
                                key={tagItem.id}
                                ref={(el) => {
                                  tagItemRefs.current[tIdx] = el;
                                }}
                                type="button"
                                onMouseDown={(e) => e.preventDefault()}
                                onMouseEnter={() =>
                                  setTagMenuState((prev) =>
                                    prev ? { ...prev, selectedIndex: tIdx } : null
                                  )
                                }
                                onClick={() => insertHashtagIntoBlock(block.id, tagItem.name)}
                                className={`w-full text-right px-2.5 py-1.5 rounded-lg flex items-center gap-2 text-xs ${
                                  isSelected
                                    ? 'bg-[#1E40AF] text-white'
                                    : 'hover:bg-[#F1F5F9] dark:hover:bg-[#111A2E]'
                                }`}
                              >
                                <Hash className="w-3 h-3 shrink-0" />
                                <span>{tagItem.name}</span>
                              </button>
                            );
                          })}
                          {filteredTags.length === 0 && tagMenuState.query && (
                            <button
                              type="button"
                              onMouseDown={(e) => e.preventDefault()}
                              onClick={() => insertHashtagIntoBlock(block.id, tagMenuState.query)}
                              className="w-full text-right px-2.5 py-1.5 rounded-lg bg-[#1E40AF] text-white text-xs flex items-center gap-2"
                            >
                              <Plus className="w-3 h-3" />
                              <span>#{tagMenuState.query}</span>
                            </button>
                          )}
                        </div>
                      </div>
                    )}

                    {/* FLOATING `> [!` CALLOUT VARIANT PICKER */}
                    {calloutMenuState && calloutMenuState.blockId === block.id && (
                      <div
                        dir="rtl"
                        className="absolute left-0 top-full mt-1.5 z-50 w-72 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F8FAFC] dark:bg-[#0B111E] shadow-2xl overflow-hidden font-sans-ui"
                      >
                        <div ref={calloutListRef} className="max-h-56 overflow-y-auto p-1 space-y-0.5 scroll-smooth">
                          {filteredCalloutVariants.map((c, cIdx) => {
                            const isSelected = cIdx === calloutMenuState.selectedIndex;
                            return (
                              <button
                                key={c.variant}
                                ref={(el) => {
                                  calloutItemRefs.current[cIdx] = el;
                                }}
                                type="button"
                                onMouseDown={(e) => e.preventDefault()}
                                onMouseEnter={() =>
                                  setCalloutMenuState((prev) =>
                                    prev ? { ...prev, selectedIndex: cIdx } : null
                                  )
                                }
                                onClick={() => {
                                  updateBlock(block.id, {
                                    type: 'callout',
                                    calloutVariant: c.variant,
                                    calloutTitle:
                                      c.variant.charAt(0).toUpperCase() + c.variant.slice(1),
                                    content: '',
                                  });
                                  setCalloutMenuState(null);
                                }}
                                className={`w-full text-right px-2.5 py-1.5 rounded-lg flex items-center justify-between text-xs ${
                                  isSelected
                                    ? 'bg-[#1E40AF] text-white'
                                    : 'hover:bg-[#F1F5F9] dark:hover:bg-[#111A2E]'
                                }`}
                              >
                                <span className=" font-semibold" dir="ltr">
                                  {c.label}
                                </span>
                                <span
                                  className={`text-[11px] truncate ml-2 ${
                                    isSelected ? 'text-white/80' : 'text-[#64748B]'
                                  }`}
                                >
                                  {c.description}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}

              {/* CLICKABLE BOTTOM CANVAS AREA */}
              {!isLockedByOther && (
                <div
                  onClick={() => {
                    const last = blocks[blocks.length - 1];
                    if (last && last.type === 'paragraph' && last.content === '') {
                      focusBlock(last.id, 'start');
                    } else {
                      const newId = `blk-${Math.random().toString(36).slice(2, 8)}`;
                      setBlocks((prev) => [
                        ...prev,
                        { id: newId, type: 'paragraph', content: '', direction },
                      ]);
                      setTimeout(() => focusBlock(newId, 'start'), 10);
                    }
                  }}
                  className="h-20 cursor-text flex items-start pt-4 text-xs text-[#64748B]/50 hover:text-[#64748B] transition-colors font-sans-ui select-none"
                >
                  <span>{t('plate.placeholder.block')}</span>
                </div>
              )}

              {/* 8. OPTIONAL RESOURCES & REFERENCES FOOTER */}
              <div
                dir={direction === 'RTL' ? 'rtl' : 'ltr'}
                className="mt-8 pt-6 border-t border-[#E2E8F0] dark:border-[#1E293B] font-sans-ui space-y-2"
              >
                <div className="flex items-center justify-between text-xs text-[#64748B]">
                  <span className="font-semibold uppercase tracking-wider text-[11px] ">
                    {t('reader.resources_heading')}
                  </span>
                </div>
                <AutoResizeTextarea
                  dir={direction === 'RTL' ? 'rtl' : 'ltr'}
                  disabled={isLockedByOther}
                  value={String(fields.resources || '')}
                  onChange={(val) =>
                    setFields((prev) => ({
                      ...prev,
                      resources: val,
                    }))
                  }
                  onKeyDown={() => {}}
                  placeholder={t('plate.placeholder.resources')}
                  className="w-full p-3 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F1F5F9]/50 dark:bg-[#111A2E]/60 text-xs  text-[#1E293B] dark:text-[#E2E8F0] placeholder:text-[#64748B]/50"
                />
                {fields.resources && (
                  <div className="pt-1 text-xs text-[#475569] dark:text-[#94A3B8] space-y-1">
                    {String(fields.resources)
                      .split(/\n|[·•]/)
                      .map((r) => r.trim())
                      .filter(Boolean)
                      .map((item, rIdx) => (
                        <div key={rIdx} className="flex items-start gap-2">
                          <span className="text-[#1E40AF] dark:text-[#38BDF8] ">
                            [{toPersianDigits(rIdx + 1)}]
                          </span>
                          <span>
                            {renderInlineObsidianContent(
                              item,
                              allPosts,
                              onNavigatePost,
                              vaultAssets
                            )}
                          </span>
                        </div>
                      ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* READER PREVIEW MODE */}
        {editorMode === 'preview' && (
          <div className="pt-2" dir={direction === 'RTL' ? 'rtl' : 'ltr'}>
            {coverImage && (
              <div className="mb-8 rounded-xl overflow-hidden border border-[#E2E8F0] dark:border-[#1E293B]">
                <ImageWithFallback
                  src={coverImage}
                  alt={title}
                  controls={true}
                  className="w-full max-h-[420px] object-cover"
                />
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2 mb-3 text-xs font-sans-ui">
              <span className="px-2.5 py-0.5 rounded-md bg-[#1E40AF]/10 text-[#1E40AF] dark:text-[#38BDF8] font-semibold">
                {String(fields.type || selectedTags[0] || t('app.new_post.default_type'))}
              </span>
              {fields.subSubtitle && (
                <>
                  <span aria-hidden="true" className="text-[#64748B]">
                    •
                  </span>
                  <span className="font-serif-display font-semibold text-[#475569] dark:text-[#94A3B8]">
                    {String(fields.subSubtitle)}
                  </span>
                </>
              )}
            </div>

            <h1 className="text-3xl sm:text-5xl font-serif-display font-black text-[#0F172A] dark:text-[#F1F5F9] mb-3 leading-tight">
              {title}
            </h1>

            {fields.subtitle && (
              <p className="text-xl sm:text-2xl font-serif-display font-bold text-[#334155] dark:text-[#CBD5E1] mb-6 leading-relaxed">
                {String(fields.subtitle)}
              </p>
            )}

            {(fields.abstract || fields.description) && (
              <div className="mb-8 p-4 rounded-xl border-r-2 border-[#1E40AF] dark:border-[#38BDF8] bg-[#F1F5F9]/70 dark:bg-[#111A2E] font-serif-prose text-base text-[#1E293B] dark:text-[#E2E8F0] leading-relaxed">
                <div className="text-[10px]  uppercase tracking-wider text-[#1E40AF] dark:text-[#38BDF8] mb-1 font-sans-ui">
                  {t('reader.abstract_heading')}
                </div>
                {String(fields.abstract || fields.description)}
              </div>
            )}

            <BlockRenderer
              blocks={blocks}
              allPosts={allPosts}
              onNavigatePost={onNavigatePost}
              documentDirection={direction}
              justifyParagraphs={justifyParagraphs}
              vaultAssets={vaultAssets}
            />

            {fields.resources && (
              <div className="mt-12 pt-6 border-t border-[#E2E8F0] dark:border-[#1E293B] font-sans-ui">
                <h3 className="text-xs  uppercase tracking-wider text-[#64748B] mb-3">
                  {t('reader.resources_heading')}
                </h3>
                <ul className="space-y-1.5 text-xs text-[#475569] dark:text-[#94A3B8]">
                  {String(fields.resources)
                    .split(/\n|[·•]/)
                    .map((r) => r.trim())
                    .filter(Boolean)
                    .map((item, idx) => (
                      <li key={idx} className="flex items-start gap-2">
                        <span className=" text-[#1E40AF] dark:text-[#38BDF8]">
                          [{toPersianDigits(idx + 1)}]
                        </span>
                        <span>
                          {renderInlineObsidianContent(
                            item,
                            allPosts,
                            onNavigatePost,
                            vaultAssets
                          )}
                        </span>
                      </li>
                    ))}
                </ul>
              </div>
            )}
          </div>
        )}

        {/* OBSIDIAN .MD RAW SOURCE MODE */}
        {editorMode === 'markdown' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between border-b border-[#E2E8F0] dark:border-[#1E293B] pb-3">
              <div>
                <h3 className="text-sm font-semibold">{t('plate.mode.markdown')}</h3>
              </div>
              <button
                type="button"
                disabled={isLockedByOther}
                onClick={() => {
                  const resolvedAttachments = vaultAssets.map((a) => ({
                    originalPath: a.originalName,
                    basename: a.originalName,
                    url: a.publicUrl,
                    mediaAssetId: a.id,
                    sha256Hash: a.sha256Hash,
                    mimeType: a.mimeType,
                  }));
                  const parsed = parseObsidianMarkdown(rawMdDraft, title, resolvedAttachments);
                  setTitle(parsed.title);
                  setBlocks(parsed.blocks);
                  setDirection(parsed.direction);
                  setFields((prev) => {
                    const next = { ...prev };
                    for (const [k, v] of Object.entries(parsed.frontmatter)) {
                      if (k === 'title' || k === 'tags' || k === 'cover') continue;
                      if (!Array.isArray(v)) next[k] = v;
                    }
                    if (next.abstract) next.description = next.abstract;
                    return next;
                  });
                  if (parsed.tags.length > 0) {
                    setSelectedTags(parsed.tags);
                  }
                  setEditorMode('write');
                }}
                className="px-3.5 py-1.5 rounded-lg bg-[#1E40AF] text-white text-xs font-medium hover:bg-[#1E3A8A]"
              >
                {t('common.confirm')}
              </button>
            </div>
            <textarea
              rows={24}
              value={rawMdDraft}
              onChange={(e) => setRawMdDraft(e.target.value)}
              className="w-full p-5 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F1F5F9]/60 dark:bg-[#111A2E]  text-xs leading-relaxed focus:outline-none focus:border-[#1E40AF]"
            />
          </div>
        )}

        {/* LIVE LOCAL KNOWLEDGE GRAPH VIEW IN EDITOR */}
        <div className="mt-14 pt-8 border-t border-[#E2E8F0] dark:border-[#1E293B]">
          <KnowledgeGraphView
            posts={allPosts.map((p) =>
              p.id === post.id
                ? {
                    ...p,
                    title,
                    fields,
                    tags: selectedTags,
                    contentBlocks: blocks,
                  }
                : p
            )}
            centerPostId={post.id}
            onNavigatePost={onNavigatePost}
            heightClass="h-[340px]"
          />
        </div>
      </div>

      {/* MEDIA ASSET PICKER MODAL */}
      {mediaModalOpen && (
        <Portal>
          <div
            className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
            dir="rtl"
            onClick={() => setMediaModalOpen(false)}
          >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="media-modal-title"
            className="w-full max-w-3xl rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F8FAFC] dark:bg-[#0B111E] shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-[#E2E8F0] dark:border-[#1E293B] bg-[#F1F5F9] dark:bg-[#111A2E]">
              <div>
                <h3 id="media-modal-title" className="text-base font-serif-display font-semibold">
                  {t('editor.files.title')}
                </h3>
                <p className="text-xs text-[#64748B]">{t('editor.files.subtitle')}</p>
              </div>
              <div className="flex items-center gap-2">
                <input
                  ref={fileUploadInputRef}
                  type="file"
                  accept="image/*,video/*,audio/*,.mp4,.webm,.mov,.m4v,.ogv,.mkv,.avi,.mp3,.wav,.ogg,.m4a,.pdf"
                  multiple
                  onChange={handleUploadNewMediaToMinio}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={isUploadingMedia}
                  onClick={() => fileUploadInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1E40AF] text-white text-xs font-medium hover:bg-[#1E3A8A] disabled:opacity-50"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>
                    {isUploadingMedia ? t('common.loading') : t('editor.files.upload_btn')}
                  </span>
                </button>
              </div>
            </div>

            <div className="p-6 max-h-[65vh] overflow-y-auto grid grid-cols-2 sm:grid-cols-3 gap-3">
              {vaultAssets.map((asset) => {
                const isSelected = selectedForGroup.includes(asset.id);
                return (
                  <div
                    key={asset.id}
                    onClick={() => {
                      if (mediaModalTarget?.mode === 'new-media-group') {
                        setSelectedForGroup((prev) =>
                          isSelected ? prev.filter((id) => id !== asset.id) : [...prev, asset.id]
                        );
                      } else {
                        applySelectedVaultAsset(asset);
                      }
                    }}
                    className={`group relative rounded-xl overflow-hidden border cursor-pointer transition-all ${
                      isSelected
                        ? 'border-[#1E40AF] ring-2 ring-[#1E40AF]'
                        : 'border-[#E2E8F0] dark:border-[#1E293B] hover:border-[#1E40AF]'
                    }`}
                  >
                    <div className="aspect-[4/3] bg-[#F1F5F9] dark:bg-[#111A2E]">
                      <ImageWithFallback
                        src={asset.publicUrl}
                        alt={asset.originalName}
                        mimeType={asset.mimeType}
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="p-2 bg-[#F1F5F9] dark:bg-[#111A2E]">
                      <div className="text-xs font-medium truncate" dir="ltr">
                        {asset.originalName}
                      </div>
                      <div className="text-[10px]  text-[#64748B] truncate">
                        {formatBytes(asset.sizeBytes)}
                      </div>
                    </div>
                    {isSelected && (
                      <div className="absolute top-2 right-2 w-6 h-6 rounded-full bg-[#1E40AF] text-white flex items-center justify-center">
                        <CheckCircle2 className="w-4 h-4" />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="flex items-center justify-between px-6 py-3.5 border-t border-[#E2E8F0] dark:border-[#1E293B] bg-[#F1F5F9] dark:bg-[#111A2E]">
              <span className="text-xs text-[#64748B]">
                {mediaModalTarget?.mode === 'new-media-group'
                  ? toPersianDigits(selectedForGroup.length)
                  : ''}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setMediaModalOpen(false)}
                  className="px-4 py-2 min-h-[44px] inline-flex items-center justify-center rounded-lg text-xs text-[#64748B] hover:text-[#0F172A] dark:hover:text-white transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E40AF]"
                  aria-label={t('common.close')}
                >
                  {t('common.close')}
                </button>
                {mediaModalTarget?.mode === 'new-media-group' && (
                  <button
                    type="button"
                    disabled={selectedForGroup.length === 0}
                    onClick={createMediaGroupFromSelection}
                    className="px-4 py-1.5 rounded-lg bg-[#1E40AF] text-white text-xs font-medium hover:bg-[#1E3A8A] disabled:opacity-40"
                  >
                    {t('common.confirm')} ({toPersianDigits(selectedForGroup.length)})
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
        </Portal>
      )}
    </div>
  );
};
