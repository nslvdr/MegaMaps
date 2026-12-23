import type { Message } from "./i18n";

/** What a release changed for users, in English with French in src/locales/fr.ts.
 *  `commit` is the last dev commit it covers. A value that changed, such as a
 *  limit, reads "Thing: before → after". */
export type Release = {
  date: string;
  commit: string;
  added?: Message[];
  changed?: Message[];
  fixed?: Message[];
  /** After the changes, What's new asks "What would you add to the app?";
   *  answers reach PostHog as `release_answered`. */
  ask?: true;
};

/** Newest first. */
export const changelog: Release[] = [
  {
    date: "2026-12-23",
    commit: "79bb3da",
    fixed: [
      "Restoring a backup works again.",
      "Deleting a map and running text detection from the library work again.",
      "Damaged or incomplete backups and shared maps say what went wrong and what to do.",
      "When a device runs out of memory or storage while preparing a map, the app says so and what to try.",
      "Text detection says when it needs a connection to download its files first.",
    ],
    ask: true,
  },
  {
    date: "2026-11-11",
    commit: "eb4ac12",
    added: [
      "See the streets above your map: tap Set up map and match two spots on your map with the same spots on the streets.",
      "A scale bar on the map shows distances at the current zoom. Tap it to change the scale.",
      "Choose the colour and brightness of the streets in View. They fade as you zoom in, so your map stays readable.",
      "Settings starts with your year of trips, your records and totals, and is now split into pages.",
      "New settings: keep the screen on, photo size, backup reminders, what opens at start-up, and the look of the menu bar.",
      "The library reminds you how many changes aren’t backed up yet.",
    ],
    changed: [
      "In View, the map and the streets each have their own brightness.",
      "Settings shows your nickname and how long you’ve had Mega Maps.",
    ],
    ask: true,
  },
  {
    date: "2026-11-04",
    commit: "1f435e3",
    added: [
      "Finished trips show distance, time, pace and places, with a logbook of marks, a name of their own and Save as route.",
      "The Trail panel explains what a trip is for and how it works.",
      "The bottom bar shows how long a trip has run.",
    ],
    changed: [
      "The bottom bar is now Saved, Search, Trail, Measure and Add.",
      "Open panels take the bottom bar’s place, and show more on tall screens.",
      "A running trip shows distance and time first, with End trip and Mark here within thumb’s reach.",
      "Only the field you’re typing in moves for the keyboard, and the page dims around it.",
      "Screens, panels and new places animate as they open, with the same timing everywhere.",
      "A new place’s name starts empty and hints its kind; left empty, it takes that name.",
    ],
    fixed: [
      "On Android, sharing a map or saving a backup no longer fails with “Permission denied”: the file goes to your downloads instead.",
      "JPEG maps up to 16 megapixels import in browsers with WebAssembly turned off, and larger ones say what to do.",
      "What’s new always shows how much is left to read.",
    ],
  },
  {
    date: "2026-11-03",
    commit: "7a030a9",
    added: [
      "Text detection and map preparation show roughly how long is left.",
      "Search finds words in any order.",
      "Ask a question, suggest a feature or report a problem from Settings; error messages offer to report the problem.",
      "Settings has a What’s new row with the changes in every version.",
    ],
    changed: [
      "Map size limit: 300 → 600 megapixels.",
      "Larger images, up to 1,000 megapixels, are shrunk instead of refused.",
      "Imports and text detection are faster, and search keeps up on maps with lots of text.",
      "The app asks before running text detection.",
      "Route names open as balloons, like place names.",
      "Delete everything becomes Reset: delete all data, or also put every setting back to its default.",
      "Errors such as an unreadable file, a full device or a PDF say what to do, in the app’s language.",
      "Empty Saved lists say how to add a place or a route.",
      "Settings shows the time of each version, not just the day.",
      "The Highlight saved button is gone.",
    ],
    fixed: [
      "The page behind a dialog no longer scrolls.",
      "A part of the map that failed to load is loaded again instead of staying blank.",
      "Map previews in the main menu are square and no longer flash when you come back.",
      "The plane icon turns lime when the app is ready offline.",
      "Photo descriptions and unfinished routes are in French too.",
    ],
  },
];
