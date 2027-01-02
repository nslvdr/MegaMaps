<script lang="ts">
  import type { ClassValue } from "svelte/elements";
  import { icons } from "../icons";
  import Icon from "./Icon.svelte";
  // Opens the section menu: a 44px target around a small ring in its
  // section's colour (--k), filled while the menu is open or something is filtered out.
  let { id, label, open, active = false, hidden = false, class: className = "", onclick }:
    { id: string; label: string; open: boolean; active?: boolean; hidden?: boolean; class?: ClassValue; onclick: () => void } = $props();
</script>

<button type="button" {id} data-menu aria-label={label} aria-haspopup="menu" aria-expanded={open} aria-controls={open ? "saved-section-menu" : undefined}
  {hidden} {onclick} class={["grid size-44 place-items-center rounded-full bg-transparent p-0", className]}
  ><Icon svg={icons.filter} class={["size-28 rounded-full p-6", open || active ? "bg-k text-black"
    : "text-k tint-k/14 inset-ring inset-ring-k/60"].join(" ")} /></button>
