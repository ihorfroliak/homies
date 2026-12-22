/** What people type ("600 100 200", "0048 600-100-200") as E.164. No prefix means Poland. */
export function toE164(typed: string): string {
  const compact = typed.replace(/[\s().-]/g, "").replace(/^00/, "+");
  return compact.startsWith("+") ? compact : `+48${compact}`;
}
