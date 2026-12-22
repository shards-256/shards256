/** Scrolls an element into view, respecting the visitor's reduced-motion preference. */
export const scrollToId = (id: string, block: ScrollLogicalPosition = "start"): void => {
  const element = document.getElementById(id);
  if (!element) return;
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  element.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block });
};

/** True when a keyboard event comes from a field the visitor is typing into. */
export const isTypingTarget = (target: EventTarget | null): boolean =>
  target instanceof HTMLElement &&
  (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName));
