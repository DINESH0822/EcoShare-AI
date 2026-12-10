import { useEffect, useRef, useState, type FormEvent } from "react";
import { Bot, ExternalLink, Loader2, Send, X } from "lucide-react";
import { useNavigate } from "react-router-dom";

import { useAuth } from "../context/AuthContext";
import { extractApiErrorMessage } from "../services/apiClient";
import { chatbotService } from "../services/redistributionService";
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
        "How does NGO matching work?",
      ];
    case "NGO":
      return [
        "Browse available food",
        "Show my pending requests",
        "What deliveries are incoming?",
      ];
    case "VOLUNTEER":
      return [
        "Show open pickup tasks",
        "What deliveries are assigned to me?",
        "How do delivery updates work?",
      ];
    case "ADMIN":
      return [
        "Show platform summary",
        "How many NGOs are pending verification?",
        "How does NGO matching work?",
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

export function EcoBot() {
  const { user } = useAuth();
  const navigate = useNavigate();

  const [isOpen, setIsOpen] = useState(false);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>(() => [
    createWelcomeMessage(user?.role, user?.full_name),
  ]);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const pendingRef = useRef(false);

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

  return (
    <div className="fixed right-4 bottom-4 z-40 sm:right-6 sm:bottom-6">
      {isOpen ? (
        <section
          aria-label="EcoBot Assistant"
          className="flex h-[480px] max-h-[80vh] w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-2xl border border-emerald-900/15 bg-white shadow-xl sm:w-96"
        >
          {/* Header */}
          <div className="flex items-center justify-between bg-emerald-700 px-4 py-3 text-white">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-white/15">
                <Bot className="h-4 w-4" />
              </div>
              <div>
                <h2 className="font-display text-sm font-bold leading-tight">EcoBot Assistant</h2>
                <p className="text-[11px] text-emerald-100">
                  {user?.role ? `${user.role} Workspace · Live MongoDB` : "EcoShare AI"}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              aria-label="Close EcoBot assistant"
              className="rounded-lg p-1.5 text-emerald-100 transition hover:bg-white/15 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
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
                          setIsOpen(false);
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
            className="flex items-center gap-2 border-t border-emerald-900/10 bg-white p-3"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask about donations, requests, tasks..."
              className="flex-1 rounded-xl border border-slate-200 bg-[#f6fbf8] px-3 py-2 text-xs text-[#112a1f] placeholder:text-slate-400 focus:border-emerald-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600/15"
            />
            <button
              type="submit"
              disabled={loading || !input.trim()}
              aria-label="Send message"
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-700 text-white transition hover:bg-emerald-800 disabled:opacity-50"
            >
              <Send className="h-4 w-4" />
            </button>
          </form>
        </section>
      ) : (
        <button
          type="button"
          onClick={() => setIsOpen(true)}
          aria-label="Open EcoBot assistant"
          className="inline-flex items-center gap-2 rounded-full bg-emerald-700 px-4 py-3 text-xs font-semibold text-white shadow-lg transition hover:bg-emerald-800"
        >
          <Bot className="h-4 w-4" />
          <span>EcoBot</span>
        </button>
      )}
    </div>
  );
}
