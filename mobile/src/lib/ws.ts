import { ServerEvent } from './types';

export class WakeRaceSocket {
  private ws: WebSocket | null = null;
  private closed = false;
  private subscribedRoomId: string | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private baseUrl: string,
    private token: string,
    private onEvent: (ev: ServerEvent) => void
  ) {
    this.connect();
  }

  private connect() {
    if (this.closed) return;
    const wsBase = this.baseUrl
      .replace(/\/+$/, '')
      .replace(/^http:\/\//i, 'ws://')
      .replace(/^https:\/\//i, 'wss://');
    const roomParam = this.subscribedRoomId ? `&room_id=${this.subscribedRoomId}` : '';
    const url = `${wsBase}/ws?token=${encodeURIComponent(this.token)}${roomParam}`;

    try {
      this.ws = new WebSocket(url);
      this.ws.onopen = () => {
        if (this.subscribedRoomId) {
          this.send({ type: 'subscribe_room', room_id: this.subscribedRoomId });
        }
      };
      this.ws.onmessage = (msg) => {
        try {
          const parsed = JSON.parse(String(msg.data)) as ServerEvent;
          this.onEvent(parsed);
        } catch {}
      };
      this.ws.onclose = () => {
        if (!this.closed) {
          this.reconnectTimer = setTimeout(() => this.connect(), 2500);
        }
      };
    } catch {
      this.reconnectTimer = setTimeout(() => this.connect(), 2500);
    }
  }

  subscribeRoom(roomId: string) {
    this.subscribedRoomId = roomId;
    this.send({ type: 'subscribe_room', room_id: roomId });
  }

  private send(payload: unknown) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(payload));
    }
  }

  close() {
    this.closed = true;
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.ws?.close();
    this.ws = null;
  }
}
