export type OperationKind = "create" | "update" | "delete";

export type Operation = {
  id: string;
  entityType: string;
  entityId: string;
  kind: OperationKind;
  payload: Record<string, unknown>;
  createdAt: number;
};

export type SyncReport = {
  sent: string[];         // op ids sent successfully
  deadLettered: string[]; // op ids moved to dead letter
  blocked: string[];      // op ids not sent because their entity is blocked
};

export type SendFn = (op: Operation) => Promise<void>;
export type DelayFn = (ms: number) => Promise<void>;

export class SyncQueue {
  constructor(private readonly delay: DelayFn = (ms) => new Promise((r) => setTimeout(r, ms))) {}

  enqueue(op: Operation): void {
    throw new Error("Not implemented");
  }

  async processAll(send: SendFn): Promise<SyncReport> {
    throw new Error("Not implemented");
  }

  pending(): Operation[] {
    throw new Error("Not implemented");
  }

  deadLetters(): Operation[] {
    throw new Error("Not implemented");
  }
}
