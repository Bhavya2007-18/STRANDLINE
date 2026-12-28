import type { EventListener, GameEvent, GameEventOf, GameEventType } from './events';
import { fnv1aHash } from './math';

/**
 * Deterministic ordered EventBus with two distinct delivery phases:
 * 1. Simulation-internal queue flushed at Step 19 of every 120 Hz fixed step.
 *    Events emitted during flush are deferred to the next step (zero reentrancy).
 * 2. Bounded presentation ring buffer drained once per render frame by Audio/VFX/Camera/HUD.
 */
export class EventBus {
  private simQueue: GameEvent[] = [];
  private nextStepQueue: GameEvent[] = [];
  private flushing = false;

  private readonly presentationBuffer: GameEvent[] = [];
  private readonly maxPresentationBuffer = 256;

  private readonly simListeners = new Map<GameEventType | '*', Set<EventListener>>();
  private readonly presListeners = new Map<GameEventType | '*', Set<EventListener>>();

  private recordingLog = false;
  private eventLog: GameEvent[] = [];

  public enableRecording(enabled: boolean): void {
    this.recordingLog = enabled;
    if (!enabled) this.eventLog = [];
  }

  public getRecordedLog(): readonly GameEvent[] {
    return this.eventLog;
  }

  public clearRecordedLog(): void {
    this.eventLog = [];
  }

  public computeRecordedHash(): string {
    return fnv1aHash(JSON.stringify(this.eventLog));
  }

  public emit(event: GameEvent): void {
    if (this.flushing) {
      this.nextStepQueue.push(event);
    } else {
      this.simQueue.push(event);
    }
  }

  public subscribeSim<T extends GameEventType>(
    type: T,
    listener: EventListener<GameEventOf<T>>,
  ): () => void {
    return this.addListener(this.simListeners, type, listener as EventListener);
  }

  public subscribeSimAll(listener: EventListener<GameEvent>): () => void {
    return this.addListener(this.simListeners, '*', listener);
  }

  public subscribePresentation<T extends GameEventType>(
    type: T,
    listener: EventListener<GameEventOf<T>>,
  ): () => void {
    return this.addListener(this.presListeners, type, listener as EventListener);
  }

  public subscribePresentationAll(listener: EventListener<GameEvent>): () => void {
    return this.addListener(this.presListeners, '*', listener);
  }

  private addListener(
    map: Map<GameEventType | '*', Set<EventListener>>,
    type: GameEventType | '*',
    listener: EventListener,
  ): () => void {
    let set = map.get(type);
    if (!set) {
      set = new Set<EventListener>();
      map.set(type, set);
    }
    set.add(listener);
    return () => {
      set?.delete(listener);
    };
  }

  /**
   * Flushes events queued during the current simulation step to sim subscribers,
   * then copies them into the presentation ring buffer.
   */
  public flushSim(): number {
    if (this.simQueue.length === 0) return 0;
    const batch = this.simQueue;
    this.simQueue = [];
    this.flushing = true;

    try {
      for (let i = 0; i < batch.length; i++) {
        const ev = batch[i];
        if (this.recordingLog) {
          this.eventLog.push(ev);
        }

        const typed = this.simListeners.get(ev.type);
        if (typed) {
          for (const fn of typed) fn(ev);
        }
        const wild = this.simListeners.get('*');
        if (wild) {
          for (const fn of wild) fn(ev);
        }

        if (this.presentationBuffer.length >= this.maxPresentationBuffer) {
          this.presentationBuffer.shift();
        }
        this.presentationBuffer.push(ev);
      }
    } finally {
      this.flushing = false;
      if (this.nextStepQueue.length > 0) {
        for (let i = 0; i < this.nextStepQueue.length; i++) {
          this.simQueue.push(this.nextStepQueue[i]);
        }
        this.nextStepQueue.length = 0;
      }
    }

    return batch.length;
  }

  /** Drains all flushed events into presentation subscribers once per render frame. */
  public drainPresentation(): number {
    if (this.presentationBuffer.length === 0) return 0;
    const count = this.presentationBuffer.length;
    const batch = this.presentationBuffer.splice(0, count);
    for (let i = 0; i < batch.length; i++) {
      const ev = batch[i];
      const typed = this.presListeners.get(ev.type);
      if (typed) {
        for (const fn of typed) fn(ev);
      }
      const wild = this.presListeners.get('*');
      if (wild) {
        for (const fn of wild) fn(ev);
      }
    }
    return count;
  }

  public hasPendingSimEvents(): boolean {
    return this.simQueue.length > 0 || this.nextStepQueue.length > 0;
  }

  public clearQueues(): void {
    this.simQueue.length = 0;
    this.nextStepQueue.length = 0;
    this.presentationBuffer.length = 0;
    this.eventLog.length = 0;
  }

  public dispose(): void {
    this.clearQueues();
    this.simListeners.clear();
    this.presListeners.clear();
  }
}
