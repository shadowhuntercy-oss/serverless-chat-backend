import Pusher from "pusher";
import type { RealtimeEvent, RealtimePort } from "./realtime.port";

/** Minimal surface of the Pusher SDK used by this adapter. */
export interface PusherPublisher {
  trigger(channel: string, event: string, data: unknown): Promise<unknown>;
}

export interface PusherConfig {
  appId: string;
  key: string;
  secret: string;
  cluster: string;
}

export class PusherRealtimeClient implements RealtimePort {
  constructor(private readonly publisher: PusherPublisher) {}

  async publish({ channel, event, payload }: RealtimeEvent): Promise<void> {
    await this.publisher.trigger(channel, event, payload);
  }
}

/** Build a Pusher-backed client from env, or undefined when not configured. */
export function createPusherRealtimeClient(): PusherRealtimeClient | undefined {
  const appId = process.env.PUSHER_APP_ID;
  const key = process.env.PUSHER_KEY;
  const secret = process.env.PUSHER_SECRET;
  const cluster = process.env.PUSHER_CLUSTER;

  if (!appId || !key || !secret || !cluster) {
    return undefined;
  }

  const publisher = new Pusher({ appId, key, secret, cluster, useTLS: true });
  return new PusherRealtimeClient(publisher);
}
