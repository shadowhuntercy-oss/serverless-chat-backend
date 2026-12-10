import { BaseRepoPort } from "../base.repo.port";
import { PushSubscription } from "../../models/pushSubscription.model";

export type PushSubscriptionKey = { PK: string; SK: string };

export interface PushSubscriptionRepoPort
  extends BaseRepoPort<PushSubscription, PushSubscriptionKey> {
  putSubscription(item: PushSubscription): Promise<void>;
  listByUserId(userId: string): Promise<PushSubscription[]>;
  deleteByUserAndEndpoint(userId: string, endpoint: string): Promise<void>;
}
