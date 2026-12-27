import type { Metadata, Viewport } from "next";
import Link from "next/link";
import type { ReactNode } from "react";

import { isPractice } from "../lib/critorino.ts";
import { SHOP } from "../lib/products.ts";
import "./globals.css";

export const metadata: Metadata = { title: SHOP, description: "Prints in two inks. Pay from your wallet." };
export const viewport: Viewport = { themeColor: "#dce5ea" };

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <header>
          <Link href="/">{SHOP}</Link>
          {isPractice() ? <span className="practice">Practice store: no real money</span> : null}
        </header>
        <main>{children}</main>
      </body>
    </html>
  );
}
