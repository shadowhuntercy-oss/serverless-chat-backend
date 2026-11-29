export type KeyValue = string | number | Uint8Array;

export type ItemKey = Record<string, KeyValue>;

/**
 * Port interface for repository CRUD operations.
 *
 * The service layer depends on this interface (not a concrete class),
 * enabling unit tests to inject an in-memory mock instead of DynamoDB.
 */
export interface BaseRepoPort<
  TItem extends Record<string, unknown>,
  TKey extends ItemKey = { id: string },
> {
  getByKey(key: TKey): Promise<TItem | null>;
  create(item: TItem): Promise<TItem>;
  put(item: TItem): Promise<void>;
  update(key: TKey, data: Partial<TItem>): Promise<TItem | null>;
  delete(key: TKey): Promise<TItem | null>;
  list(): Promise<TItem[]>;
}
