import { defineMain } from '@storybook/react-vite/node';

/**
 * Storybook configuration for Folio-remix.
 *
 * Conventions:
 * - Co-locate component stories next to their components (e.g., `src/components/ui/button.stories.tsx`
 *   or `src/ui/HeaderBar.stories.tsx`), or place shared/system documentation under `src/stories/`.
 * - Vite configuration (`vite.config.ts`), including `@tailwindcss/vite`, `@vitejs/plugin-react`,
 *   and the `@/` path alias, is inherited automatically by `@storybook/react-vite`.
 */
export default defineMain({
  stories: [
    '../src/**/*.mdx',
    '../src/**/*.stories.@(js|jsx|mjs|ts|tsx)',
  ],
  addons: [
    '@storybook/addon-a11y',
    '@storybook/addon-docs',
  ],
  framework: '@storybook/react-vite',
  // Serve `public/` so local @font-face assets (/Farhang2-*.woff2) and icons resolve identically to the app.
  staticDirs: ['../public'],
});
