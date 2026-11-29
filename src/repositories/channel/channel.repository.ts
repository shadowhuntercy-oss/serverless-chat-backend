import { BaseRepository } from "../base.repository";
import { getDynamoDBDocumentClient } from "../../db/dynamodb.client";
import { Channel } from "../../models/channel.model";
import { ChannelRepoPort, ChannelKey } from "./channel.repo.port";

export class ChannelRepository extends BaseRepository<
  Channel,
  ChannelKey
> implements ChannelRepoPort {
  constructor() {
    super({ client: getDynamoDBDocumentClient() });
  }

  static pk(id: string): string {
    return `CHANNEL#${id}`;
  }

  static sk(id: string): string {
    return `CHANNEL#${id}`;
  }

  static key(id: string): ChannelKey {
    return { PK: ChannelRepository.pk(id), SK: ChannelRepository.sk(id) };
  }
}
