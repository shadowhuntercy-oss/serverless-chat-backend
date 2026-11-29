import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  PusherRealtimeClient,
  createPusherRealtimeClient,
  type PusherPublisher,
} from "../../../../src/clients/realtime/pusher.client";
import { RealtimeClientMock } from "../../../../src/clients/realtime/realtime.client.mock";

describe("PusherRealtimeClient (unit)", () => {
  it("publishes an event through the Pusher publisher", async () => {
    const calls: Array<{ channel: string; event: string; payload: unknown }> = [];
    const publisher: PusherPublisher = {
      async trigger(channel, event, data) {
        calls.push({ channel, event, payload: data });
        return undefined;
      },
    };
    const client = new PusherRealtimeClient(publisher);
    const payload = { messageId: "m1", content: "hello" };

    await client.publish({ channel: "conversation-c1", event: "message.sent", payload });

    assert.deepEqual(calls, [
      { channel: "conversation-c1", event: "message.sent", payload },
    ]);
  });

  it("returns undefined from the factory when Pusher is not configured", () => {
    const keys = ["PUSHER_APP_ID", "PUSHER_KEY", "PUSHER_SECRET", "PUSHER_CLUSTER"] as const;
    const original = Object.fromEntries(keys.map((key) => [key, process.env[key]]));
    for (const key of keys) delete process.env[key];

    try {
      assert.equal(createPusherRealtimeClient(), undefined);
    } finally {
      for (const key of keys) {
        if (original[key] === undefined) delete process.env[key];
        else process.env[key] = original[key];
      }
    }
  });

  it("creates a client when Pusher credentials are configured", () => {
    const keys = ["PUSHER_APP_ID", "PUSHER_KEY", "PUSHER_SECRET", "PUSHER_CLUSTER"] as const;
    const original = Object.fromEntries(keys.map((key) => [key, process.env[key]]));
    Object.assign(process.env, {
      PUSHER_APP_ID: "app",
      PUSHER_KEY: "key",
      PUSHER_SECRET: "secret",
      PUSHER_CLUSTER: "ap1",
    });

    try {
      assert.ok(createPusherRealtimeClient() instanceof PusherRealtimeClient);
    } finally {
      for (const key of keys) {
        if (original[key] === undefined) delete process.env[key];
        else process.env[key] = original[key];
      }
    }
  });

  it("records published events in the mock client", async () => {
    const client = new RealtimeClientMock();
    await client.publish({ channel: "c1", event: "message.sent", payload: { id: 1 } });
    assert.deepEqual(client.events, [
      { channel: "c1", event: "message.sent", payload: { id: 1 } },
    ]);
    client.clear();
    assert.deepEqual(client.events, []);
  });
});
