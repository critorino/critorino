import { takesCards } from "../lib/critorino.ts";
import { PRODUCTS } from "../lib/products.ts";
import { buy } from "./actions.ts";
import { Art } from "./art.tsx";

export const dynamic = "force-dynamic";

export default async function Page({ searchParams }: { searchParams: Promise<{ problem?: string }> }) {
  const { problem } = await searchParams;
  return (
    <>
      <h1>Prints in two inks</h1>
      {problem ? <p className="problem" role="alert">The payment could not start. Nothing was charged. Try again in a few minutes.</p> : null}
      <ul className="shelf">
        {PRODUCTS.map((product) => (
          <li key={product.id}>
            <Art product={product} />
            <h2>{product.name}</h2>
            <p>{product.note}</p>
            <form action={buy}>
              <input type="hidden" name="product" value={product.id} />
              <button>Buy for ${product.price}</button>
            </form>
          </li>
        ))}
      </ul>
      <p className="terms">
        {takesCards()
          ? "Pay with crypto from your wallet, or by card. For a card, the card provider may ask for ID. "
          : "Pay with crypto from your wallet. "}
        Crypto payments cannot be reversed.
      </p>
    </>
  );
}
