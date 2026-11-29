import type { ItemKey } from "../../src/repositories/base.repo.port";
import type { WriteTransaction } from "../../src/db/transaction";

type PutHandler = (item: Record<string, unknown>) => Promise<void> | void;
type UpdateHandler = (
  key: ItemKey,
  data: Record<string, unknown>
) => Promise<void> | void;

/** In-memory WriteTransaction for service unit tests. */
export class FakeTransaction implements WriteTransaction {
  private readonly pendingPuts: Record<string, unknown>[] = [];
  private readonly pendingUpdates: Array<{ key: ItemKey; data: Record<string, unknown> }> = [];

  constructor(
    private readonly onPut: PutHandler,
    private readonly onUpdate: UpdateHandler
  ) {}

  put(item: Record<string, unknown>): void {
    this.pendingPuts.push(item);
  }

  update(key: ItemKey, data: Record<string, unknown>): void {
    this.pendingUpdates.push({ key, data });
  }

  async commit(): Promise<void> {
    for (const item of this.pendingPuts) {
      await this.onPut(item);
    }
    for (const { key, data } of this.pendingUpdates) {
      await this.onUpdate(key, data);
    }
    this.rollback();
  }

  rollback(): void {
    this.pendingPuts.length = 0;
    this.pendingUpdates.length = 0;
  }

  get puts(): readonly Record<string, unknown>[] {
    return this.pendingPuts;
  }

  get updates(): readonly { key: ItemKey; data: Record<string, unknown> }[] {
    return this.pendingUpdates;
  }
}
