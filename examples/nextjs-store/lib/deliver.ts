import type { Payment } from "./critorino.ts";

/**
 * The money is in your wallet: send the email, unlock the download, tell the workshop. A notice can come twice, so
 * check in your own records that `payment.reference` was not delivered before.
 */
export async function deliver(payment: Payment): Promise<void> {
  console.log(`Deliver ${payment.metadata?.["product"] ?? "the order"} for ${payment.reference}`);
}
