/**
 * «Penger 1000», «Gavekort 500 kr», «Penger 1 500»: a typed gift title that ends in an amount.
 * `kr` says the number is money for certain; without it, the name must be an amount product
 * (money, a gift card) for the number to count, so «Lego 42100» stays a title. null: no amount.
 * (A comma separates gifts in «Fått», so «1 500,-» is not read.)
 */
export function splitAmount(title: string): { name: string; price: number; kr: boolean } | null {
  const m = /^(.*?\S)\s+(\d{1,3}(?:[\s.]\d{3})+|\d+)(\s*kr\.?)?$/i.exec(title.trim());
  if (!m) return null;
  return { name: m[1]!, price: Number(m[2]!.replace(/[\s.]/g, '')), kr: Boolean(m[3]) };
}
