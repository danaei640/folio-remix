import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '../../lib/cn';

const badgeVariants = cva(
  'inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium font-sans-ui whitespace-nowrap shrink-0 transition-colors',
  {
    variants: {
      variant: {
        default:
          'border-[#1E40AF]/25 bg-[#1E40AF]/10 text-[#1E40AF] dark:border-[#38BDF8]/30 dark:bg-[#38BDF8]/15 dark:text-[#38BDF8]',
        secondary:
          'border-border bg-surface text-text-secondary',
        outline:
          'border-border bg-transparent text-foreground',
        amber:
          'border-[#CA8A04]/35 bg-[#CA8A04]/12 text-[#A16207] dark:text-[#FACC15]',
        success:
          'border-[#059669]/30 bg-[#059669]/10 text-[#047857] dark:text-[#34D399]',
        destructive:
          'border-destructive/30 bg-destructive/10 text-destructive dark:text-[#F87171]',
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
