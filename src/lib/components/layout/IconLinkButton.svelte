<script lang="ts">
  import type { Snippet } from "svelte";
  import { Button, type ButtonVariant } from "$lib/components/ui/button";

  type Props = {
    href: string;
    ariaLabel: string;
    tooltip?: string;
    target?: string;
    rel?: string;
    children?: Snippet;
    class?: string;
    tabindex?: 0 | -1;
    variant?: ButtonVariant;
  };

  let {
    href,
    ariaLabel,
    tooltip = ariaLabel,
    target = "_blank",
    rel = "noreferrer noopener",
    children,
    class: className,
    tabindex,
    variant = "outline",
  }: Props = $props();
</script>

<Button
  {href}
  {target}
  {rel}
  {tabindex}
  aria-label={ariaLabel}
  data-link-tooltip={tooltip}
  {variant}
  size="icon"
  class={className}
>
  {@render children?.()}
</Button>
