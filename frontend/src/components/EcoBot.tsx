import { useEffect, useRef, useState, type FormEvent } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Bot,
  CheckCircle2,
  ExternalLink,
  Loader2,
  Minus,
  RefreshCw,
  RotateCcw,
  Send,
  ShieldAlert,
  Sparkles,
  X,
} from "lucide-react";
import { useNavigate } from "react-router-dom";

import { useAuth } from "../context/AuthContext";
import { extractApiErrorMessage } from "../services/apiClient";
import { chatbotService } from "../services/redistributionService";
import { ECO_TRANSITIONS } from "../shared/motion/tokens";
import { isNativeMobileApp } from "../shared/utils/platform";
import type { User, UserRole } from "../types/auth";
import type { ChatbotActionProposal, ChatbotQuickAction } from "../types/redistribution";
import { EcoBotMarkdown } from "./EcoBotMarkdown";

interface ChatMessage {
  id: string;
  sender: "user" | "bot";
  text: string;
  intent?: string | null;
  mode?: "llm" | "fallback" | null;
  model?: string | null;
  suggestions?: string[];
  quickActions?: ChatbotQuickAction[];
  actionProposal?: ChatbotActionProposal | null;
  isError?: boolean;
  retryPrompt?: string;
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
        "Browse available food",
        "Show my pending requests",
        "Show 7-day demand forecast",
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
        "How many NGOs are pending verification?",
        "Show 7-day demand forecast",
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
    text: `Hello${namePart}! I'm **EcoBot**, connected to your **${role ?? "EcoShare"}** workspace. Ask me about live records, operational next steps, or platform rules.`,
    suggestions: getInitialSuggestions(role),
    timestamp: "",
  };
}

function formatTime(iso: string): string {
  if (!iso) return "";
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return "";
  return dt.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

export interface EcoBotProps {
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  hideFloatingTrigger?: boolean;
}

/**
 * Wrapper keyed by authenticated user identity so account/role switching
 * cleanly isolates EcoBot conversation state without synchronous setState in effects.
 */
export function EcoBot(props: EcoBotProps = {}) {
  const { user } = useAuth();
  const identityKey = `${user?.id ?? "anon"}:${user?.role ?? "guest"}:${user?.full_name ?? ""}`;
  return <EcoBotSession key={identityKey} user={user} {...props} />;
}

interface EcoBotSessionProps extends EcoBotProps {
  user: User | null;
}

function EcoBotSession({
  user,
  open: controlledOpen,
  onOpenChange,
  hideFloatingTrigger = false,
}: EcoBotSessionProps) {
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
  const [statusLabel, setStatusLabel] = useState<string>("Thinking...");
  const [sessionId, setSessionId] = useState<string | undefined>(undefined);
  const [llmConfigured, setLlmConfigured] = useState<boolean>(false);
  const [activeMode, setActiveMode] = useState<"llm" | "fallback" | null>(null);
  const [activeModel, setActiveModel] = useState<string | null>(null);
  const [pendingProposalId, setPendingProposalId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>(() => [
    createWelcomeMessage(user?.role, user?.full_name),
  ]);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const pendingRef = useRef(false);
  const hasHydratedRef = useRef(false);
  const msgSeqRef = useRef(1);

  useEffect(() => {
    const userId = user?.id;
    if (!isOpen || !userId || hasHydratedRef.current) {
      return;
    }
    let cancelled = false;
    chatbotService
      .getSession()
      .then((state) => {
        if (cancelled) return;
        hasHydratedRef.current = true;
        setSessionId(state.session_id);
        setLlmConfigured(Boolean(state.llm_configured));
        if (state.messages && state.messages.length > 0) {
          const lastBot = [...state.messages].reverse().find((m) => m.sender === "bot");
          if (lastBot?.mode) setActiveMode(lastBot.mode);
          if (lastBot?.model) setActiveModel(lastBot.model);
          setMessages(
            state.messages.map((m) => ({
              id: m.id,
              sender: m.sender,
              text: m.text,
              intent: m.intent,
              mode: m.mode,
              model: m.model,
              suggestions: m.suggestions,
              quickActions: m.quick_actions,
              actionProposal: m.action_proposal ?? null,
              timestamp: m.timestamp,
            }))
          );
        }
      })
      .catch(() => {
        // Keep welcome message cleanly if session preload is offline
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen, user?.id]);

  useEffect(() => {
    if (isOpen) {
      messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages, loading, isOpen]);

  const handleResetChat = async () => {
    if (pendingRef.current) return;
    try {
      const resetState = await chatbotService.resetSession();
      setSessionId(resetState.session_id);
      setLlmConfigured(Boolean(resetState.llm_configured));
      setActiveMode(null);
      setActiveModel(null);
    } catch {
      setSessionId(undefined);
    }
    setMessages([createWelcomeMessage(user?.role, user?.full_name)]);
    setInput("");
  };

  const sendMessage = async (rawText: string) => {
    const text = rawText.trim();
    if (!text || pendingRef.current) return;

    pendingRef.current = true;
    const seq = msgSeqRef.current;
    msgSeqRef.current += 2;
    const nowIso = new Date().toISOString();
    const userMsg: ChatMessage = {
      id: `u-${seq}`,
      sender: "user",
      text,
      timestamp: nowIso,
    };
    const streamBotId = `b-${seq + 1}`;
    const placeholderBot: ChatMessage = {
      id: streamBotId,
      sender: "bot",
      text: "",
      timestamp: nowIso,
    };

    const previousIntent =
      [...messages].reverse().find((m) => m.sender === "bot" && m.intent)?.intent ?? undefined;

    setMessages((prev) => [...prev, userMsg, placeholderBot]);
    setInput("");
    setLoading(true);
    setStatusLabel("Analyzing request...");

    try {
      let streamedText = "";
      const finalRes = await chatbotService.stream(
        { message: text, previousIntent, sessionId },
        {
          onStatus: (label) => setStatusLabel(label),
          onToken: (delta) => {
            streamedText += delta;
            setMessages((prev) =>
              prev.map((m) => (m.id === streamBotId ? { ...m, text: streamedText } : m))
            );
          },
          onDone: (res) => {
            if (res.session_id) setSessionId(res.session_id);
            if (res.mode) setActiveMode(res.mode);
            setActiveModel(res.model ?? null);
            setMessages((prev) =>
              prev.map((m) =>
                m.id === streamBotId
                  ? {
                      ...m,
                      text: res.reply,
                      intent: res.intent,
                      mode: res.mode,
                      model: res.model,
                      suggestions: res.suggestions,
                      quickActions: res.quick_actions,
                      actionProposal: res.action_proposal ?? null,
                      timestamp: res.timestamp || new Date().toISOString(),
                    }
                  : m
              )
            );
          },
        }
      );

      if (finalRes.session_id) setSessionId(finalRes.session_id);
    } catch (err) {
      const errMsg = extractApiErrorMessage(err);
      setMessages((prev) =>
        prev.map((m) =>
          m.id === streamBotId
            ? {
                ...m,
                text: errMsg,
                isError: true,
                retryPrompt: text,
                suggestions: getInitialSuggestions(user?.role),
                timestamp: new Date().toISOString(),
              }
            : m
        )
      );
    } finally {
      pendingRef.current = false;
      setLoading(false);
    }
  };

  const handleSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    void sendMessage(input);
  };

  const handleProposalDecision = async (
    proposalId: string,
    decision: "confirm" | "cancel"
  ) => {
    if (pendingProposalId) return;
    setPendingProposalId(proposalId);
    try {
      const res =
        decision === "confirm"
          ? await chatbotService.confirmAction(proposalId)
          : await chatbotService.cancelAction(proposalId);
      setMessages((prev) =>
        prev.map((m) =>
          m.actionProposal?.id === proposalId
            ? { ...m, actionProposal: res.proposal }
            : m
        )
      );
    } catch (err) {
      const errMsg = extractApiErrorMessage(err);
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          sender: "bot",
          text: errMsg,
          isError: true,
          timestamp: new Date().toISOString(),
        },
      ]);
    } finally {
      setPendingProposalId(null);
    }
  };

  const isMobileApp = isNativeMobileApp();

  if (!isOpen && hideFloatingTrigger) {
    return null;
  }

  const modeBadgeLabel =
    activeMode === "llm"
      ? `AI Assistant${activeModel ? ` · ${activeModel}` : ""}`
      : llmConfigured
        ? "AI Ready · Live Data"
        : "Rule Mode · Live Data";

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
      <AnimatePresence mode="wait">
        {isOpen ? (
          <motion.section
            key="ecobot-panel"
            aria-label="EcoBot Assistant"
            initial={{ opacity: 0, y: 12, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.97 }}
            transition={ECO_TRANSITIONS.standard}
            className={`flex flex-col overflow-hidden rounded-2xl border border-[#123D2C]/20 bg-white shadow-2xl ${
              isMobileApp
                ? "mx-auto h-[58dvh] max-h-[440px] w-full max-w-md"
                : "h-[500px] max-h-[78vh] w-[calc(100vw-2rem)] sm:w-[400px]"
            }`}
          >
            {/* Header */}
            <div className="flex items-center justify-between bg-gradient-to-r from-[#091D15] via-[#0F3828] to-[#123D2C] px-3.5 py-2.5 text-white">
              <div className="flex min-w-0 items-center gap-2.5">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-white/15 bg-white/10">
                  <Bot className="h-4 w-4 text-[#7AE0B2]" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <h2 className="font-display truncate text-xs font-bold leading-tight sm:text-sm">
                      EcoBot Assistant
                    </h2>
                    {activeMode === "llm" && (
                      <Sparkles className="h-3 w-3 shrink-0 text-[#7AE0B2]" aria-hidden="true" />
                    )}
                  </div>
                  <p className="truncate text-[10px] text-[#A9DBC2]">
                    {user?.role ? `${user.role} · ${modeBadgeLabel}` : "EcoShare AI"}
                  </p>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-0.5">
                <button
                  type="button"
                  onClick={() => void handleResetChat()}
                  aria-label="Reset conversation"
                  title="New conversation"
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-emerald-100 transition hover:bg-white/15 hover:text-white"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                </button>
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
                  onClick={() => setOpen(false)}
                  aria-label="Close EcoBot assistant"
                  title="Close"
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-emerald-100 transition hover:bg-white/15 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Messages */}
            <div className="flex-1 space-y-3 overflow-y-auto bg-[#F4F8F5] p-3.5">
              {messages.map((msg) => {
                if (msg.sender === "bot" && !msg.text && loading) {
                  return null;
                }
                return (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${
                      msg.sender === "user" ? "items-end" : "items-start"
                    }`}
                  >
                    <div
                      className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 text-xs shadow-2xs ${
                        msg.sender === "user"
                          ? "bg-[#123D2C] text-white"
                          : msg.isError
                            ? "border border-red-200 bg-red-50 text-red-900"
                            : "border border-[#123D2C]/10 bg-white text-[#17251D]"
                      }`}
                    >
                      {msg.sender === "user" ? (
                        <p className="leading-relaxed">{msg.text}</p>
                      ) : (
                        <EcoBotMarkdown content={msg.text} />
                      )}

                      <div className="mt-1.5 flex items-center justify-between gap-3">
                        <span
                          className={`text-[10px] ${
                            msg.sender === "user" ? "text-[#9CD9BC]" : "text-[#94A198]"
                          }`}
                        >
                          {formatTime(msg.timestamp)}
                        </span>
                        {msg.isError && msg.retryPrompt && (
                          <button
                            type="button"
                            onClick={() => void sendMessage(msg.retryPrompt!)}
                            className="inline-flex items-center gap-1 text-[10px] font-semibold text-red-700 hover:underline"
                          >
                            <RefreshCw className="h-2.5 w-2.5" />
                            Retry
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Confirmation-Gated Action Card */}
                    {msg.sender === "bot" && msg.actionProposal && (
                      <div className="mt-2 w-[88%] rounded-xl border border-[#16865B]/30 bg-white p-3 text-xs shadow-2xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1 font-bold text-[#0F3828]">
                            {msg.actionProposal.status === "EXECUTED" ? (
                              <CheckCircle2 className="h-3.5 w-3.5 text-[#16865B]" />
                            ) : (
                              <ShieldAlert className="h-3.5 w-3.5 text-[#D99A24]" />
                            )}
                            {msg.actionProposal.title}
                          </span>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                              msg.actionProposal.status === "EXECUTED"
                                ? "bg-emerald-100 text-emerald-800"
                                : msg.actionProposal.status === "CANCELLED" ||
                                    msg.actionProposal.status === "EXPIRED"
                                  ? "bg-slate-100 text-slate-600"
                                  : "bg-amber-100 text-amber-800"
                            }`}
                          >
                            {msg.actionProposal.status === "PENDING_CONFIRMATION"
                              ? "Awaiting Confirm"
                              : msg.actionProposal.status}
                          </span>
                        </div>

                        <p className="mt-1 text-[11px] leading-snug text-[#475569]">
                          {msg.actionProposal.summary}
                        </p>

                        {msg.actionProposal.details?.length > 0 && (
                          <dl className="mt-2 grid grid-cols-2 gap-x-2 gap-y-1 rounded-lg bg-[#F7FAF8] px-2.5 py-2 text-[11px]">
                            {msg.actionProposal.details.map((d) => (
                              <div key={d.label} className="min-w-0">
                                <dt className="text-[10px] text-[#66756B]">{d.label}</dt>
                                <dd className="truncate font-semibold text-[#17251D]">{d.value}</dd>
                              </div>
                            ))}
                          </dl>
                        )}

                        {msg.actionProposal.result_message && (
                          <p className="mt-2 rounded-lg bg-emerald-50 px-2.5 py-1.5 text-[11px] font-medium text-emerald-800">
                            {msg.actionProposal.result_message}
                          </p>
                        )}

                        {msg.actionProposal.status === "PENDING_CONFIRMATION" && (
                          <div className="mt-2.5 flex items-center gap-2">
                            <button
                              type="button"
                              disabled={pendingProposalId === msg.actionProposal.id}
                              onClick={() =>
                                void handleProposalDecision(msg.actionProposal!.id, "confirm")
                              }
                              className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg bg-[#16865B] px-3 py-1.5 text-[11px] font-semibold text-white transition hover:bg-[#123D2C] disabled:opacity-50"
                            >
                              {pendingProposalId === msg.actionProposal.id && (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              )}
                              Confirm Action
                            </button>
                            <button
                              type="button"
                              disabled={pendingProposalId === msg.actionProposal.id}
                              onClick={() =>
                                void handleProposalDecision(msg.actionProposal!.id, "cancel")
                              }
                              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-[11px] font-semibold text-slate-600 transition hover:bg-slate-50 disabled:opacity-50"
                            >
                              Cancel
                            </button>
                          </div>
                        )}
                      </div>
                    )}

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
                            className="inline-flex items-center gap-1 rounded-lg border border-[#16865B]/25 bg-white px-2.5 py-1 text-[11px] font-semibold text-[#123D2C] transition hover:bg-[#E8F5EE]"
                          >
                            <span>{act.label}</span>
                            <ExternalLink className="h-3 w-3 text-[#16865B]" />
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
                            className="rounded-full border border-[#123D2C]/12 bg-[#E8F5EE]/80 px-2.5 py-1 text-[11px] font-medium text-[#0F3828] transition hover:bg-[#D5EDE0] disabled:opacity-60"
                          >
                            {s}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}

              {loading && (
                <div className="flex w-fit items-center gap-2 rounded-xl border border-[#123D2C]/10 bg-white px-3 py-2 text-xs text-[#66756B] shadow-2xs">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-[#16865B]" />
                  <span>{statusLabel}</span>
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
                placeholder="Ask about donations, requests, tasks, safety..."
                className="min-h-[42px] flex-1 rounded-xl border border-[#123D2C]/15 bg-[#F7FAF8] px-3 py-2 text-xs text-[#17251D] placeholder:text-[#94A198] focus:border-[#16865B] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#16865B]/15"
              />
              <motion.button
                type="submit"
                disabled={loading || !input.trim()}
                whileTap={{ scale: 0.94 }}
                transition={ECO_TRANSITIONS.fast}
                aria-label="Send message"
                className="touch-target inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[#123D2C] text-white transition hover:bg-[#16865B] disabled:opacity-50"
              >
                <Send className="h-4 w-4" />
              </motion.button>
            </form>
          </motion.section>
        ) : hideFloatingTrigger ? null : (
          <motion.button
            key="ecobot-trigger"
            type="button"
            onClick={() => setOpen(true)}
            whileTap={{ scale: 0.96 }}
            transition={ECO_TRANSITIONS.fast}
            aria-label="Open EcoBot assistant"
            className={`inline-flex items-center gap-1.5 rounded-full bg-[#0F3828] font-semibold text-white shadow-lg transition hover:bg-[#16865B] ${
              isMobileApp ? "h-11 px-3.5 text-xs" : "px-4 py-3 text-xs"
            }`}
          >
            <Bot className="h-4 w-4 text-[#7AE0B2]" />
            <span>EcoBot</span>
          </motion.button>
        )}
      </AnimatePresence>
    </div>
  );
}
