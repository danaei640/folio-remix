import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '../../lib/cn';

const badgeVariants = cva(
  'inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium font-sans-ui whitespace-nowrap shrink-0 transition-colors',
  {
    variants: {
      variant: {
        default:
          'border-[var(--primary)]/25 bg-[var(--primary)]/10 text-[var(--primary)] dark:border-[var(--primary)]/30 dark:bg-[var(--primary)]/15 dark:text-[var(--primary)]',
        secondary:
          'border-border bg-surface text-text-secondary',
        outline:
          'border-border bg-transparent text-foreground',
        amber:
          'border-[var(--tertiary)]/35 bg-[var(--tertiary)]/12 text-[var(--on-tertiary-container)] dark:text-[var(--on-tertiary-container)]',
        success:
          'border-[var(--success)]/30 bg-[var(--success)]/10 text-[var(--success-foreground)] dark:text-[var(--success-foreground)]',
        destructive:
          'border-destructive/30 bg-destructive/10 text-destructive dark:text-[var(--error)]',
      },
    },
    defaultVariants: {
      variant: 'secondary',
    },
  }
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}

export { badgeVariants };
