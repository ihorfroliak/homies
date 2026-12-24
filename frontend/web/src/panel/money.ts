/** "3 200,50" typed by a person, as minor units; undefined when it is not an amount. */
export function toMinor(typed: string): number | undefined {
  const compact = typed.replace(/[\s ]/g, "").replace(",", ".");
  if (!/^\d{1,8}(\.\d{1,2})?$/.test(compact)) return undefined;
  return Math.round(Number(compact) * 100);
}
export function fromMinor(minor: number): string {
  return minor % 100 === 0 ? String(minor / 100) : (minor / 100).toFixed(2).replace(".", ",");
}
