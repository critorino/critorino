import { icon } from "../lib/icons.ts";

export function choiceButton(name: string, value: string, title: string, hint: string, mark?: SVGSVGElement): HTMLLabelElement {
  const label = document.createElement("label");
  label.className = mark ? "choice has-mark" : "choice";
  const input = document.createElement("input");
  input.type = "radio";
  input.name = name;
  input.value = value;
  if (mark) {
    const badge = document.createElement("span");
    badge.className = "coin-badge";
    badge.append(mark);
    label.append(badge);
  }
  const heading = document.createElement("span");
  heading.className = "choice-title";
  heading.textContent = title;
  label.append(input, heading);
  if (hint) {
    const detail = document.createElement("span");
    detail.className = "choice-hint";
    detail.textContent = hint;
    label.append(detail);
  }
  label.append(icon("chevron", "icon choice-chevron"));
  return label;
}
