import { describe, it, expect } from "vitest";
import { SyncQueue, type Operation } from "../src/syncQueue";

const noDelay = async () => {};

const op = (o: Partial<Operation> & Pick<Operation, "id" | "kind">): Operation => ({
  entityType: "order",
  entityId: "1",
  payload: {},
  createdAt: Date.now(),
  ...o,
});

describe("SyncQueue", () => {
  it("sends a single op", async () => {
    const q = new SyncQueue(noDelay);
    const sent: string[] = [];
    q.enqueue(op({ id: "a", kind: "create" }));

    const report = await q.processAll(async (o) => { sent.push(o.id); });

    expect(sent).toEqual(["a"]);
    expect(report.sent).toEqual(["a"]);
    expect(q.pending()).toEqual([]);
  });

  // TODO: your tests here (at least 4 covering the tricky cases)
});
