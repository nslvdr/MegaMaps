<script lang="ts">
  import { t } from "../../i18n";
  import type { ViewerControls } from "../viewer-controls.svelte";
  import { overMap } from "./styles";

  // Above the pill's right end, across from the scale: N is the map's north
  // and the needle is where the phone points, both as the map lies on screen.
  // It opens Rotation, which holds its switch, the map's north and what's wrong
  // when no needle shows.
  let { controls }: { controls: ViewerControls } = $props();
  const dial = $derived((controls.tick, controls.dialView()));
</script>

<div hidden={!dial || controls.tool !== "browse" || !!controls.openSheet}
  class={[overMap, "motion pointer-events-none bottom-[calc(var(--hud-bottom)+var(--dock-h)+8px)] z-5 flex justify-end"]}>
  {#if dial}
    <button type="button" id="direction-dial" aria-controls="sheet" onclick={() => controls.toggleSheet("rotation")}
      aria-label={t("Direction dial. Open Rotation")}
      class="pointer-events-auto grid size-56 place-items-center rounded-full border border-glass-line bg-black p-0 shadow-glass">
      <svg aria-hidden="true" viewBox="-28 -28 56 56" class="col-start-1 row-start-1 size-54 overflow-visible">
        <g id="dial-north" transform="rotate({dial.north})">
          <path d="M24 0h-4M-24 0h4M0 24v-4" fill="none" stroke="var(--muted)" stroke-width="1.5" stroke-linecap="round" />
          <text y="-14" text-anchor="middle" fill="var(--text)" class="text-small font-strong">N</text>
        </g>
        {#if dial.needle !== undefined}
          <path id="dial-needle" transform="rotate({dial.needle})" d="M0 -10L6.5 8L0 4.5L-6.5 8Z" fill="var(--neon-lock)" />
        {/if}
      </svg>
    </button>
  {/if}
</div>
