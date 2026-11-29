import { BaseRepoPort, ItemKey, KeyValue } from "./base.repo.port";

/**
 * In-memory mock implementation of BaseRepoPort.
 *
 * Used by unit tests so services can be tested without DynamoDB.
 * Stores items keyed by JSON.stringify(key).
 */
export class BaseRepoMock<
  TItem extends Record<string, unknown>,
  TKey extends ItemKey = { id: string },
> implements BaseRepoPort<TItem, TKey>
{
  private readonly items = new Map<string, TItem>();

  private keyString(key: TKey): string {
    return JSON.stringify(key);
  }

  async getByKey(key: TKey): Promise<TItem | null> {
    return (this.items.get(this.keyString(key)) ?? null) as TItem | null;
  }

  async create(item: TItem): Promise<TItem> {
    await this.put(item);
    return item;
  }

  async put(item: TItem): Promise<void> {
    // Derive key from item's PK/SK if present, otherwise fall back to id.
    const key: TKey = ((
      "PK" in item && "SK" in item
        ? ({ PK: item.PK, SK: item.SK } as unknown as TKey)
        : ({ id: String((item as unknown as { id?: string }).id ?? Date.now()) } as unknown as TKey)
    )) as TKey;
    this.items.set(this.keyString(key), { ...item });
  }

  async update(key: TKey, data: Partial<TItem>): Promise<TItem | null> {
    const existing = await this.getByKey(key);
    if (!existing) return null;
    const updated = { ...existing, ...data } as TItem;
    await this.put(updated);
    return updated;
  }

  async delete(key: TKey): Promise<TItem | null> {
    const existing = await this.getByKey(key);
    if (!existing) return null;
    this.items.delete(this.keyString(key));
    return existing;
  }

  async list(): Promise<TItem[]> {
    return Array.from(this.items.values());
  }

  /** Test-only helper to seed the mock with items. */
  seed(items: TItem[]): void {
    for (const item of items) {
      void this.put(item);
    }
  }

  /** Test-only helper to clear all items. */
  clear(): void {
    this.items.clear();
  }
}
