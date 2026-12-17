import * as React from 'react';
import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '../../lib/cn';

const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 rounded-lg text-xs font-medium font-sans-ui transition-[color,background-color,border-color,box-shadow,transform] duration-150 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 cursor-pointer',
  {
    variants: {
      variant: {
        default:
          'bg-[var(--primary)] text-white hover:bg-[var(--primary-hover)] dark:bg-[var(--primary-hover)] dark:hover:bg-[var(--primary-hover)] shadow-2xs',
        secondary:
          'bg-surface text-foreground border border-border hover:bg-surface-alt hover:border-[var(--primary)]/40 dark:hover:border-[var(--primary)]/40',
        outline:
          'border border-border bg-card text-foreground hover:bg-surface hover:border-[var(--primary)]/50 dark:hover:border-[var(--primary)]/50',
        ghost:
          'text-text-secondary hover:bg-surface hover:text-foreground',
        destructive:
          'bg-destructive text-destructive-foreground hover:bg-destructive/90 shadow-2xs',
        destructiveOutline:
          'border border-destructive/35 bg-destructive/8 text-destructive hover:bg-destructive/15',
        amber:
          'border border-[var(--tertiary)]/40 bg-[var(--tertiary)]/12 text-[var(--on-tertiary-container)] dark:text-[var(--on-tertiary-container)] hover:bg-[var(--tertiary)]/20',
        subtlePrimary:
          'bg-[var(--primary)]/10 text-[var(--primary)] dark:bg-[var(--primary)]/15 dark:text-[var(--primary)] hover:bg-[var(--primary)]/18 dark:hover:bg-[var(--primary)]/25',
        link:
          'text-[var(--primary)] dark:text-[var(--primary)] underline-offset-4 hover:underline p-0 h-auto',
      },
      size: {
        default: 'h-9 px-4 py-2',
        sm: 'h-8 px-3 py-1.5 text-xs',
        xs: 'h-7 px-2.5 py-1 text-[11px]',
        lg: 'h-10 px-5 py-2.5 text-sm font-semibold',
        icon: 'h-9 w-9 p-0',
        iconSm: 'h-8 w-8 p-0',
        iconTouch: 'min-h-[40px] min-w-[40px] p-2',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, type = 'button', ...props }, ref) => {
    const Comp = asChild ? Slot : 'button';
    return (
      <Comp
        ref={ref}
        type={asChild ? undefined : type}
        className={cn(buttonVariants({ variant, size, className }))}
        {...props}
      />
    );
  }
);
Button.displayName = 'Button';

export { buttonVariants };
