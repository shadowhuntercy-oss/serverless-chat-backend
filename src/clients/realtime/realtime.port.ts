/** A realtime event to deliver to subscribers of a channel. */
export interface RealtimeEvent {
  channel: string;
  event: string;
  payload: unknown;
}

/** Port for the realtime messaging provider (e.g. Pusher Channels). */
export interface RealtimePort {
  publish(event: RealtimeEvent): Promise<void>;
}
