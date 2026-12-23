import { useEffect, useRef, useState, type FormEvent } from "react";
import { Bot, ExternalLink, Loader2, Minus, Send, X } from "lucide-react";
import { useNavigate } from "react-router-dom";

import { useAuth } from "../context/AuthContext";
import { extractApiErrorMessage } from "../services/apiClient";
import { chatbotService } from "../services/redistributionService";
import { isNativeMobileApp } from "../shared/utils/platform";
import type { ChatbotQuickAction } from "../types/redistribution";
import type { UserRole } from "../types/auth";

interface ChatMessage {
  id: string;
  sender: "user" | "bot";
  text: string;
  intent?: string;
  suggestions?: string[];
  quickActions?: ChatbotQuickAction[];
  timestamp: string;
}

function getInitialSuggestions(role?: UserRole): string[] {
  switch (role) {
    case "DONOR":
      return [
        "Show my donations",
        "What requests are pending?",
        "Check live GPS tracking",
      ];
    case "NGO":
      return [
        "Show my pending requests",
        "Show 7-day demand forecast",
        "What deliveries are incoming?",
      ];
    case "VOLUNTEER":
      return [
        "Show open pickup tasks",
        "What deliveries are assigned to me?",
        "Check live GPS tracking",
      ];
    case "ADMIN":
      return [
        "Show platform summary",
        "Show 7-day demand forecast",
        "How many NGOs are pending verification?",
      ];
    default:
      return ["How does NGO matching work?", "Food safety guidelines"];
  }
}

function createWelcomeMessage(role?: UserRole, fullName?: string): ChatMessage {
  const namePart = fullName ? ` ${fullName.split(" ")[0]}` : "";
  return {
    id: "welcome",
    sender: "bot",
    text: `Hello${namePart}! I'm EcoBot, connected to your ${role ?? "EcoShare"} workspace. Ask me about live MongoDB records or platform workflows.`,
    suggestions: getInitialSuggestions(role),
    timestamp: new Date().toISOString(),
  };
}

function formatTime(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return "";
  return dt.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

interface EcoBotProps {
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  hideFloatingTrigger?: boolean;
}

export function EcoBot({
  open: controlledOpen,
  onOpenChange,
  hideFloatingTrigger = false,
}: EcoBotProps = {}) {
  const { user } = useAuth();
  const navigate = useNavigate();

  const [internalOpen, setInternalOpen] = useState(false);
  const isOpen = controlledOpen ?? internalOpen;
  const setOpen = (next: boolean) => {
    if (controlledOpen === undefined) {
      setInternalOpen(next);
    }
    onOpenChange?.(next);
  };
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>(() => [
    createWelcomeMessage(user?.role, user?.full_name),
  ]);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const pendingRef = useRef(false);

  useEffect(() => {
    setMessages([createWelcomeMessage(user?.role, user?.full_name)]);
    setInput("");
  }, [user?.id, user?.role, user?.full_name]);

  useEffect(() => {
    if (isOpen) {
      messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages, isOpen]);

  const sendMessage = async (rawText: string) => {
    const text = rawText.trim();
    if (!text || pendingRef.current) return;

    pendingRef.current = true;
    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      sender: "user",
      text,
      timestamp: new Date().toISOString(),
    };

    const previousIntent = [...messages]
      .reverse()
      .find((m) => m.sender === "bot" && m.intent)?.intent;

    setMessages((prev) => [...prev, userMsg]);
    setInput("");
    setLoading(true);

    try {
      const res = await chatbotService.query(text, previousIntent);
      setMessages((prev) => [
        ...prev,
        {
          id: `b-${Date.now()}`,
          sender: "bot",
          text: res.reply,
          intent: res.intent,
          suggestions: res.suggestions,
          quickActions: res.quick_actions,
          timestamp: res.timestamp || new Date().toISOString(),
        },
      ]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          sender: "bot",
          text: extractApiErrorMessage(err),
          suggestions: getInitialSuggestions(user?.role),
          timestamp: new Date().toISOString(),
        },
      ]);
    } finally {
      pendingRef.current = false;
      setLoading(false);
    }
  };

  const handleSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    void sendMessage(input);
  };

  const isMobileApp = isNativeMobileApp();

  if (!isOpen && hideFloatingTrigger) {
    return null;
  }

  return (
    <div
      className={`fixed z-50 ${
        isMobileApp
          ? isOpen
            ? "right-3 left-3 bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))] sm:left-auto sm:right-6"
            : "left-4 bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))]"
          : "right-4 bottom-5 sm:right-6 sm:bottom-6"
      }`}
    >
      {isOpen ? (
        <section
          aria-label="EcoBot Assistant"
          className={`flex flex-col overflow-hidden rounded-2xl border border-[#123D2C]/20 bg-white shadow-2xl ${
            isMobileApp
              ? "mx-auto h-[50dvh] max-h-[370px] w-full max-w-md"
              : "h-[460px] max-h-[75vh] w-[calc(100vw-2rem)] sm:w-96"
          }`}
        >
          {/* Header */}
          <div className="flex items-center justify-between bg-[#0F3828] px-3.5 py-2.5 text-white">
            <div className="flex min-w-0 items-center gap-2">
              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white/15">
                <Bot className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <h2 className="font-display truncate text-xs font-bold leading-tight sm:text-sm">
                  EcoBot Assistant
                </h2>
                <p className="truncate text-[10px] text-emerald-100">
                  {user?.role ? `${user.role} Workspace · Live MongoDB` : "EcoShare AI"}
                </p>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Minimize EcoBot assistant"
                title="Minimize"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-emerald-100 transition hover:bg-white/15 hover:text-white"
              >
                <Minus className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setMessages([createWelcomeMessage(user?.role, user?.full_name)]);
                  setOpen(false);
                }}
                aria-label="Close EcoBot assistant"
                title="Close and reset chat"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-emerald-100 transition hover:bg-white/15 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Messages */}
          <div className="flex-1 space-y-3 overflow-y-auto bg-[#f6fbf8] p-4">
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex flex-col ${
                  msg.sender === "user" ? "items-end" : "items-start"
                }`}
              >
                <div
                  className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed shadow-2xs ${
                    msg.sender === "user"
                      ? "bg-emerald-700 text-white"
                      : "border border-emerald-900/10 bg-white text-[#112a1f]"
                  }`}
                >
                  <p>{msg.text}</p>
                  <p
                    className={`mt-1 text-[10px] ${
                      msg.sender === "user" ? "text-emerald-200" : "text-slate-400"
                    }`}
                  >
                    {formatTime(msg.timestamp)}
                  </p>
                </div>

                {/* Quick Navigation Actions */}
                {msg.sender === "bot" && msg.quickActions && msg.quickActions.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {msg.quickActions.map((act) => (
                      <button
                        key={act.path}
                        type="button"
                        onClick={() => {
                          setOpen(false);
                          navigate(act.path);
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-emerald-700/20 bg-white px-2.5 py-1 text-[11px] font-semibold text-emerald-800 transition hover:bg-emerald-50"
                      >
                        <span>{act.label}</span>
                        <ExternalLink className="h-3 w-3" />
                      </button>
                    ))}
                  </div>
                )}

                {/* Suggested Prompts */}
                {msg.sender === "bot" && msg.suggestions && msg.suggestions.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {msg.suggestions.map((s) => (
                      <button
                        key={s}
                        type="button"
                        disabled={loading}
                        onClick={() => void sendMessage(s)}
                        className="rounded-full border border-emerald-900/10 bg-emerald-50 px-2.5 py-1 text-[11px] font-medium text-emerald-900 transition hover:bg-emerald-100 disabled:opacity-60"
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ))}

            {loading && (
              <div className="flex items-center gap-2 text-xs text-slate-500">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-700" />
                <span>Checking live EcoShare records...</span>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>

          {/* Input Form */}
          <form
            onSubmit={handleSubmit}
            className="flex items-center gap-2 border-t border-[#123D2C]/10 bg-white p-3"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask about donations, requests, tasks..."
              className="min-h-[42px] flex-1 rounded-xl border border-[#123D2C]/15 bg-[#F7FAF8] px-3 py-2 text-xs text-[#17251D] placeholder:text-[#94A198] focus:border-[#16865B] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#16865B]/15"
            />
            <button
              type="submit"
              disabled={loading || !input.trim()}
              aria-label="Send message"
              className="touch-target inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[#16865B] text-white transition hover:bg-[#123D2C] disabled:opacity-50"
            >
              <Send className="h-4 w-4" />
            </button>
          </form>
        </section>
      ) : hideFloatingTrigger ? null : (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Open EcoBot assistant"
          className={`inline-flex items-center gap-1.5 rounded-full bg-[#0F3828] font-semibold text-white shadow-lg transition hover:bg-[#16865B] ${
            isMobileApp ? "h-11 px-3.5 text-xs" : "px-4 py-3 text-xs"
          }`}
        >
          <Bot className="h-4 w-4" />
          <span>EcoBot</span>
        </button>
      )}
    </div>
  );
}
