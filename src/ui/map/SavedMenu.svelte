<script lang="ts">
  import { t } from "../../i18n";
  import { icons } from "../icons";
  import Icon from "../kit/Icon.svelte";
  import KindIcon from "../kit/KindIcon.svelte";
  import { popoverPosition } from "../popover-position";
  import type { ViewerControls } from "../viewer-controls.svelte";

  // View's checklist of the kinds of place on the map, or a Saved section's menu: its order, picked once, and for places the kinds to
  // show, several at a time; each ticks what's chosen. It sits beside the panel,
  // outside its scrolling content, kept inside the panel's edges.
  let { controls }: { controls: ViewerControls } = $props();
  const WIDTH = 256;
  const row = `relative flex min-h-46 w-full items-center gap-12 rounded-sm bg-transparent px-12 py-4 text-left text-body font-semibold
    enabled:hover:bg-fill-strong enabled:active:bg-fill-strong`;
  // Centred in the width of a kind's round icon, so every label lines up.
  const symbol = "mx-4 size-24 shrink-0 text-muted";
  let menu: HTMLElement;
  const open = $derived(!!controls.menu && controls.rowMenu === controls.menu);
  const groups = $derived((controls.tick, controls.placeOrder, controls.routeOrder, controls.menu ? controls.menuGroups() : []));
  const label = $derived(controls.menu === "routes-order" ? t("Order routes") : controls.menu === "places-kinds" ? t("Place types") : t("Order and filter places"));

  // Placed once it's laid out, again after the panel has risen into place.
  $effect(() => {
    controls.settled;
    groups;
    if (!open || !controls.menu) return;
    const anchor = document.getElementById(controls.menu), sheet = document.getElementById("sheet");
    const origin = menu.offsetParent?.getBoundingClientRect();
    if (!anchor || !sheet || !origin) return;
    const panel = sheet.getBoundingClientRect(), button = anchor.getBoundingClientRect();
    // View is short, so its checklist runs on below it, clear of the home bar,
    // and beside the Places tile, whose count stays in sight. It never rises over
    // the panel's title and Close: with too many kinds to fit, it scrolls.
    const kinds = controls.menu === "places-kinds";
    const bounds = kinds ? { left: panel.left, right: panel.right, top: button.bottom - 4, bottom: Math.max(panel.bottom, origin.bottom - 26) } : panel;
    menu.style.width = `${Math.max(0, Math.min(WIDTH, panel.width - 16))}px`;
    const position = popoverPosition(kinds ? { left: button.left, right: panel.right - 20, top: button.top, bottom: button.bottom } : button, bounds, { width: WIDTH, height: menu.scrollHeight + 2 });
    menu.style.left = `${position.left - origin.left}px`;
    menu.style.top = `${position.top - origin.top}px`;
    menu.style.maxHeight = `${position.maxHeight}px`;
  });
</script>

<div bind:this={menu} id="saved-section-menu" role="menu" aria-label={label} data-menu hidden={!open}
  class="motion absolute z-5 w-216 origin-top-right overflow-y-auto overscroll-contain rounded-md border border-glass-line bg-bg p-8 shadow-popover
    [--enter-from:scale(0.92)]">
  {#if controls.menu === "places-kinds"}
    <!-- Greyed rather than gone while every kind shows, so the list doesn't jump. -->
    <div class="mb-8 border-b border-line pb-8">
      <button type="button" id="kinds-reset" role="menuitem" disabled={groups.every((group) => group.items.every((item) => item.checked))}
        onclick={() => controls.showAllKinds()} class={row}>
        <Icon svg={icons.reset} class={symbol} /><span>{t("Show all types")}</span>
      </button>
    </div>
  {/if}
  {#each groups as group, index (group.label)}
    {#if group.label}
      <div class={["px-12 py-4 text-small font-semibold text-muted", index > 0 && "mt-8 border-t border-line pt-12"]}>{group.label}</div>
    {/if}
    {#each group.items as item (item.label)}
      <button type="button" role={item.role} aria-checked={item.checked} onclick={item.action} class={row}>
        {#if item.kind}<KindIcon kind={item.kind} on={item.on} />{:else}<Icon svg={item.icon} class={symbol} />{/if}<span>{item.label}</span>
        <Icon svg={icons.check} class={["ml-auto size-20 text-neon-saved", !item.checked && "invisible"].filter(Boolean).join(" ")} />
      </button>
    {/each}
  {/each}
</div>
