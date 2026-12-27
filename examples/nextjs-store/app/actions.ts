"use server";

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { findPayment, isPractice, pretendPaid, startPayment } from "../lib/critorino.ts";
import { PRODUCTS, SHOP } from "../lib/products.ts";

/** The browser says which product, never how much it costs. */
export async function buy(form: FormData): Promise<void> {
  const product = PRODUCTS.find(({ id }) => id === form.get("product"));
  if (!product) redirect("/");
  const asked = await headers();
  const host = asked.get("x-forwarded-host") ?? asked.get("host") ?? "localhost:3000";
  const protocol = asked.get("x-forwarded-proto") ?? "http";
  // Hard to guess, because whoever has the address of an order can see it.
  const reference = `ORDER-${randomBytes(8).toString("hex").toUpperCase()}`;
  let checkout: string | null = null;
  try {
    checkout = (await startPayment({
      reference, amount: product.price, label: SHOP, description: product.name, product: product.id, returnUrl: `${protocol}://${host}/orders/${reference}`,
    })).checkoutUrl;
  } catch (error) {
    console.error(error);
  }
  redirect(checkout ?? "/?problem=1");
}

/** Only in a practice store. */
export async function pretend(form: FormData): Promise<void> {
  const payment = isPractice() ? await findPayment(String(form.get("reference"))) : null;
  if (payment) await pretendPaid(payment.id);
  revalidatePath("/orders/[reference]", "page");
}
