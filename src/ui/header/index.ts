export { IndexHeader } from './IndexHeader';
export { HeaderBrand } from './HeaderBrand';
export { HeaderNav } from './HeaderNav';
export { HeaderMoreMenu } from './HeaderMoreMenu';
export { useHeaderScrollState } from './useHeaderScrollState';
export {
  HEADER_COLLAPSE_BREAKPOINT_PX,
  DEFAULT_HEADER_LABELS,
  computeScrolledState,
  sanitizeNavItems,
  resolveAuthMenuModel,
  getBrandMonogram,
  mergeHeaderLabels,
  type AuthMenuModel,
} from './headerLogic';
export type {
  HeaderBrandConfig,
  HeaderNavItem,
  HeaderAuthState,
  HeaderThemeMode,
  HeaderMoreMenuItem,
  HeaderLabels,
  IndexHeaderProps,
} from './types';
