<script lang="ts">
  import { markerKinds, type MapMarker } from "../../viewer/navigation";
  import { centredKindIcon } from "../icons";
  import Icon from "./Icon.svelte";
  // A kind of place as a round icon, where it's a choice rather than a pin:
  // filled with its colour while it shows, outlined once it's hidden.
  let { kind, on }: { kind: MapMarker["kind"]; on: boolean } = $props();
</script>

<span style:--k={markerKinds[kind].color} data-on={on} class={["grid size-32 shrink-0 place-items-center rounded-full border transition-colors duration-fast",
  on ? "border-k bg-k text-black" : "border-k/60 bg-transparent text-k"]}><Icon svg={centredKindIcon(kind)} class="size-20" /></span>
