import type { Product } from "../lib/products.ts";

const range = (count: number): number[] => Array.from({ length: count }, (_, index) => index);

const DRAWINGS: Record<Product["art"], React.ReactNode> = {
  tide: (
    <>
      <circle cx="205" cy="120" r="62" className="ink-b" />
      {range(9).map((row) => (
        <path key={row} d={`M-20 ${190 + row * 24}q40 -${26 - row * 2} 80 0t80 0t80 0t80 0t80 0`} className="line-a" strokeWidth={5 + row} />
      ))}
    </>
  ),
  orchard: (
    <>
      {range(4).flatMap((row) => range(3).map((column) => (
        <g key={`${row}-${column}`} transform={`translate(${62 + column * 88} ${76 + row * 88})`}>
          <path d="M-3 0h6v44h-6z" className="ink-a" />
          <circle r="31" className={(row + column) % 3 ? "ink-a" : "ink-b"} />
          <circle cx="9" cy="-7" r="24" className="ink-b" />
        </g>
      )))}
    </>
  ),
  signal: (
    <>
      <path d="M150 92 300 20v150zM150 92 0 20v150z" className="ink-b" />
      <path d="M118 400 138 120h24l20 280z" className="ink-a" />
      <path d="M126 74h48v46h-48zM150 40l34 34h-68z" className="ink-a" />
      {range(5).map((step) => <path key={step} d={`M112 ${372 - step * 52}h76`} className="line-b" strokeWidth="9" />)}
    </>
  ),
};

export function Art({ product }: { product: Product }) {
  return (
    <svg viewBox="0 0 300 400" role="img" aria-label={`The print ${product.name}`} className="art">
      <rect width="300" height="400" className="paper" />
      {DRAWINGS[product.art]}
    </svg>
  );
}
