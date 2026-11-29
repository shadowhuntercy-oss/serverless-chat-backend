import { BaseRepoPort } from "../base.repo.port";
import { Channel } from "../../models/channel.model";

export type ChannelKey = { PK: string; SK: string };

export interface ChannelRepoPort
  extends BaseRepoPort<Channel, ChannelKey> {}
