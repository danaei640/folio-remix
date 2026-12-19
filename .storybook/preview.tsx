import React, { useEffect } from 'react';
import { DirectionProvider } from '@radix-ui/react-direction';
import { definePreview } from '@storybook/react-vite';
import addonA11y from '@storybook/addon-a11y';
import addonDocs from '@storybook/addon-docs';
import { TooltipProvider } from '../src/components/ui/tooltip';

// Load Tailwind v4, @theme design tokens, @font-face rules, and light/dark CSS variables.
import '../src/index.css';

export default definePreview({
  addons: [addonA11y(), addonDocs()],

  // Generate an Autodocs page for every component story automatically.
  tags: ['autodocs'],

  globalTypes: {
    theme: {
      name: 'Theme',
      description: 'Toggle light/dark mode (.dark class on <html>)',
      toolbar: {
        icon: 'circlehollow',
        items: [
          { value: 'light', icon: 'sun', title: 'Light' },
          { value: 'dark', icon: 'moon', title: 'Dark' },
        ],
        dynamicTitle: true,
      },
    },
    direction: {
      name: 'Direction',
      description: 'Text direction (matches app default RTL)',
      toolbar: {
        icon: 'transfer',
        items: [
          { value: 'rtl', title: 'RTL (fa)' },
          { value: 'ltr', title: 'LTR (en)' },
        ],
        dynamicTitle: true,
      },
    },
  },

  initialGlobals: {
    theme: 'light',
    direction: 'rtl',
  },

  parameters: {
    layout: 'centered',
    controls: {
      expanded: true,
      matchers: {
        color: /(background|color)$/i,
        date: /Date$/i,
      },
    },
    docs: {
      toc: true,
    },
  },

  decorators: [
    (Story, context) => {
      const theme = (context.globals.theme as 'light' | 'dark' | undefined) ?? 'light';
      const dir = (context.globals.direction as 'rtl' | 'ltr' | undefined) ?? 'rtl';
      const isDark = theme === 'dark';

      useEffect(() => {
        const root = document.documentElement;
        root.classList.toggle('dark', isDark);
        root.dir = dir;
        root.lang = dir === 'rtl' ? 'fa' : 'en';
        document.body.className = 'bg-background text-foreground antialiased';
      }, [isDark, dir]);

      return (
        <DirectionProvider dir={dir}>
          <TooltipProvider delayDuration={250}>
            <div dir={dir} className="bg-background text-foreground font-sans antialiased">
              <Story />
            </div>
          </TooltipProvider>
        </DirectionProvider>
      );
    },
  ],
});
