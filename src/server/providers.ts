import {EventEmitter} from 'node:events';
import {randomInt, randomUUID} from 'node:crypto';
import {db} from './db';
import {americanToDecimal, decimalToFractional} from './odds-math';
import {EventRecord} from './types';

export interface LiveUpdatePayload {
  type: 'FEED_TICK' | 'FEED_HEALTH' | 'EVENT_UPDATE';
  timestamp: string;
  feedHealth: typeof db.providerFeedHealth;
  events: EventRecord[];
}

class LiveFeedCoordinator extends EventEmitter {
  private timer: NodeJS.Timeout | null = null;
  private tickCounter = 0;

  start() {
    if (this.timer) {
      return;
    }
    this.timer = setInterval(() => {
      this.tick();
    }, 6000);
  }

  stop() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  setFeedConnected(connected: boolean) {
    const now = new Date().toISOString();
    db.providerFeedHealth.status = connected ? 'CONNECTED' : 'DISCONNECTED';
    db.providerFeedHealth.lastHeartbeatAt = now;

    // Critical requirement: if provider feed is unavailable, suspend affected live markets
    for (const ev of db.events.values()) {
      if (ev.status === 'LIVE' || (!connected && ev.status === 'SUSPENDED')) {
        for (const mkt of ev.markets) {
          mkt.status = connected ? 'OPEN' : 'SUSPENDED';
          for (const sel of mkt.selections) {
            if (sel.status === 'OPEN' || sel.status === 'SUSPENDED') {
              sel.status = connected ? 'OPEN' : 'SUSPENDED';
            }
          }
        }
      }
      if (connected) {
        ev.feedTimestamp = now;
      }
    }

    this.broadcast('FEED_HEALTH');
  }

  private tick() {
    if (db.providerFeedHealth.status === 'DISCONNECTED') {
      // Check stale data threshold and keep live markets suspended
      this.broadcast('FEED_HEALTH');
      return;
    }

    const now = new Date().toISOString();
    db.providerFeedHealth.lastHeartbeatAt = now;
    this.tickCounter++;

    // Deterministic, subtle live clock progression & small bounded price adjustments
    const chiefs = db.events.get('evt_chiefs_bills');
    if (chiefs && chiefs.status === 'LIVE') {
      chiefs.feedTimestamp = now;
      const secs = Math.max(10, 42 - (this.tickCounter % 35));
      chiefs.clock = `Q3 08:${secs.toString().padStart(2, '0')}`;
    }

    const real = db.events.get('evt_real_barca');
    if (real && real.status === 'LIVE') {
      real.feedTimestamp = now;
      const min = Math.min(89, 62 + Math.floor(this.tickCounter / 4));
      real.clock = `${min}'`;
    }

    const lakers = db.events.get('evt_lakers_warriors');
    if (lakers && lakers.status === 'LIVE') {
      lakers.feedTimestamp = now;
      const secs = Math.max(5, 59 - ((this.tickCounter * 3) % 55));
      lakers.clock = `Q4 01:${secs.toString().padStart(2, '0')}`;
      // Small bounded market price movement on Lakers ML
      const ml = lakers.markets[0];
      if (ml && ml.status === 'OPEN') {
        const delta = (this.tickCounter % 3) - 1; // -1, 0, +1
        const nextHome = -118 + delta * 4;
        const nextAway = 100 - delta * 4;
        ml.selections[0].americanOdds = nextHome;
        ml.selections[0].decimalOdds = americanToDecimal(nextHome);
        ml.selections[0].fractionalOdds = decimalToFractional(ml.selections[0].decimalOdds);
        ml.selections[0].updatedAt = now;

        ml.selections[1].americanOdds = nextAway;
        ml.selections[1].decimalOdds = americanToDecimal(nextAway);
        ml.selections[1].fractionalOdds = decimalToFractional(ml.selections[1].decimalOdds);
        ml.selections[1].updatedAt = now;
      }
    }

    this.broadcast('FEED_TICK');
  }

  broadcast(type: LiveUpdatePayload['type'] = 'EVENT_UPDATE') {
    const payload: LiveUpdatePayload = {
      type,
      timestamp: new Date().toISOString(),
      feedHealth: db.providerFeedHealth,
      events: Array.from(db.events.values()),
    };
    this.emit('update', payload);
  }
}

export const liveFeed = new LiveFeedCoordinator();

/**
 * Sandbox Payment Provider Adapter (tokenization boundary - never stores raw PAN/CVV)
 */
export const sandboxPaymentProvider = {
  tokenizeMethod(type: 'ACH' | 'DEBIT_CARD' | 'PAYPAL_SANDBOX', label: string, last4: string) {
    return {
      token: `tok_sbx_${randomUUID().replace(/-/g, '').slice(0, 16)}`,
      type,
      label,
      last4: last4.slice(-4).padStart(4, '0'),
    };
  },
  authorizeDeposit(amountCents: number, token: string) {
    return {
      approved: amountCents >= 500 && amountCents <= 1000000 && token.startsWith('tok_sbx_'),
      providerRef: `pay_dep_${randomUUID().slice(0, 10)}`,
    };
  },
  processWithdrawal(amountCents: number, token: string) {
    return {
      approved: amountCents >= 1000 && token.startsWith('tok_sbx_'),
      providerRef: `pay_wd_${randomUUID().slice(0, 10)}`,
    };
  },
};

/**
 * Sandbox Casino Game Provider Adapter
 * Clearly marked demonstration-only RNG for interactive UI verification.
 */
export const sandboxCasinoProvider = {
  playRound(gameId: string, wagerCents: number, choice?: string): {winCents: number; summary: string} {
    switch (gameId) {
      case 'cas_blackjack': {
        const player = randomInt(16, 22);
        const dealer = randomInt(17, 23);
        if (player === 21 && dealer !== 21) {
          return {winCents: Math.round(wagerCents * 2.5), summary: `Sandbox Blackjack! Player 21 vs Dealer ${dealer}`};
        }
        if (dealer > 21 || (player <= 21 && player > dealer)) {
          return {winCents: wagerCents * 2, summary: `Player ${player} beats Dealer ${dealer > 21 ? 'Bust' : dealer}`};
        }
        if (player === dealer) {
          return {winCents: wagerCents, summary: `Push at ${player}`};
        }
        return {winCents: 0, summary: `Dealer ${dealer} beats Player ${player}`};
      }
      case 'cas_roulette': {
        const spin = randomInt(0, 37);
        const redNums = new Set([1,3,5,7,9,12,14,16,18,19,21,23,25,27,30,32,34,36]);
        const color = spin === 0 ? 'GREEN' : redNums.has(spin) ? 'RED' : 'BLACK';
        const pick = (choice || 'RED').toUpperCase();
        if (pick === 'GREEN' && spin === 0) {
          return {winCents: wagerCents * 36, summary: `Ball landed on 0 GREEN (35:1)`};
        }
        if (pick === color) {
          return {winCents: wagerCents * 2, summary: `Ball landed on ${spin} ${color} (1:1 Win)`};
        }
        return {winCents: 0, summary: `Ball landed on ${spin} ${color}`};
      }
      case 'cas_slots': {
        const symbols = ['7', 'BAR', 'BELL', 'CHERRY', 'STAR'];
        const r1 = symbols[randomInt(0, symbols.length)];
        const r2 = symbols[randomInt(0, symbols.length)];
        const r3 = symbols[randomInt(0, symbols.length)];
        if (r1 === '7' && r2 === '7' && r3 === '7') {
          return {winCents: wagerCents * 15, summary: `[7 | 7 | 7] Triple Seven Jackpot!`};
        }
        if (r1 === r2 && r2 === r3) {
          return {winCents: wagerCents * 5, summary: `[${r1} | ${r2} | ${r3}] Three of a Kind!`};
        }
        if (r1 === r2 || r2 === r3 || r1 === r3) {
          return {winCents: Math.round(wagerCents * 1.5), summary: `[${r1} | ${r2} | ${r3}] Pair Match`};
        }
        return {winCents: 0, summary: `[${r1} | ${r2} | ${r3}] No Match`};
      }
      case 'cas_baccarat': {
        const player = randomInt(0, 10);
        const banker = randomInt(0, 10);
        const pick = (choice || 'BANKER').toUpperCase();
        if (pick === 'TIE' && player === banker) {
          return {winCents: wagerCents * 9, summary: `Tie ${player}-${banker} (8:1)`};
        }
        if (pick === 'PLAYER' && player > banker) {
          return {winCents: wagerCents * 2, summary: `Player ${player} beats Banker ${banker}`};
        }
        if (pick === 'BANKER' && banker > player) {
          return {winCents: Math.round(wagerCents * 1.95), summary: `Banker ${banker} beats Player ${player}`};
        }
        if (player === banker) {
          return {winCents: wagerCents, summary: `Tie Push ${player}-${banker}`};
        }
        return {winCents: 0, summary: `Player ${player} vs Banker ${banker}`};
      }
      default: {
        const roll = randomInt(0, 100);
        if (roll < 4) {
          return {winCents: wagerCents * 8, summary: `Sandbox Full House / Flush Bonus`};
        }
        if (roll < 38) {
          return {winCents: wagerCents * 2, summary: `Jacks or Better / Winning Hand`};
        }
        return {winCents: 0, summary: `No qualifying hand`};
      }
    }
  },
};
