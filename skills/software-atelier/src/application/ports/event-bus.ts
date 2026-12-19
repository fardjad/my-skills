import type { Signal } from "../../model/index.ts";

export type LiveEvent =
  | { readonly type: "workspace-updated"; readonly at: string; readonly reason: string }
  | { readonly type: "signal-emitted"; readonly signal: Signal }
  | { readonly type: "hmr-reload"; readonly at: string; readonly file?: string };

export interface EventBus {
  publish(event: LiveEvent): void;
  subscribe(listener: (event: LiveEvent) => void): () => void;
}
