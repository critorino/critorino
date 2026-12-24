const SWIPE = 48;

/** The opening turns by itself. Its clock is the line that fills under the chosen tab, so pausing it is only a matter of style. */
export function turnStage(): void {
  const stage = document.getElementById("stage");
  const tabs = Array.from(stage?.querySelectorAll<HTMLButtonElement>(".stage-tabs button") ?? []);
  const slides = Array.from(stage?.querySelectorAll<HTMLElement>(".slide") ?? []);
  const pause = stage?.querySelector<HTMLButtonElement>(".stage-pause");
  if (!stage || !pause || slides.length !== tabs.length) return;
  const bar = tabs[0]!.parentElement!;
  let at = 0;

  const show = (next: number): void => {
    at = (next + slides.length) % slides.length;
    slides.forEach((slide, index) => { slide.classList.toggle("is-on", index === at); slide.inert = index !== at; });
    tabs.forEach((tab, index) => tab.setAttribute("aria-pressed", String(index === at)));
    const tab = tabs[at]!;
    bar.scrollTo({ left: tab.offsetLeft - (bar.clientWidth - tab.offsetWidth) / 2, behavior: "smooth" });
  };
  const stop = (still: boolean): void => {
    stage.toggleAttribute("data-still", still);
    pause.setAttribute("aria-pressed", String(still));
  };

  tabs.forEach((tab, index) => tab.addEventListener("click", () => { stop(true); show(index); }));
  pause.addEventListener("click", () => stop(!stage.hasAttribute("data-still")));
  bar.addEventListener("animationend", (event) => { if (event.animationName === "stage-turn") show(at + 1); });

  let from: Touch | undefined;
  stage.addEventListener("touchstart", (event) => { from = bar.contains(event.target as Node) ? undefined : event.touches[0]; }, { passive: true });
  stage.addEventListener("touchend", (event) => {
    const to = event.changedTouches[0];
    if (!from || !to) return;
    const across = to.clientX - from.clientX;
    if (Math.abs(across) < SWIPE || Math.abs(across) < 2 * Math.abs(to.clientY - from.clientY)) return;
    stop(true);
    show(at + (across < 0 ? 1 : -1));
  }, { passive: true });

  new IntersectionObserver(([entry]) => stage.toggleAttribute("data-away", !entry!.isIntersecting), { threshold: 0.35 }).observe(stage);
  show(0);
}
