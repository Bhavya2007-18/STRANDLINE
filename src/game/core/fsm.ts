/**
 * Explicit validated finite state machine.
 * Enforces an exhaustive transition table: throws on illegal transitions in strict/dev mode,
 * logs and rejects them safely in production.
 */
export class StateMachine<TState extends string> {
  private current: TState;
  private readonly transitions: Readonly<Record<TState, readonly TState[]>>;
  private readonly strict: boolean;

  constructor(
    initial: TState,
    transitions: Readonly<Record<TState, readonly TState[]>>,
    strict = typeof process !== 'undefined' && process.env?.NODE_ENV !== 'production',
  ) {
    this.current = initial;
    this.transitions = transitions;
    this.strict = strict;
  }

  public get state(): TState {
    return this.current;
  }

  public canTransition(to: TState): boolean {
    if (to === this.current) return false;
    const allowed = this.transitions[this.current];
    return Array.isArray(allowed) && allowed.includes(to);
  }

  public transition(to: TState): { ok: boolean; from: TState; to: TState } {
    const from = this.current;
    if (!this.canTransition(to)) {
      const msg = `Illegal state transition: ${from} -> ${to}`;
      if (this.strict) {
        throw new Error(msg);
      }
      if (typeof console !== 'undefined' && console.warn) {
        console.warn(`[STRANDLINE FSM] ${msg}`);
      }
      return { ok: false, from, to: from };
    }
    this.current = to;
    return { ok: true, from, to };
  }

  /** Resets the state machine back to a known entry state (used only on full reset). */
  public forceReset(initial: TState): void {
    this.current = initial;
  }

  public getTransitionTable(): Readonly<Record<TState, readonly TState[]>> {
    return this.transitions;
  }
}
