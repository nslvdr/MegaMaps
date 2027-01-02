<script lang="ts">
  import type { Snippet } from "svelte";
  // A dialog's buttons: the main action first and full width, the rest sharing
  // the row beneath it; `row` puts them all on one row, each as wide as its words
  // need, stacking them only when they can't fit.
  let { children, row = false, id, hidden = false, class: className = "" }:
    { children: Snippet; row?: boolean; id?: string; hidden?: boolean; class?: string } = $props();
</script>

<div {id} {hidden} class={["mt-20 flex gap-8 flex-wrap", row ? "*:flex-auto *:whitespace-nowrap" : "*:flex-1 *:first:basis-full", className]}>
  {@render children()}
</div>
