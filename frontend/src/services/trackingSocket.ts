import { TOKEN_STORAGE_KEY } from "./apiClient";
import type { DeliveryTrackingSnapshot, TrackingLocationPoint } from "../types/redistribution";

export type TrackingConnectionState = "connecting" | "live" | "reconnecting" | "disconnected";

export type TrackingSocketEvent =
  | ({ type: "snapshot" } & DeliveryTrackingSnapshot)
  | { type: "tracking_started"; allocation_id: string; tracking_active: boolean; tracking_started_at: string }
  | {
      type: "location_update";
      allocation_id: string;
      latest_location: TrackingLocationPoint;
      geofence_status?: string;
      sla_status?: string;
      delay_alert?: boolean;
      delay_reason?: string | null;
    }
  | { type: "geofence_event"; allocation_id: string; geofence_status: string; arrived_at: string }
  | { type: "delay_alert"; allocation_id: string; sla_status: string; delay_reason?: string | null }
  | { type: "tracking_stopped"; allocation_id: string; tracking_active: boolean; tracking_stopped_at: string; reason: string }
  | { type: "status_update"; allocation_id: string; delivery_status: string; notes?: string; updated_at: string }
  | { type: "pong"; timestamp: string };

function buildWsUrl(allocationId: string): string {
  const apiBase =
    (import.meta.env.VITE_API_BASE_URL as string | undefined)?.trim() ||
    "http://localhost:8000/api/v1";
  const wsBase = apiBase.replace(/^http:/i, "ws:").replace(/^https:/i, "wss:").replace(/\/+$/, "");
  return `${wsBase}/ws/tracking/${allocationId}`;
}

export class TrackingSocketClient {
  private ws: WebSocket | null = null;
  private closedManually = false;
  private hasAuthenticated = false;
  private preAuthFailures = 0;
  private reconnectAttempt = 0;
  private reconnectTimer: number | null = null;
  private heartbeatTimer: number | null = null;
  private authTimer: number | null = null;
  private readonly allocationId: string;
  private readonly onEvent: (evt: TrackingSocketEvent) => void;
  private readonly onStateChange: (state: TrackingConnectionState) => void;

  constructor(
    allocationId: string,
    onEvent: (evt: TrackingSocketEvent) => void,
    onStateChange: (state: TrackingConnectionState) => void
  ) {
    this.allocationId = allocationId;
    this.onEvent = onEvent;
    this.onStateChange = onStateChange;
  }

  connect(): void {
    this.closedManually = false;
    this.hasAuthenticated = false;
    this.preAuthFailures = 0;
    this.openSocket();
  }

  private openSocket(): void {
    const token =
      sessionStorage.getItem(TOKEN_STORAGE_KEY) || localStorage.getItem(TOKEN_STORAGE_KEY);
    if (!token) {
      this.onStateChange("disconnected");
      return;
    }

    this.hasAuthenticated = false;
    this.onStateChange(this.reconnectAttempt > 0 ? "reconnecting" : "connecting");
    const ws = new WebSocket(buildWsUrl(this.allocationId));
    this.ws = ws;

    ws.onopen = () => {
      // Authenticate via first-message frame so JWT is never placed in URL query params;
      // remain in connecting/reconnecting state until the authenticated snapshot arrives.
      ws.send(JSON.stringify({ type: "auth", token }));
      this.startAuthTimeout(ws);
    };

    ws.onmessage = (msg) => {
      try {
        const parsed = JSON.parse(String(msg.data)) as TrackingSocketEvent;
        if (!this.hasAuthenticated && parsed?.type === "snapshot") {
          this.hasAuthenticated = true;
          this.preAuthFailures = 0;
          this.reconnectAttempt = 0;
          this.stopAuthTimeout();
          this.onStateChange("live");
          this.startHeartbeat();
        }
        this.onEvent(parsed);
      } catch {
        // Ignore malformed frames
      }
    };

    ws.onclose = (ev) => {
      this.stopHeartbeat();
      this.stopAuthTimeout();
      if (
        this.closedManually ||
        ev.code === 4401 ||
        ev.code === 4403 ||
        ev.code === 4404 ||
        ev.code === 1008
      ) {
        this.onStateChange("disconnected");
        return;
      }
      if (!this.hasAuthenticated) {
        this.preAuthFailures += 1;
        if (this.preAuthFailures >= 3) {
          this.onStateChange("disconnected");
          return;
        }
      }
      this.scheduleReconnect();
    };

    ws.onerror = () => {
      ws.close();
    };
  }

  private startAuthTimeout(ws: WebSocket): void {
    this.stopAuthTimeout();
    this.authTimer = window.setTimeout(() => {
      if (!this.hasAuthenticated && ws.readyState === WebSocket.OPEN) {
        ws.close();
      }
    }, 10000);
  }

  private stopAuthTimeout(): void {
    if (this.authTimer !== null) {
      window.clearTimeout(this.authTimer);
      this.authTimer = null;
    }
  }

  private startHeartbeat(): void {
    this.stopHeartbeat();
    this.heartbeatTimer = window.setInterval(() => {
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        this.ws.send(JSON.stringify({ type: "ping" }));
      }
    }, 25000);
  }

  private stopHeartbeat(): void {
    if (this.heartbeatTimer !== null) {
      window.clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }

  private scheduleReconnect(): void {
    const delays = [1000, 2000, 4000, 8000, 15000];
    const delay = delays[Math.min(this.reconnectAttempt, delays.length - 1)];
    this.reconnectAttempt += 1;
    this.onStateChange("reconnecting");
    this.reconnectTimer = window.setTimeout(() => {
      if (!this.closedManually) {
        this.openSocket();
      }
    }, delay);
  }

  disconnect(): void {
    this.closedManually = true;
    this.stopHeartbeat();
    this.stopAuthTimeout();
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
    this.onStateChange("disconnected");
  }
}
