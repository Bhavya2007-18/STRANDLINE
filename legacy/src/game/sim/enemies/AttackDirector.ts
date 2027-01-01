import { BALANCE } from '../../core/balance';

export interface ActiveAttackToken {
  readonly tokenId: number;
  readonly ownerId: number;
  readonly attack: string;
  readonly grantedAt: number;
  readonly expiresAt: number;
  readonly isBoss: boolean;
}

/**
 * Authoritative Attack-Token Coordinator (fixes D14).
 * Enforces simultaneous attack caps, TTL auto-expiration, deterministic owner registry,
 * and a dedicated boss budget so KAZE-ZERO never starves or floods standard enemies.
 */
export class AttackDirector {
  private readonly tokens = new Map<number, ActiveAttackToken>(); // ownerId -> token
  private nextTokenId = 1;
  private maxStandardTokens: number = BALANCE.waves[0].maxAttackTokens;
  private readonly maxBossTokens = 1;

  public setMaxTokens(max: number): void {
    this.maxStandardTokens = Math.max(1, max);
  }

  public getMaxTokens(): number {
    return this.maxStandardTokens;
  }

  public getActiveStandardCount(): number {
    let n = 0;
    for (const t of this.tokens.values()) {
      if (!t.isBoss) n++;
    }
    return n;
  }

  public getActiveTokens(): readonly ActiveAttackToken[] {
    return Array.from(this.tokens.values());
  }

  public hasToken(ownerId: number): boolean {
    return this.tokens.has(ownerId);
  }

  public tryAcquire(
    ownerId: number,
    attack: string,
    durationSec: number,
    simTime: number,
    isBoss = false,
  ): number | null {
    const existing = this.tokens.get(ownerId);
    if (existing) return existing.tokenId;

    if (isBoss) {
      let bossCount = 0;
      for (const t of this.tokens.values()) {
        if (t.isBoss) bossCount++;
      }
      if (bossCount >= this.maxBossTokens) return null;
    } else {
      if (this.getActiveStandardCount() >= this.maxStandardTokens) return null;
    }

    const tokenId = this.nextTokenId++;
    this.tokens.set(ownerId, {
      tokenId,
      ownerId,
      attack,
      grantedAt: simTime,
      expiresAt: simTime + durationSec + BALANCE.ai.tokenExtraTtl,
      isBoss,
    });
    return tokenId;
  }

  public release(ownerId: number): void {
    this.tokens.delete(ownerId);
  }

  /** Auto-expires stale tokens so a bug or interrupted attack can never permanently deadlock combat. */
  public step(simTime: number): number[] {
    const expiredOwners: number[] = [];
    for (const [ownerId, token] of this.tokens) {
      if (simTime >= token.expiresAt) {
        this.tokens.delete(ownerId);
        expiredOwners.push(ownerId);
      }
    }
    return expiredOwners;
  }

  public reset(): void {
    this.tokens.clear();
    this.nextTokenId = 1;
    this.maxStandardTokens = BALANCE.waves[0].maxAttackTokens;
  }
}
