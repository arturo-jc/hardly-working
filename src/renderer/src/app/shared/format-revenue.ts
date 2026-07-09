export function revenueFromSeconds(
  totalSeconds: number,
  hourlyRateCents: number,
): number {
  return (totalSeconds / 3600) * (hourlyRateCents / 100);
}

export function formatCurrency(amount: number, currencyCode: string): string {
  return amount.toLocaleString(undefined, {
    style: 'currency',
    currency: currencyCode,
  });
}
