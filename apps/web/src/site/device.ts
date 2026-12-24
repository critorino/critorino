const SYSTEMS: readonly (readonly [RegExp, string])[] = [[/Android/, "android"], [/Windows/, "windows"], [/Linux|X11/, "linux"]];

/** Points at the download for the device in use. The rest stay where they are. */
export function markDevice(): void {
  const system = SYSTEMS.find(([pattern]) => pattern.test(navigator.userAgent))?.[1];
  document.querySelector(`.shelf-row[data-system="${system}"]`)?.classList.add("is-mine");
}
