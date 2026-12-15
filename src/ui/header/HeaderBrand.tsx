import React, { useEffect, useState } from 'react';
import { getBrandMonogram } from './headerLogic';
import type { HeaderBrandConfig } from './types';

export interface HeaderBrandProps {
  brand: HeaderBrandConfig;
}

/**
 * Leading brand lockup: fixed-dimension logo mark + product name.
 * Uses a semantic anchor (never `<h1>`) so the page body retains the sole `<h1>`.
 * Resilient to missing or failed logo images without causing layout shift.
 */
export const HeaderBrand: React.FC<HeaderBrandProps> = ({ brand }) => {
  const [imageFailed, setImageFailed] = useState<boolean>(false);

  useEffect(() => {
    setImageFailed(false);
  }, [brand.logoSrc]);

  const showImage = Boolean(brand.logoSrc) && !imageFailed;
  const monogram = getBrandMonogram(brand.name, brand.fallbackMonogram);
  const resolvedLogoAlt =
    brand.logoAlt !== undefined ? brand.logoAlt : brand.name ? '' : 'Logo';

  const handleClick = (event: React.MouseEvent<HTMLAnchorElement>) => {
    if (brand.onClick) {
      brand.onClick(event);
    }
  };

  return (
    <a
      href={brand.href ?? '/'}
      onClick={handleClick}
      className="group inline-flex items-center gap-[var(--header-brand-gap)] min-w-0 shrink-0 rounded-md py-1 text-foreground transition-colors duration-150 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
    >
      <span className="inline-flex h-[var(--header-logo-size)] w-[var(--header-logo-size)] shrink-0 items-center justify-center overflow-hidden rounded-md">
        {showImage ? (
          <img
            src={brand.logoSrc}
            alt={resolvedLogoAlt}
            width={28}
            height={28}
            decoding="async"
            referrerPolicy="no-referrer"
            onError={() => setImageFailed(true)}
            className="h-full w-full object-contain transition-transform duration-150 group-hover:scale-105 motion-reduce:transition-none motion-reduce:group-hover:scale-100"
          />
        ) : (
          <span
            aria-hidden="true"
            className="inline-flex h-full w-full items-center justify-center rounded-md border border-border bg-surface text-xs font-serif-display font-bold text-primary select-none"
          >
            {monogram}
          </span>
        )}
      </span>

      <span className="max-w-[var(--header-brand-max-width)] truncate font-serif-display text-lg font-black tracking-tight leading-none text-foreground group-hover:text-primary transition-colors duration-150">
        {brand.name}
      </span>
    </a>
  );
};
