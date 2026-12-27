import { readNotice } from "../../../lib/critorino.ts";
import { deliver } from "../../../lib/deliver.ts";

/** Critorino calls this address when money arrives. Anything but 2xx makes it try again for 24 hours. */
export async function POST(request: Request): Promise<Response> {
  const notice = readNotice(request.headers.get("critorino-signature"), await request.text());
  if (!notice) return new Response(null, { status: 400 });
  const { payment } = notice.data;
  if (payment && (notice.type === "payment.paid" || notice.type === "payment.overpaid")) await deliver(payment);
  return new Response(null, { status: 200 });
}
