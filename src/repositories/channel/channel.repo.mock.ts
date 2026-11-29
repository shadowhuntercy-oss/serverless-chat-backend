import { BaseRepoMock } from "../base.repo.mock";
import { ChannelRepoPort, ChannelKey } from "./channel.repo.port";
import { Channel } from "../../models/channel.model";

export class ChannelRepoMock
  extends BaseRepoMock<Channel, ChannelKey>
  implements ChannelRepoPort
{}
