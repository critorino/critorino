import { notFound } from "next/navigation";

import { findPayment, isPractice, type Status } from "../../../lib/critorino.ts";
import { PRODUCTS } from "../../../lib/products.ts";
import { pretend } from "../../actions.ts";
import { Art } from "../../art.tsx";

export const dynamic = "force-dynamic";
export const metadata = { title: "Your order", robots: { index: false } };

const SAYS: Record<Status, [string, string]> = {
  pending: ["Waiting for your payment", "This page updates by itself when it arrives."],
  detected: ["Your payment is on its way", "The network is confirming it. This page updates by itself."],
  paid: ["Paid. Thank you.", "We are getting your print ready."],
  overpaid: ["Paid. Thank you.", "You sent more than the price. Write to us and we will return the rest."],
  underpaid: ["Part of the payment is missing", "Write to us with your order number and we will sort it out."],
  late: ["Your payment came after the deadline", "Write to us with your order number and we will sort it out."],
  expired: ["The time to pay ran out", "Nothing was charged. You can order again."],
  cancelled: ["This order was cancelled", "Nothing was charged. You can order again."],
};

export default async function Order({ params }: { params: Promise<{ reference: string }> }) {
  const payment = await findPayment((await params).reference);
  if (!payment) notFound();
  const [title, next] = SAYS[payment.status];
  const waiting = payment.status === "pending" || payment.status === "detected";
  const product = PRODUCTS.find(({ id }) => id === payment.metadata?.["product"]);
  return (
    <article className="order">
      {waiting ? <meta httpEquiv="refresh" content="10" /> : null}
      {product ? <Art product={product} /> : null}
      <div>
        <div role="status">
          <h1>{title}</h1>
          <p>{next}</p>
        </div>
        <dl>
          <div><dt>Order</dt><dd>{payment.reference}</dd></div>
          <div><dt>For</dt><dd>{payment.description}</dd></div>
          <div><dt>Total</dt><dd>${payment.amount}</dd></div>
        </dl>
        {payment.status === "pending" && payment.checkoutUrl ? <a className="button" href={payment.checkoutUrl}>Open the payment page</a> : null}
        {payment.status === "pending" && isPractice() ? (
          <form action={pretend}>
            <input type="hidden" name="reference" value={payment.reference} />
            <button className="quiet">Pretend it is paid</button>
          </form>
        ) : null}
      </div>
    </article>
  );
}
