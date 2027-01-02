<script lang="ts">
  import { locale, t } from "../../i18n";
  import { preference } from "../../preferences";
  import { speedDelays } from "../../viewer/compass";
  import { NORTH_MAX, NORTH_MIN } from "../../viewer/navigation";
  import { icons } from "../icons";
  import Icon from "../kit/Icon.svelte";
  import type { ViewerControls } from "../viewer-controls.svelte";
  import { fieldHelp, panelCard, panelRow, rowIcon, rowText } from "./styles";

  // Rotation is one list: each row is a mode, or Compass mode with how it
  // follows; the chosen row is tinted and checked. Auto's speeds only show for
  // Compass mode, and the map's north offset for it or the beam.
  let { controls, hidden }: { controls: ViewerControls; hidden: boolean } = $props();
  const view = $derived.by(() => {
    controls.tick;
    const mode = controls.state.rotationMode;
    return { mode, follow: preference("compass-follow"), speed: preference("compass-speed"), north: controls.state.northOffset,
      beam: controls.state.beam,
      help: controls.compassHelp() };
  });
  const choices = [
    { id: "rotation-locked", label: t("Locked"), help: t("Rotation is locked."), icon: icons.rotationLock },
    { id: "rotation-free", label: t("Manual"), help: t("Turn the map freely with two fingers."), icon: icons.freeRotation },
    { id: "compass-follow-tap", label: t("Tap"), help: t("Double-tap the map to orient it with the compass."), icon: icons.followTap },
    { id: "compass-follow-auto", label: t("Auto"), help: t("The map follows the compass on its own."), icon: icons.compass },
  ] as const;
  const chosen = (id: (typeof choices)[number]["id"]) =>
    id === "rotation-locked" ? view.mode === "locked" : id === "rotation-free" ? view.mode === "free"
    : view.mode === "compass" && id === `compass-follow-${view.follow}`;
  function pick(id: (typeof choices)[number]["id"]) {
    if (id === "rotation-locked") controls.setRotationMode("locked");
    else if (id === "rotation-free") controls.setRotationMode("free");
    else controls.pickFollow(id === "compass-follow-tap" ? "tap" : "auto");
  }
  // Slowest first, as one pill; the line below says how long a heading must hold.
  const speeds = [["mid", t("Mid"), icons.speedMid], ["high", t("High"), icons.speedHigh], ["live", t("Live"), icons.speedLive]] as const;
  const beams = [["off", t("Off")], ["1", t("{minutes} min", { minutes: 1 })], ["5", t("{minutes} min", { minutes: 5 })], ["always", t("Always")]] as const;
  // One pill of choices side by side.
  const segments = "grid auto-cols-fr grid-flow-col gap-4 rounded-pill border border-line bg-fill p-4";
  const segment = `relative flex min-h-44 min-w-0 cursor-pointer items-center justify-center gap-4 rounded-pill text-small font-medium text-muted
    has-checked:text-text has-checked:tint-c/18 has-checked:inset-ring has-checked:inset-ring-c/45 has-checked:[&>svg]:text-c`;
  // A wheel of whole degrees, like the iOS Clock picker; the middle one is chosen.
  const degrees = Array.from({ length: NORTH_MAX - NORTH_MIN + 1 }, (_, i) => NORTH_MIN + i);
  const fill = "absolute inset-0 m-0 size-full cursor-pointer opacity-0";
</script>

{#snippet choice(item: (typeof choices)[number])}
  {@const on = chosen(item.id)}
  <label class={[panelRow, "relative cursor-pointer", on && !(item.id === "compass-follow-auto") && "bg-c/7"]}>
    <input type="radio" name="rotation" id={item.id} checked={on} onchange={() => pick(item.id)}
      onclick={() => item.id.startsWith("compass") && controls.retryCompass()} class="pointer-events-none absolute opacity-0" />
    <span class={[rowIcon, !on && "bg-fill! text-muted!"]}><Icon svg={item.icon} /></span>
    <span class={rowText}><strong>{item.label}</strong><small class="text-small leading-compact text-muted">{item.help}</small></span>
    <Icon svg={icons.check} class={["size-20 text-c", !on && "invisible"].filter(Boolean).join(" ")} />
  </label>
{/snippet}

<div id="sheet-rotation" {hidden}>
  <div class={panelCard}>
    {#each choices.slice(0, 3) as item (item.id)}{@render choice(item)}{/each}
    <!-- Auto and its speeds read as one tinted block while Auto is chosen. -->
    <div class={chosen("compass-follow-auto") ? "bg-c/7" : ""}>
      {@render choice(choices[3])}
      <div id="speed-field" hidden={view.mode !== "compass" || view.follow !== "auto"} class="px-12 pb-12">
        <div role="radiogroup" aria-label={t("Speed")} aria-describedby="speed-help"
          class={[segments, "narrow:rounded-md"]}>
          {#each speeds as [speed, label, icon] (speed)}
            <label class={[segment, "narrow:flex-col narrow:gap-2 narrow:rounded-sm narrow:py-6"]}>
              <input type="radio" name="compass-speed" id="compass-speed-{speed}" checked={view.speed === speed}
                onchange={() => controls.pickSpeed(speed)} class={fill} /><Icon svg={icon} class="size-18 flex-none" /><span>{label}</span>
            </label>
          {/each}
        </div>
        <!-- Live costs a lot of battery, so that warning gets its own line. -->
        <p id="speed-help" class={[fieldHelp, "mb-0"]}>
          {#if view.speed === "live"}{t("Instant.")}<span class="block text-danger">{t("Very hungry for battery.")}</span>
          {:else}{t("Turns after {seconds} s in the same direction.", { seconds: (speedDelays[view.speed] / 1000).toLocaleString(locale) })}{/if}
        </p>
      </div>
    </div>
  </div>
  <!-- The beam goes with any mode: it shows the direction without turning the map. -->
  <div class={[panelCard, "mt-12"]}>
    <div>
      <div class={panelRow}>
        <span class={[rowIcon, view.beam === "off" && "bg-fill! text-muted!"]}><Icon svg={icons.beam} /></span>
        <span class={rowText}><strong id="beam-label">{t("Direction cone")}</strong><small id="beam-help" class="text-small leading-compact text-muted"
          >{t("A cone from the red dot shows where the phone points, after each mark.")}</small></span>
      </div>
      <div class="px-12 pb-12">
        <div role="radiogroup" aria-labelledby="beam-label" aria-describedby="beam-help" class={[segments, "auto-cols-auto!"]}>
          {#each beams as [time, label] (time)}
            <label class={segment}>
              <input type="radio" name="beam" id="beam-{time}" checked={view.beam === time} onchange={() => controls.setBeam(time)} class={fill} /><span>{label}</span>
            </label>
          {/each}
        </div>
        {#if view.beam === "always"}<p class={[fieldHelp, "mb-0 text-danger!"]}>{t("Uses more battery.")}</p>{/if}
      </div>
    </div>
  </div>
  <!-- Each row explains its mode, so the line below the list only reports the compass. -->
  <p id="rotation-help" role="status" hidden={!view.help} class={fieldHelp}>{view.help}</p>
  <div id="north-field" hidden={view.mode !== "compass" && view.beam === "off"} class={[panelCard, "mt-12"]}>
    <div class={panelRow}>
      <span class={rowIcon}><Icon svg={icons.north} /></span>
      <span class={rowText}><strong id="north-label">{t("North offset")}</strong><small id="north-help"
        class="text-small leading-compact text-muted">{t("Turn clockwise if the map’s top isn’t north")}</small></span>
      <!-- The band marks the chosen degree; an empty row above and below lets the
           first and last degrees reach the middle. -->
      <div class="relative w-84 shrink-0 rounded-sm before:pointer-events-none before:absolute before:inset-x-0 before:inset-y-32 before:rounded-sm before:bg-c/18">
        <div id="north-offset" role="spinbutton" aria-labelledby="north-label" aria-describedby="north-help" aria-valuemin={NORTH_MIN}
          aria-valuemax={NORTH_MAX} aria-valuenow={view.north} aria-valuetext={t("{degrees}° clockwise", { degrees: view.north })}
          onscroll={(event) => controls.northScrolled(event.currentTarget.scrollTop)}
          class="no-scrollbar relative h-96 snap-y snap-mandatory overflow-y-auto overscroll-contain [mask-image:linear-gradient(transparent,#000_35%,#000_65%,transparent)]
            before:block before:h-32 before:content-[''] after:block after:h-32 after:content-['']">
          {#each degrees as degree (degree)}
            <span aria-hidden="true" data-selected={degree === view.north || undefined}
              class={["block h-32 snap-center text-center text-body leading-[32px] tabular-nums", degree === view.north ? "font-strong text-text" : "text-muted"]}
              >{String(degree).replace("-", "−")}°</span>
          {/each}
        </div>
      </div>
    </div>
  </div>
</div>
