import React, { useRef, useCallback, useEffect } from 'react';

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

  const screenY = textareaRect.top + caret.top - textarea.scrollTop + cursorHeight + 6;
  const spaceBelow = window.innerHeight - screenY;
  const spaceAbove = textareaRect.top + caret.top - textarea.scrollTop;
  const opensUpward = spaceBelow < menuHeight && spaceAbove > spaceBelow;

  const top = opensUpward
    ? Math.max(0, cursorYInBlock - menuHeight - 6)
    : cursorYInBlock + cursorHeight + 6;

  let left: number;
  if (isRtl) {
    left = cursorXInBlock - menuWidth + 24;
  } else {
    left = cursorXInBlock;
  }

  left = Math.max(8, Math.min(left, Math.max(8, blockWidth - menuWidth - 8)));

  return { top, left };
}

export interface AutoResizeTextareaProps {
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
}

export const AutoResizeTextarea: React.FC<AutoResizeTextareaProps> = ({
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
