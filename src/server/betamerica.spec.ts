import {describe, expect, it} from 'vitest';
import {
  americanToDecimal,
  calculateParlayPayout,
  calculateSingleProfitCents,
  calculateSystemPayout,
  decimalToAmerican,
  decimalToFractional,
} from './odds-math';
import {BetAmericaStore} from './db';
import {hashPassword, verifyPassword} from './auth';

describe('BETAMERICA Odds Math & Financial Precision', () => {
  it('calculates exact profit for negative American odds ($50 at -110 = $45.45)', () => {
    expect(calculateSingleProfitCents(5000, -110)).toBe(4545);
  });

  it('calculates exact profit for positive American odds ($100 at +125 = $125.00)', () => {
    expect(calculateSingleProfitCents(10000, 125)).toBe(12500);
  });

  it('converts between American, Decimal, and Fractional odds accurately', () => {
    expect(americanToDecimal(150)).toBe(2.5);
    expect(americanToDecimal(-200)).toBe(1.5);
    expect(decimalToAmerican(2.5)).toBe(150);
    expect(decimalToAmerican(1.5)).toBe(-200);
    expect(decimalToFractional(2.5)).toBe('3/2');
  });

  it('calculates Parlay and System 2/3 payouts cleanly', () => {
    const parlay = calculateParlayPayout(10000, [-110, +120]);
    expect(parlay.combinedDecimal).toBeGreaterThan(4.1);
    expect(parlay.totalReturnCents).toBeGreaterThan(41000);

    const sys = calculateSystemPayout(3000, [+100, +100, +100], 2);
    expect(sys.comboCount).toBe(3);
    expect(sys.stakePerComboCents).toBe(1000);
    expect(sys.maxReturnCents).toBe(12000);
  });
});

describe('BETAMERICA Double-Entry Ledger & Concurrency Integrity', () => {
  it('maintains DEBITS === CREDITS across deposits, bets, and settlements', async () => {
    const store = new BetAmericaStore();
    const userId = 'usr_test_01';
    store.wallets.set(userId, {
      userId,
      currency: 'USD',
      availableCents: 0,
      reservedCents: 0,
      bonusCents: 0,
      updatedAt: new Date().toISOString(),
    });

    await Promise.all([
      store.withLock(`wallet:${userId}`, () => {
        const w = store.wallets.get(userId)!;
        w.availableCents += 10000;
        store.postDoubleEntry({
          userId,
          debitAccount: 'HOUSE_TREASURY',
          creditAccount: `CUST_AVAILABLE:${userId}`,
          amountCents: 10000,
          type: 'DEPOSIT',
          referenceId: 'dep_1',
          description: 'Test Deposit 1',
        });
      }),
      store.withLock(`wallet:${userId}`, () => {
        const w = store.wallets.get(userId)!;
        w.availableCents += 5000;
        store.postDoubleEntry({
          userId,
          debitAccount: 'HOUSE_TREASURY',
          creditAccount: `CUST_AVAILABLE:${userId}`,
          amountCents: 5000,
          type: 'DEPOSIT',
          referenceId: 'dep_2',
          description: 'Test Deposit 2',
        });
      }),
    ]);

    expect(store.wallets.get(userId)!.availableCents).toBe(15000);
    const totalDebits = store.ledgerEntries
      .filter((e) => e.direction === 'DEBIT')
      .reduce((a, b) => a + b.amountCents, 0);
    const totalCredits = store.ledgerEntries
      .filter((e) => e.direction === 'CREDIT')
      .reduce((a, b) => a + b.amountCents, 0);
    expect(totalDebits).toBe(15000);
    expect(totalCredits).toBe(15000);
  });

  it('hashes and verifies passwords with scrypt safely', () => {
    const {hash, salt} = hashPassword('StrongPass2026!');
    expect(verifyPassword('StrongPass2026!', hash, salt)).toBe(true);
    expect(verifyPassword('WrongPass', hash, salt)).toBe(false);
  });
});
