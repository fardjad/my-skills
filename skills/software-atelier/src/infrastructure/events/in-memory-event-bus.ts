import type { EventBus, LiveEvent } from "../../application/ports/event-bus.ts";

export class InMemoryEventBus implements EventBus {
  readonly #listeners = new Set<(event: LiveEvent) => void>();

  publish(event: LiveEvent): void {
    for (const listener of this.#listeners) {
      listener(event);
    }
  }

  subscribe(listener: (event: LiveEvent) => void): () => void {
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  }
}
