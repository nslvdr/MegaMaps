<script lang="ts">
  import { markerKinds, type MapMarker } from "../../viewer/navigation";
  import { centredKindIcon } from "../icons";
  import Icon from "./Icon.svelte";
  // A kind of place as a round icon, where it's a choice rather than a pin:
  // filled with its colour, dimmed once it's hidden.
  let { kind, on }: { kind: MapMarker["kind"]; on: boolean } = $props();
</script>

<span style:--k={markerKinds[kind].color} data-on={on} class={["grid size-32 shrink-0 place-items-center rounded-full bg-k text-black transition-opacity duration-fast",
  !on && "opacity-40"]}><Icon svg={centredKindIcon(kind)} class="size-20" /></span>
