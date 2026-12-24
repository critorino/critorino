import { inkOn, isColor, type Brand } from "@critorino/core/brand";

import { byId } from "./dom.ts";

/** Puts a seller's name, picture and colour where ours would be. */
export function wearBrand(brand: Brand): void {
  const place = byId("brand");
  const name = document.createElement("strong");
  name.textContent = brand.name;
  const parts: Node[] = [name];
  if (brand.logo?.startsWith("data:image/")) {
    const logo = document.createElement("img");
    logo.alt = "";
    logo.src = brand.logo;
    parts.unshift(logo);
  }
  place.className = "shop-brand";
  place.removeAttribute("role");
  place.removeAttribute("aria-label");
  place.replaceChildren(...parts);
  byId("credit").hidden = false;
  if (!isColor(brand.color)) return;
  const { style, classList } = document.documentElement;
  style.setProperty("--brand", brand.color);
  style.setProperty("--on-brand", inkOn(brand.color));
  classList.add("branded");
}
