<script lang="ts">
  import { t } from "../../i18n";
  import { icons } from "../icons";
  import FilterButton from "../kit/FilterButton.svelte";
  import type { SectionMenu, ViewerControls } from "../viewer-controls.svelte";
  import SavedRows from "./SavedRows.svelte";
  import SectionTitle from "./SectionTitle.svelte";

  // Saved: routes, then places, each with its order and, for places, a filter
  // by type. Rows are built only while the panel shows.
  let { controls, hidden }: { controls: ViewerControls; hidden: boolean } = $props();
  const counts = $derived((controls.tick, { routes: controls.state.routes.length, places: controls.state.markers.length }));
  const rows = $derived.by(() => {
    controls.tick;
    controls.confirming;
    return hidden ? { places: [], routes: [] } : controls.savedRows();
  });
</script>

<!-- A section's order and filter, once it has two items. -->
{#snippet menu(id: SectionMenu, label: string, count: number, active = false)}
  <FilterButton {id} {label} open={controls.rowMenu === id} {active} hidden={count < 2} onclick={() => controls.toggleMenu(id)} class="-my-8 -mr-8" />
{/snippet}

<div id="sheet-saved" {hidden}>
  <SectionTitle id="saved-routes-title" icon={icons.route} label={t("Routes")} count={String(counts.routes)} countId="saved-routes-count"
    color="var(--kind-route)" first>
    {@render menu("routes-order", t("Order routes"), counts.routes)}
  </SectionTitle>
  {#if !hidden}
    <SavedRows {controls} id="route-list" labelledby="saved-routes-title" rows={rows.routes} empty={t("No routes yet. Tap Add, then Route.")}
      color="var(--kind-route)" />
  {/if}
  <SectionTitle id="saved-places-title" icon={icons.pin} label={t("Places")} countId="saved-places-count" color="var(--kind-place)"
    count={controls.placeKinds.size ? `${rows.places.length}/${counts.places}` : String(counts.places)}>
    {@render menu("places-order", t("Order and filter places"), counts.places, controls.placeKinds.size > 0)}
  </SectionTitle>
  {#if !hidden}
    <SavedRows {controls} id="marker-list" labelledby="saved-places-title" rows={rows.places} empty={t("No places yet. Hold the map to add one.")}
      color="var(--kind-place)" />
  {/if}
</div>
