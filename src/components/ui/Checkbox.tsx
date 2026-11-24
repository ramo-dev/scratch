import * as React from "react";
import * as CheckboxPrimitive from "@radix-ui/react-checkbox";
import { CheckIcon } from "../icons";
import { cn } from "../../lib/utils";

export interface CheckboxProps {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  disabled?: boolean;
  className?: string;
  "aria-label"?: string;
  tabIndex?: number;
  onKeyDown?: (event: React.KeyboardEvent<HTMLButtonElement>) => void;
}

/**
 * shadcn-style checkbox built on the Radix primitive. Radix provides the
 * Space/Enter keyboard toggle and `role="checkbox"` semantics; this component
 * only supplies the visual treatment.
 */
export function Checkbox({
  checked,
  onCheckedChange,
  disabled = false,
  className,
  "aria-label": ariaLabel,
  tabIndex = 0,
  onKeyDown,
}: CheckboxProps): React.ReactElement {
  return (
    <CheckboxPrimitive.Root
      type="button"
      checked={checked}
      onCheckedChange={(state) => onCheckedChange(state === true)}
      disabled={disabled}
      aria-label={ariaLabel}
      tabIndex={tabIndex}
      onKeyDown={onKeyDown}
      className={cn(
        "flex h-4 w-4 shrink-0 items-center justify-center rounded-[4px] border border-border bg-bg-secondary p-0",
        "transition-colors cursor-pointer select-none",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-1",
        "data-[state=checked]:border-accent data-[state=checked]:bg-accent data-[state=checked]:text-text-inverse",
        "disabled:cursor-not-allowed disabled:opacity-50",
        className,
      )}
    >
      <CheckboxPrimitive.Indicator className="flex items-center justify-center text-text-inverse">
        <CheckIcon className="h-3 w-3 stroke-[3]" />
      </CheckboxPrimitive.Indicator>
    </CheckboxPrimitive.Root>
  );
}
