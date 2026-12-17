import React from 'react';
import { Keyboard } from 'lucide-react';
import {
  FOLIO_KEYBOARD_SHORTCUTS,
  type ShortcutCategory,
} from '../lib/keyboardShortcuts';
import { t } from '../lib/i18n';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from './ui/dialog';

interface KeyboardShortcutsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const CATEGORIES: ShortcutCategory[] = ['global', 'search', 'graph', 'editor'];

export const KeyboardShortcutsModal: React.FC<KeyboardShortcutsModalProps> = ({
  isOpen,
  onClose,
}) => {
  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-2xl max-h-[85vh] flex flex-col p-0 font-sans-ui" dir="rtl">
        <DialogHeader className="px-6 py-4 border-b border-border">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[var(--primary)]/10 dark:bg-[var(--primary)]/10 text-[var(--primary)] dark:text-[var(--primary)] flex items-center justify-center shrink-0">
              <Keyboard className="w-4 h-4" />
            </div>
            <div>
              <DialogTitle className="text-base">{t('shortcuts.modal.title')}</DialogTitle>
              <DialogDescription className="text-xs mt-0.5">
                {t('shortcuts.modal.subtitle')}
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <div className="p-6 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-6">
          {CATEGORIES.map((category) => {
            const list = FOLIO_KEYBOARD_SHORTCUTS.filter((s) => s.category === category);
            return (
              <section key={category} className="space-y-2.5">
                <h3 className="text-xs font-bold text-[var(--primary)] dark:text-[var(--primary)] pb-1.5 border-b border-border">
                  {t(`shortcuts.cat.${category}`)}
                </h3>
                <ul className="space-y-2">
                  {list.map((item) => (
                    <li
                      key={item.id}
                      className="flex items-center justify-between gap-3 text-xs text-foreground"
                    >
                      <span className="text-text-secondary leading-snug">{t(item.labelKey)}</span>
                      <span className="inline-flex items-center gap-1 shrink-0" dir="ltr">
                        {item.keys.map((k, idx) => (
                          <React.Fragment key={`${item.id}-${k}-${idx}`}>
                            <kbd className="px-1.5 py-0.5 rounded border border-border bg-surface text-[11px] font-mono font-semibold text-foreground shadow-2xs">
                              {k}
                            </kbd>
                            {idx < item.keys.length - 1 && (
                              <span className="text-[10px] text-muted-foreground">+</span>
                            )}
                          </React.Fragment>
                        ))}
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
      </DialogContent>
    </Dialog>
  );
};
