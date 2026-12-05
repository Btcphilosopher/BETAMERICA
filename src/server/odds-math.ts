/**
 * Exact integer-cent and basis-point odds math utilities for BETAMERICA.
 * Prevents floating-point rounding drift in financial calculations.
 */

export function americanToDecimal(american: number): number {
  if (!Number.isFinite(american) || american === 0) {
    return 1.0;
  }
  if (american > 0) {
    return Number((1 + american / 100).toFixed(4));
  }
  return Number((1 + 100 / Math.abs(american)).toFixed(4));
}

export function decimalToAmerican(decimal: number): number {
  if (!Number.isFinite(decimal) || decimal <= 1.0) {
    return -10000;
  }
  if (decimal >= 2.0) {
    return Math.round((decimal - 1) * 100);
  }
  return Math.round(-100 / (decimal - 1));
}

function gcd(a: number, b: number): number {
  let x = Math.abs(a);
  let y = Math.abs(b);
  while (y !== 0) {
    const t = y;
    y = x % y;
    x = t;
  }
  return x || 1;
}

export function decimalToFractional(decimal: number): string {
  if (!Number.isFinite(decimal) || decimal <= 1.0) {
    return '0/1';
  }
  const net = decimal - 1;
  const precision = 100;
  const num = Math.round(net * precision);
  const divisor = gcd(num, precision);
  return `${Math.max(1, Math.round(num / divisor))}/${Math.max(1, Math.round(precision / divisor))}`;
}

export function calculateSingleProfitCents(stakeCents: number, americanOdds: number): number {
  if (stakeCents <= 0 || !Number.isFinite(americanOdds) || americanOdds === 0) {
    return 0;
  }
  if (americanOdds > 0) {
    return Math.round((stakeCents * americanOdds) / 100);
  }
  return Math.round((stakeCents * 100) / Math.abs(americanOdds));
}

export function calculateParlayPayout(
  stakeCents: number,
  americanOddsList: number[],
): {
  combinedDecimal: number;
  combinedAmerican: number;
  profitCents: number;
  totalReturnCents: number;
} {
  if (stakeCents <= 0 || americanOddsList.length === 0) {
    return {
      combinedDecimal: 1,
      combinedAmerican: 100,
      profitCents: 0,
      totalReturnCents: 0,
    };
  }
  if (americanOddsList.length === 1) {
    const am = americanOddsList[0];
    const dec = americanToDecimal(am);
    const profitCents = calculateSingleProfitCents(stakeCents, am);
    return {
      combinedDecimal: dec,
      combinedAmerican: am,
      profitCents,
      totalReturnCents: stakeCents + profitCents,
    };
  }

  let combinedDecimal = 1;
  for (const am of americanOddsList) {
    const dec = am > 0 ? 1 + am / 100 : 1 + 100 / Math.abs(am);
    combinedDecimal *= dec;
  }
  const roundedDecimal = Number(combinedDecimal.toFixed(4));
  const totalReturnCents = Math.round(stakeCents * combinedDecimal);
  const profitCents = Math.max(0, totalReturnCents - stakeCents);
  const combinedAmerican = decimalToAmerican(roundedDecimal);

  return {
    combinedDecimal: roundedDecimal,
    combinedAmerican,
    profitCents,
    totalReturnCents,
  };
}

export function generateCombinations<T>(items: T[], size: number): T[][] {
  if (size <= 0 || size > items.length) {
    return [];
  }
  if (size === items.length) {
    return [items];
  }
  if (size === 1) {
    return items.map((item) => [item]);
  }
  const results: T[][] = [];
  for (let i = 0; i <= items.length - size; i++) {
    const head = items[i];
    const tailCombos = generateCombinations(items.slice(i + 1), size - 1);
    for (const tail of tailCombos) {
      results.push([head, ...tail]);
    }
  }
  return results;
}

export function calculateSystemPayout(
  totalStakeCents: number,
  americanOddsList: number[],
  comboSize: number,
): {
  comboCount: number;
  stakePerComboCents: number;
  maxProfitCents: number;
  maxReturnCents: number;
  combinedDecimal: number;
} {
  const combos = generateCombinations(americanOddsList, comboSize);
  if (combos.length === 0 || totalStakeCents <= 0) {
    return {
      comboCount: 0,
      stakePerComboCents: 0,
      maxProfitCents: 0,
      maxReturnCents: 0,
      combinedDecimal: 1,
    };
  }
  const stakePerComboCents = Math.floor(totalStakeCents / combos.length);
  let maxReturnCents = 0;
  for (const combo of combos) {
    const res = calculateParlayPayout(stakePerComboCents, combo);
    maxReturnCents += res.totalReturnCents;
  }
  const effectiveStake = stakePerComboCents * combos.length;
  const maxProfitCents = Math.max(0, maxReturnCents - effectiveStake);
  const combinedDecimal = effectiveStake > 0 ? Number((maxReturnCents / effectiveStake).toFixed(4)) : 1;

  return {
    comboCount: combos.length,
    stakePerComboCents,
    maxProfitCents,
    maxReturnCents,
    combinedDecimal,
  };
}

export function formatAmericanOdds(american: number): string {
  return american > 0 ? `+${american}` : `${american}`;
}
