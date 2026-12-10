export function formatCurrency(amount: number): string {
  const abs = Math.abs(amount);
  const formatted = abs.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return amount < 0 ? `-$${formatted}` : `$${formatted}`;
}

export function formatMinutes(minutes: number): string {
  return `${minutes.toLocaleString('en-US')} min`;
}

export function formatHours(minutes: number): string {
  const hours = minutes / 60;
  return `${hours.toFixed(1)} hrs`;
}

export function formatRate(ratePerMin: number): string {
  return `$${ratePerMin.toFixed(2)}/min`;
}
