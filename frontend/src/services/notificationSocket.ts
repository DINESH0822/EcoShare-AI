import { API_BASE_URL, TOKEN_STORAGE_KEY } from "./apiClient";
import type { NotificationItem } from "../types/phase2";

export type NotificationSocketEvent =
  | { type: "snapshot"; unread_count: number; items: NotificationItem[] }
  | { type: "notification"; notification: NotificationItem }
  | { type: "pong"; timestamp: string };

function buildNotificationsWsUrl(): string {
  const wsBase = API_BASE_URL.replace(/^http:/i, "ws:")
    .replace(/^https:/i, "wss:")
    .replace(/\/+$/, "");
  return `${wsBase}/ws/notifications`;
}

export class NotificationSocketClient {
  private ws: WebSocket | null = null;
  private closedManually = false;
  private hasAuthenticated = false;
  private preAuthFailures = 0;
  private reconnectAttempt = 0;
  private reconnectTimer: number | null = null;
  private heartbeatTimer: number | null = null;
  private authTimer: number | null = null;
  private readonly onEvent: (evt: NotificationSocketEvent) => void;

  constructor(onEvent: (evt: NotificationSocketEvent) => void) {
    this.onEvent = onEvent;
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
    if (!token) return;

    this.hasAuthenticated = false;
    const ws = new WebSocket(buildNotificationsWsUrl());
    this.ws = ws;

    ws.onopen = () => {
      ws.send(JSON.stringify({ type: "auth", token }));
      this.startAuthTimeout(ws);
    };

    ws.onmessage = (msg) => {
      try {
        const parsed = JSON.parse(String(msg.data)) as NotificationSocketEvent;
        if (!this.hasAuthenticated && parsed?.type === "snapshot") {
          this.hasAuthenticated = true;
          this.preAuthFailures = 0;
          this.reconnectAttempt = 0;
          this.stopAuthTimeout();
          this.startHeartbeat();
        }
        this.onEvent(parsed);
      } catch {
        // Ignore malformed frame
      }
    };

    ws.onclose = (ev) => {
      this.stopHeartbeat();
      this.stopAuthTimeout();
      if (this.closedManually || ev.code === 4401 || ev.code === 4403 || ev.code === 1008) {
        return;
      }
      if (!this.hasAuthenticated) {
        this.preAuthFailures += 1;
        if (this.preAuthFailures >= 3) {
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
    }, 30000);
  }

  private stopHeartbeat(): void {
    if (this.heartbeatTimer !== null) {
      window.clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }

  private scheduleReconnect(): void {
    const delays = [2000, 5000, 10000, 20000];
    const delay = delays[Math.min(this.reconnectAttempt, delays.length - 1)];
    this.reconnectAttempt += 1;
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
  }
}
