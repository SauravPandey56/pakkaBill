import type { ComponentProps } from "react";

const variants = {
  primary: "btn-primary", quiet: "btn-quiet", plain: "btn-plain", danger: "btn-danger",
} as const;
const sizes = { sm: "btn-sm", md: "", lg: "btn-lg" } as const;

export interface ButtonStyle { variant?: keyof typeof variants; size?: keyof typeof sizes }

/** Class names for a link that looks like a button. */
export const buttonClass = ({ variant = "primary", size = "md" }: ButtonStyle = {}) => ["btn", variants[variant], sizes[size]].filter(Boolean).join(" ");

type Props = ComponentProps<"button"> & ButtonStyle & { busy?: boolean };

/** While busy the button keeps its width, ignores clicks and says so to screen readers. */
export function Button({ variant, size, busy = false, className = "", type = "button", disabled, children, ...rest }: Props) {
  return (
    <button type={type} disabled={disabled || busy} aria-busy={busy || undefined} className={`${buttonClass({ variant, size })} ${className}`} {...rest}>
      {busy && <span aria-hidden="true" className="size-4 animate-spin rounded-full border-2 border-current border-r-transparent" />}
      {children}
    </button>
  );
}
