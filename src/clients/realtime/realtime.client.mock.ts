import type { RealtimeEvent, RealtimePort } from "./realtime.port";

/** In-memory realtime client for unit and HTTP integration tests. */
export class RealtimeClientMock implements RealtimePort {
  readonly events: RealtimeEvent[] = [];

  async publish(event: RealtimeEvent): Promise<void> {
    this.events.push(event);
  }

  clear(): void {
    this.events.length = 0;
  }
}
