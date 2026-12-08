// Where an item of the market leads (home screen): its request while open, its protection once the auction has cleared.
// A protection shares its request's id (SPEC §9 screens 3 and 4).
export function marketItemHref(p: { id: string; status: string }): string {
  return p.status === 'cleared' ? `/protections/${p.id}` : `/requests/${p.id}`;
}
