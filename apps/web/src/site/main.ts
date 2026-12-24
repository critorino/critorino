import { qrToSvg } from "@critorino/core/receipt";

import { bindMenus } from "../lib/dom.ts";
import { mountIcons } from "../lib/icons.ts";
import { qrMatrix } from "../lib/qr.ts";
import { copyButtons, followSections, promptMaker, wideTables } from "./docs.ts";

mountIcons();
bindMenus();
followSections();
copyButtons();
wideTables();
promptMaker();

const holder = document.getElementById("site-qr");
if (holder) holder.innerHTML = qrToSvg(qrMatrix(new URL("/request", location.origin).href), { size: 136 });
