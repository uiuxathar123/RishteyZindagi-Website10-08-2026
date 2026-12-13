"use client";

import { AlertTriangle, ArrowLeft, Ban, Check, CheckCheck, Crown, Flag, Loader2, MessageCircle, MoreVertical, Send, ShieldAlert, ShieldOff, Smile, Trash2, UserRound, X } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActionError } from "@/components/profile/ActionError";
import { memberHref } from "@/components/profile/ProfileCard";
import { cardAvatar, locationLine } from "@/components/profile/cardModel";
import { useProfileSummaries, type Summary } from "@/components/profile/useProfileSummaries";
import { ApiErrorView } from "@/components/ui/AsyncView";
import { Avatar } from "@/components/ui/Avatar";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/States";
import { api } from "@/lib/api/client";
import { useAsync } from "@/lib/api/hooks";
import { ApiError, isApiError } from "@/lib/api/errors";
import { timeAgo } from "@/lib/format";
import { chatSafetyFlags, hasAnyFlag, type ChatSafetyFlags } from "@/lib/chat-safety";
import { BlockPanel, ReportPanel } from "./member/SafetyPanels";
import { cn } from "@/lib/utils";
import type { ChatSummary, MatchView, MessageView, Page } from "@/lib/api/types";

const POLL_MS = 10_000;
/** While the live stream is connected the poll only acts as a safety net. */
const LIVE_POLL_MS = 45_000;
const THREAD_PAGE_SIZE = 30;
const MAX_LENGTH = 2000;

/** Runs `fn` every `ms` while the tab is visible (and once more when it becomes visible again). Cleans up on unmount. */
function usePolling(fn: () => void, ms: number) {
  const ref = useRef(fn);
  ref.current = fn;
  useEffect(() => {
    let timer: ReturnType<typeof setInterval> | null = null;
    const start = () => {
      if (timer === null) timer = setInterval(() => ref.current(), ms);
    };
    const stop = () => {
      if (timer !== null) {
        clearInterval(timer);
        timer = null;
      }
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        ref.current();
        start();
      } else {
        stop();
      }
    };
    if (document.visibilityState === "visible") start();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      stop();
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [ms]);
}

function toError(e: unknown): ApiError {
  return isApiError(e) ? e : new ApiError({ status: 0, code: "UNKNOWN", message: "Something went wrong.", kind: "unknown" });
}

function mergeMessages(prev: MessageView[], incoming: MessageView[]): MessageView[] {
  const byId = new Map(prev.map((m) => [m.id, m]));
  for (const m of incoming) byId.set(m.id, m);
  return [...byId.values()].sort((a, b) => new Date(a.sentAt).getTime() - new Date(b.sentAt).getTime());
}

const timeFmt = new Intl.DateTimeFormat("en-IN", { hour: "numeric", minute: "2-digit" });
const dayFmt = new Intl.DateTimeFormat("en-IN", { weekday: "long", day: "numeric", month: "long" });
const dayFmtYear = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "long", year: "numeric" });

function dayKey(iso: string) {
  const d = new Date(iso);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}
function dayLabel(iso: string) {
  const d = new Date(iso);
  const today = new Date();
  const yest = new Date();
  yest.setDate(today.getDate() - 1);
  if (dayKey(iso) === dayKey(today.toISOString())) return "Today";
  if (dayKey(iso) === dayKey(yest.toISOString())) return "Yesterday";
  return d.getFullYear() === today.getFullYear() ? dayFmt.format(d) : dayFmtYear.format(d);
}

/** Warning shown under a RECEIVED message that looks risky. Detection only; nothing is hidden. */
function SafetyNote({ flags }: { flags: ChatSafetyFlags }) {
  const text = flags.money
    ? "Never send money, UPI or bank details to someone you met online — however genuine the reason sounds."
    : flags.link
      ? "Be careful with links from people you have just met. Don't enter passwords or payment details."
      : "Contact details shared. Meet in a public place and tell your family before meeting.";
  return (
    <p className={cn("mt-1 flex max-w-[80%] items-start gap-1.5 text-[11.5px] leading-snug sm:max-w-[70%]", flags.money ? "text-rz-danger" : "text-rz-warning")}>
      <AlertTriangle className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden />
      {text}
    </p>
  );
}

type Panel = null | "report" | "block";

/** Matches the server's 15-minute unsend window. */
const UNSEND_WINDOW_MS = 15 * 60_000;
const TYPING_PING_MS = 3_000;
const EMOJIS = ["🙏", "😊", "😀", "😂", "🥰", "😍", "😇", "🙂", "😅", "🤗", "🤔", "😌", "👍", "👌", "👏", "🙌", "💐", "🌹", "❤️", "💕", "✨", "🎉", "☕", "🌸", "😉", "😎", "🙈", "🤝", "💯", "✅", "🎂", "🌙"];

function Thread({
  chat,
  summary,
  canSend,
  onBack,
  onChatsChanged,
}: {
  chat: ChatSummary;
  summary?: Summary;
  canSend: boolean;
  onBack: () => void;
  onChatsChanged: () => void;
}) {
  const [messages, setMessages] = useState<MessageView[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState<ApiError | null>(null);
  const [pages, setPages] = useState({ loaded: 1, total: 1 });
  const [olderPending, setOlderPending] = useState(false);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<ApiError | null>(null);
  const [confirmRisky, setConfirmRisky] = useState<ChatSafetyFlags | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [panel, setPanel] = useState<Panel>(null);
  const [blockedNow, setBlockedNow] = useState(false);
  const [tipHidden, setTipHidden] = useState(true);
  const [otherTyping, setOtherTyping] = useState(false);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [confirmUnsend, setConfirmUnsend] = useState<string | null>(null);
  const [unsendError, setUnsendError] = useState<ApiError | null>(null);
  const lastTypingPing = useRef(0);
  const emojiRef = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const textarea = useRef<HTMLTextAreaElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const stickToBottom = useRef(true);
  const alive = useRef(true);
  const markingRead = useRef(false);
  const blocked = Boolean(chat.blocked) || blockedNow;
  const tipKey = `rz_chat_tip_${chat.id}`;

  useEffect(() => {
    alive.current = true;
    try {
      setTipHidden(window.localStorage.getItem(tipKey) === "1");
    } catch {
      setTipHidden(false);
    }
    return () => {
      alive.current = false;
    };
  }, [tipKey]);

  useEffect(() => {
    if (!menuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setMenuOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [menuOpen]);

  const markRead = useCallback(async () => {
    if (markingRead.current) return;
    markingRead.current = true;
    try {
      await api.post(`/chats/${chat.id}/read`);
      if (alive.current) onChatsChanged();
    } catch {
      /* unread badge simply stays until the next poll */
    } finally {
      markingRead.current = false;
    }
  }, [chat.id, onChatsChanged]);

  const fetchLatest = useCallback(async () => {
    try {
      const res = await api.get<Page<MessageView>>(`/chats/${chat.id}/messages`, { query: { page: 1, pageSize: THREAD_PAGE_SIZE } });
      if (!alive.current) return;
      setMessages((prev) => mergeMessages(prev, res.items));
      setPages((p) => ({ loaded: Math.max(p.loaded, 1), total: res.totalPages }));
      setLoadError(null);
      setLoaded(true);
      if (res.items.some((m) => !m.mine && !m.readAt)) void markRead();
    } catch (e) {
      if (!alive.current) return;
      const err = toError(e);
      if (err.kind !== "aborted") setLoadError(err);
      setLoaded(true);
    }
  }, [chat.id, markRead]);

  useEffect(() => {
    void fetchLatest();
  }, [fetchLatest]);
  const [live, setLive] = useState(false);
  // Callbacks go through refs so a re-render of the parent never tears the stream down.
  const markReadRef = useRef(markRead);
  markReadRef.current = markRead;
  const changedRef = useRef(onChatsChanged);
  changedRef.current = onChatsChanged;
  usePolling(() => void fetchLatest(), live ? LIVE_POLL_MS : POLL_MS);

  // Live delivery over Server-Sent Events. Falls back to polling whenever the stream is not open.
  useEffect(() => {
    if (!loaded || typeof EventSource === "undefined") return;
    const es = new EventSource(`/bff/chats/${chat.id}/stream`);
    es.addEventListener("ready", () => alive.current && setLive(true));
    es.addEventListener("message", (ev) => {
      if (!alive.current) return;
      try {
        const m = JSON.parse((ev as MessageEvent<string>).data) as MessageView;
        setMessages((prev) => mergeMessages(prev, [m]));
        if (!m.mine) void markReadRef.current();
        changedRef.current();
      } catch {
        /* a malformed event is ignored; the poll still catches up */
      }
    });
    es.addEventListener("typing", (ev) => {
      if (!alive.current) return;
      try {
        setOtherTyping(Boolean((JSON.parse((ev as MessageEvent<string>).data) as { typing?: boolean }).typing));
      } catch {
        /* ignore */
      }
    });
    es.onerror = () => {
      if (!alive.current) return;
      if (es.readyState === EventSource.CLOSED) {
        setLive(false);
        setOtherTyping(false);
      }
    };
    return () => {
      es.close();
      setLive(false);
    };
  }, [loaded, chat.id]);

  // Keep the newest message in view unless the person scrolled up to read history.
  useEffect(() => {
    const el = scroller.current;
    if (el && stickToBottom.current) el.scrollTop = el.scrollHeight;
  }, [messages]);

  // Grow the composer with its text, up to about five lines.
  useEffect(() => {
    const el = textarea.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 132)}px`;
  }, [draft]);

  useEffect(() => {
    if (!emojiOpen) return;
    const onDown = (e: MouseEvent) => {
      if (emojiRef.current && !emojiRef.current.contains(e.target as Node)) setEmojiOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setEmojiOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [emojiOpen]);

  // A received message ends "typing…" at once.
  useEffect(() => {
    const last = messages[messages.length - 1];
    if (last && !last.mine) setOtherTyping(false);
  }, [messages]);

  /** Tell the other member we're typing — at most every 3 s; a stopped / cleared draft says so once. */
  function pingTyping(typing: boolean) {
    const now = Date.now();
    if (typing && now - lastTypingPing.current < TYPING_PING_MS) return;
    if (!typing && lastTypingPing.current === 0) return;
    lastTypingPing.current = typing ? now : 0;
    void api.post(`/chats/${chat.id}/typing`, { typing }).catch(() => undefined);
  }

  function insertEmoji(e: string) {
    const el = textarea.current;
    const start = el?.selectionStart ?? draft.length;
    const end = el?.selectionEnd ?? draft.length;
    const next = (draft.slice(0, start) + e + draft.slice(end)).slice(0, MAX_LENGTH);
    setDraft(next);
    requestAnimationFrame(() => {
      el?.focus();
      const pos = Math.min(start + e.length, next.length);
      el?.setSelectionRange(pos, pos);
    });
  }

  async function unsend(id: string) {
    setUnsendError(null);
    try {
      const res = await api.delete<{ message: MessageView }>(`/chats/${chat.id}/messages/${id}`);
      if (!alive.current) return;
      setMessages((prev) => mergeMessages(prev, [res.message]));
      setConfirmUnsend(null);
      onChatsChanged();
    } catch (e) {
      if (alive.current) setUnsendError(toError(e));
    }
  }

  async function loadOlder() {
    setOlderPending(true);
    try {
      const next = pages.loaded + 1;
      const el = scroller.current;
      const prevHeight = el?.scrollHeight ?? 0;
      stickToBottom.current = false;
      const res = await api.get<Page<MessageView>>(`/chats/${chat.id}/messages`, { query: { page: next, pageSize: THREAD_PAGE_SIZE } });
      if (!alive.current) return;
      setMessages((prev) => mergeMessages(prev, res.items));
      setPages({ loaded: next, total: res.totalPages });
      requestAnimationFrame(() => {
        if (el) el.scrollTop = el.scrollHeight - prevHeight;
      });
    } catch (e) {
      if (alive.current) setLoadError(toError(e));
    } finally {
      if (alive.current) setOlderPending(false);
    }
  }

  async function send(force = false) {
    const text = draft.trim();
    if (!text || sending) return;
    // Sharing a number / e-mail or talking about money: ask once before it goes.
    const flags = chatSafetyFlags(text);
    if (!force && (flags.contact || flags.money)) {
      setConfirmRisky(flags);
      return;
    }
    setConfirmRisky(null);
    setSending(true);
    setSendError(null);
    try {
      const res = await api.post<{ message: MessageView }>(`/chats/${chat.id}/messages`, { body: text });
      if (!alive.current) return;
      stickToBottom.current = true;
      setMessages((prev) => mergeMessages(prev, [res.message]));
      setDraft(""); // cleared only after the server accepted it
      lastTypingPing.current = 0; // the server clears "typing" when a message arrives
      onChatsChanged();
      textarea.current?.focus();
    } catch (err) {
      if (alive.current) setSendError(toError(err));
    } finally {
      if (alive.current) setSending(false);
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    void send();
  }

  const card = summary?.state === "ok" ? summary.card : undefined;
  const name = card?.displayName ?? chat.counterpart.name ?? "Member";
  const firstName = name.split(" ")[0];
  const remaining = MAX_LENGTH - draft.length;

  // Build the list with day separators.
  const rows: Array<{ type: "day"; key: string; label: string } | { type: "msg"; m: MessageView }> = [];
  let lastDay = "";
  for (const m of messages) {
    const k = dayKey(m.sentAt);
    if (k !== lastDay) {
      rows.push({ type: "day", key: k, label: dayLabel(m.sentAt) });
      lastDay = k;
    }
    rows.push({ type: "msg", m });
  }

  return (
    <>
      <div className="relative flex items-center gap-3 border-b border-rz-border px-4 py-3">
        <button type="button" aria-label="Back to conversations" onClick={onBack} className="rz-focus flex h-9 w-9 items-center justify-center rounded-full text-rz-navy lg:hidden">
          <ArrowLeft className="h-4 w-4" />
        </button>
        <Avatar src={card?.photoSrc} alt={name} size="sm" fallbackSrc={card ? cardAvatar(card) : undefined} />
        <div className="min-w-0 flex-1">
          <p className="truncate font-serif text-[15px] font-semibold text-rz-navy">{name}</p>
          <p className={cn("truncate text-xs", otherTyping ? "font-semibold text-rz-success" : "text-rz-muted")} aria-live="polite">
            {otherTyping ? "typing…" : card ? locationLine(card) : " "}
          </p>
        </div>
        <div ref={menuRef} className="relative">
          <button
            type="button"
            aria-label="Conversation options"
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((v) => !v)}
            className="rz-focus flex h-9 w-9 items-center justify-center rounded-full text-rz-muted hover:bg-rz-cream hover:text-rz-navy"
          >
            <MoreVertical className="h-5 w-5" />
          </button>
          {menuOpen && (
            <div role="menu" className="absolute right-0 top-full z-20 mt-1 w-48 rounded-lg border border-rz-border bg-white p-1 shadow-card-sm">
              {chat.counterpart.profileId && (
                <Link role="menuitem" href={memberHref(chat.counterpart.profileId)} className="rz-focus flex items-center gap-2 rounded-md px-3 py-2 text-sm text-rz-text hover:bg-rz-cream">
                  <UserRound className="h-4 w-4 text-rz-muted" aria-hidden /> View profile
                </Link>
              )}
              <button role="menuitem" type="button" onClick={() => { setPanel("report"); setMenuOpen(false); }} className="rz-focus flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-sm text-rz-text hover:bg-rz-cream">
                <Flag className="h-4 w-4 text-rz-muted" aria-hidden /> Report {firstName}
              </button>
              {!blocked && (
                <button role="menuitem" type="button" onClick={() => { setPanel("block"); setMenuOpen(false); }} className="rz-focus flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-sm text-rz-danger hover:bg-rz-danger/5">
                  <ShieldOff className="h-4 w-4" aria-hidden /> Block {firstName}
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {panel && (
        <div className="max-h-[60%] overflow-y-auto border-b border-rz-border px-4 pb-4">
          {panel === "report" ? (
            <ReportPanel userId={chat.counterpart.userId} name={firstName} onClose={() => setPanel(null)} />
          ) : (
            <BlockPanel
              userId={chat.counterpart.userId}
              name={firstName}
              onClose={() => setPanel(null)}
              onBlocked={() => {
                setPanel(null);
                setBlockedNow(true);
                onChatsChanged();
              }}
            />
          )}
        </div>
      )}

      <div
        ref={scroller}
        onScroll={(e) => {
          const el = e.currentTarget;
          stickToBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
        }}
        className="flex-1 overflow-y-auto bg-rz-ivory/60 px-4 py-4"
        aria-live="polite"
        aria-label={`Conversation with ${name}`}
      >
        {!tipHidden && (
          <div className="mx-auto mb-4 flex max-w-md items-start gap-2.5 rounded-lg border border-rz-gold/40 bg-[#FFF8EA] px-3.5 py-3 text-[12.5px] leading-relaxed text-rz-text">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-rz-gold-rich" aria-hidden />
            <p className="flex-1">
              <strong>Stay safe:</strong> never send money or share bank / UPI details, and meet for the first time in a public place with family
              informed. Something feels off? Use <em>Report</em> from the ⋮ menu.
            </p>
            <button
              type="button"
              aria-label="Hide safety tip"
              className="rz-focus text-rz-muted hover:text-rz-navy"
              onClick={() => {
                setTipHidden(true);
                try {
                  window.localStorage.setItem(tipKey, "1");
                } catch {
                  /* ignore */
                }
              }}
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {!loaded ? (
          <div className="flex h-full items-center justify-center text-rz-muted" role="status" aria-label="Loading messages">
            <Loader2 className="h-5 w-5 animate-spin" />
          </div>
        ) : loadError && messages.length === 0 ? (
          <ApiErrorView error={loadError} onRetry={() => void fetchLatest()} />
        ) : (
          <>
            {pages.loaded < pages.total && (
              <div className="mb-3 text-center">
                <Button type="button" size="sm" variant="outline" disabled={olderPending} onClick={() => void loadOlder()}>
                  {olderPending ? "Loading…" : "Load earlier messages"}
                </Button>
              </div>
            )}
            {messages.length === 0 && (
              <div className="py-12 text-center">
                <p className="font-serif text-lg font-semibold text-rz-navy">Say namaste to {firstName}</p>
                <p className="mt-1 text-sm text-rz-muted">A warm, simple hello works best — ask about their family, work or interests.</p>
              </div>
            )}
            <div className="space-y-1.5">
              {rows.map((r) => {
                if (r.type === "day") {
                  return (
                    <div key={`d-${r.key}`} className="flex justify-center py-2">
                      <span className="rounded-full bg-white px-3 py-1 text-[11.5px] font-medium text-rz-muted shadow-sm">{r.label}</span>
                    </div>
                  );
                }
                const m = r.m;
                const flags = !m.mine && !m.deleted ? chatSafetyFlags(m.body) : null;
                const canUnsend = m.mine && !m.deleted && Date.now() - new Date(m.sentAt).getTime() < UNSEND_WINDOW_MS;
                return (
                  <div key={m.id} className={cn("group flex flex-col", m.mine ? "items-end" : "items-start")}>
                    <div className={cn("flex max-w-full items-center gap-1.5", m.mine ? "flex-row-reverse" : "flex-row")}>
                    <div
                      className={cn(
                        "max-w-[80vw] rounded-2xl px-3.5 py-2 text-[14.5px] leading-relaxed shadow-sm sm:max-w-[28rem]",
                        m.deleted
                          ? "border border-dashed border-rz-border bg-transparent text-rz-muted shadow-none"
                          : m.mine
                            ? "rounded-br-md bg-rz-maroon text-white"
                            : "rounded-bl-md bg-white text-rz-text"
                      )}
                    >
                      {m.deleted ? (
                        <p className="flex items-center gap-1.5 italic">
                          <Ban className="h-3.5 w-3.5" aria-hidden />
                          {m.mine ? "You deleted this message" : "This message was deleted"}
                        </p>
                      ) : (
                        <p className="whitespace-pre-wrap break-words">{m.body}</p>
                      )}
                      <p className={cn("mt-0.5 flex items-center justify-end gap-1 text-[10.5px]", m.mine ? "text-white/75" : "text-rz-muted")}>
                        <time dateTime={m.sentAt}>{timeFmt.format(new Date(m.sentAt))}</time>
                        {m.mine &&
                          !m.deleted &&
                          (m.readAt ? (
                            <CheckCheck className="h-3.5 w-3.5 text-rz-gold-soft" aria-label="Read" />
                          ) : (
                            <Check className="h-3.5 w-3.5" aria-label="Sent" />
                          ))}
                      </p>
                    </div>
                    {canUnsend && confirmUnsend !== m.id && (
                      <button
                        type="button"
                        onClick={() => setConfirmUnsend(m.id)}
                        aria-label="Delete this message for everyone"
                        className="rz-focus flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-rz-muted opacity-0 transition-opacity hover:bg-rz-cream hover:text-rz-danger focus-visible:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-60"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                    </div>
                    {confirmUnsend === m.id && (
                      <div className="mt-1 flex items-center gap-2 text-xs">
                        <span className="text-rz-muted">Delete for everyone?</span>
                        <button type="button" onClick={() => void unsend(m.id)} className="rz-focus font-semibold text-rz-danger hover:underline">
                          Delete
                        </button>
                        <button type="button" onClick={() => { setConfirmUnsend(null); setUnsendError(null); }} className="rz-focus font-semibold text-rz-muted hover:underline">
                          Cancel
                        </button>
                      </div>
                    )}
                    {confirmUnsend === m.id && unsendError && <ActionError error={unsendError} className="mt-1 text-xs text-rz-danger" />}
                    {flags && hasAnyFlag(flags) && <SafetyNote flags={flags} />}
                  </div>
                );
              })}
            </div>
            {otherTyping && (
              <div className="mt-2 flex justify-start" aria-hidden>
                <span className="flex items-center gap-1 rounded-2xl rounded-bl-md bg-white px-3.5 py-3 shadow-sm">
                  {[0, 1, 2].map((i) => (
                    <span key={i} className="h-1.5 w-1.5 animate-bounce rounded-full bg-rz-muted" style={{ animationDelay: `${i * 150}ms` }} />
                  ))}
                </span>
              </div>
            )}
            {loadError && (
              <p role="alert" className="mt-3 text-center text-xs text-rz-danger">
                Couldn&apos;t refresh: {loadError.friendlyMessage}
              </p>
            )}
          </>
        )}
      </div>

      {blocked ? (
        <div className="border-t border-rz-border px-4 py-4 text-center text-sm text-rz-muted">
          You can&apos;t send messages in this conversation. Earlier messages stay visible here.
        </div>
      ) : !canSend ? (
        <div className="border-t border-rz-border p-4">
          <div className="flex flex-col items-start gap-3 rounded-lg border border-rz-gold/40 bg-[#FFF8EA] p-4 sm:flex-row sm:items-center">
            <Crown className="h-6 w-6 shrink-0 text-rz-gold-rich" aria-hidden />
            <div className="flex-1">
              <p className="font-semibold text-rz-navy">Reply to {firstName} with a membership</p>
              <p className="text-sm text-rz-muted">Reading messages is free. Sending messages needs an active membership.</p>
            </div>
            <Link href="/dashboard/membership" className="rz-focus inline-flex h-10 items-center rounded-full bg-rz-maroon px-5 text-sm font-semibold text-white hover:bg-rz-maroon-dark">
              See plans
            </Link>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="border-t border-rz-border bg-white p-3">
          {confirmRisky && (
            <div role="alertdialog" aria-label="Check before sending" className="mb-3 rounded-lg border border-rz-warning/40 bg-rz-warning/5 p-3 text-sm">
              <p className="font-semibold text-rz-navy">
                {confirmRisky.money ? "Your message mentions money or payment details" : "You're sharing your contact details"}
              </p>
              <p className="mt-0.5 text-rz-muted">
                {confirmRisky.money
                  ? "Genuine matches never ask for money. Please don't send or request payments here."
                  : "Share your number or e-mail only once you trust this person."}
              </p>
              <div className="mt-2.5 flex gap-2">
                <Button type="button" size="sm" onClick={() => void send(true)}>
                  Send anyway
                </Button>
                <Button type="button" size="sm" variant="ghost" onClick={() => { setConfirmRisky(null); textarea.current?.focus(); }}>
                  Edit message
                </Button>
              </div>
            </div>
          )}
          <div className="flex items-end gap-2">
            <div ref={emojiRef} className="relative">
              <button
                type="button"
                aria-label="Add emoji"
                aria-expanded={emojiOpen}
                onClick={() => setEmojiOpen((v) => !v)}
                className="rz-focus flex h-11 w-11 items-center justify-center rounded-full text-rz-muted hover:bg-rz-cream hover:text-rz-navy"
              >
                <Smile className="h-5 w-5" />
              </button>
              {emojiOpen && (
                <div role="dialog" aria-label="Emoji" className="absolute bottom-full left-0 z-20 mb-2 grid w-[17rem] grid-cols-8 gap-0.5 rounded-xl border border-rz-border bg-white p-2 shadow-card-sm">
                  {EMOJIS.map((e) => (
                    <button
                      key={e}
                      type="button"
                      onClick={() => insertEmoji(e)}
                      className="rz-focus flex h-8 w-8 items-center justify-center rounded-md text-xl hover:bg-rz-cream"
                      aria-label={`Insert ${e}`}
                    >
                      {e}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <label htmlFor="chat-composer" className="sr-only">
              Message {firstName}
            </label>
            <textarea
              id="chat-composer"
              ref={textarea}
              rows={1}
              placeholder={`Message ${firstName}…`}
              value={draft}
              maxLength={MAX_LENGTH}
              onChange={(e) => {
                setDraft(e.target.value);
                if (confirmRisky) setConfirmRisky(null);
                pingTyping(e.target.value.trim().length > 0);
              }}
              onBlur={() => pingTyping(false)}
              onKeyDown={(e) => {
                // Enter sends; Shift+Enter adds a new line. (IME composition is left alone.)
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  void send();
                }
              }}
              disabled={sending}
              className="rz-focus max-h-[132px] min-h-[44px] flex-1 resize-none rounded-2xl border border-rz-border bg-rz-ivory px-4 py-2.5 text-[15px] leading-snug text-rz-text placeholder:text-rz-muted/70 focus-visible:border-rz-maroon"
            />
            <Button type="submit" size="md" aria-label="Send message" disabled={!draft.trim() || sending} className="!h-11 !w-11 !rounded-full !p-0">
              {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" strokeWidth={2} />}
            </Button>
          </div>
          <div className="mt-1.5 flex items-center justify-between gap-2 px-1 text-[11px] text-rz-muted">
            <span className="hidden sm:inline">Enter to send · Shift + Enter for a new line</span>
            {remaining <= 200 && <span className={cn("ml-auto tabular-nums", remaining <= 20 && "text-rz-danger")}>{remaining} left</span>}
          </div>
          <ActionError error={sendError} className="mt-1 text-xs text-rz-danger" />
        </form>
      )}
    </>
  );
}

export function MessagesView() {
  const chatsQ = useAsync((signal) => api.get<{ chats: ChatSummary[]; canSend?: boolean }>("/chats", { signal }), []);
  const matchesQ = useAsync((signal) => api.get<{ matches: MatchView[] }>("/interactions/matches", { signal }), []);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [opening, setOpening] = useState<string | null>(null);
  const [openError, setOpenError] = useState<ApiError | null>(null);
  const withParam = useSearchParams().get("with");
  const handledWith = useRef<string | null>(null);

  const chats = useMemo(
    () => [...(chatsQ.data?.chats ?? [])].sort((a, b) => new Date(b.lastMessageAt ?? b.createdAt).getTime() - new Date(a.lastMessageAt ?? a.createdAt).getTime()),
    [chatsQ.data]
  );
  const summaries = useProfileSummaries([...chats.map((c) => c.counterpart.profileId), ...(matchesQ.data?.matches ?? []).map((m) => m.counterpart.profileId)]);
  const reloadChats = chatsQ.reload;
  const active = chats.find((c) => c.id === selectedId) ?? null;

  const reloadMatches = matchesQ.reload;
  usePolling(() => {
    reloadChats();
    reloadMatches();
  }, POLL_MS);

  /** Open (or create) the chat with a matched member. */
  const openWith = useCallback(
    async (counterpartUserId: string) => {
      setOpening(counterpartUserId);
      setOpenError(null);
      try {
        const res = await api.post<{ chat: { id: string } }>("/chats", { counterpartUserId });
        reloadChats();
        setSelectedId(res.chat.id);
      } catch (e) {
        setOpenError(toError(e));
      } finally {
        setOpening(null);
      }
    },
    [reloadChats]
  );

  useEffect(() => {
    if (withParam && handledWith.current !== withParam) {
      handledWith.current = withParam;
      void openWith(withParam);
    }
  }, [withParam, openWith]);

  // On wide screens start with the most recent conversation open.
  useEffect(() => {
    if (!selectedId && chats.length > 0 && !withParam && typeof window !== "undefined" && window.matchMedia("(min-width: 1024px)").matches) {
      setSelectedId(chats[0].id);
    }
  }, [chats, selectedId, withParam]);

  const chatUserIds = new Set(chats.map((c) => c.counterpart.userId));
  const waiting = (matchesQ.data?.matches ?? []).filter((m) => !chatUserIds.has(m.counterpart.userId));

  if (chatsQ.data === null && chatsQ.loading) {
    return <div className="h-[420px] animate-pulse rounded-lg bg-rz-border/40" role="status" aria-label="Loading conversations" />;
  }
  if (chatsQ.data === null && chatsQ.error) return <ApiErrorView error={chatsQ.error} onRetry={chatsQ.reload} />;

  if (chats.length === 0 && waiting.length === 0) {
    return (
      <>
        {openError && <ActionError error={openError} className="mb-3 text-sm text-rz-danger" />}
        <EmptyState
          icon={<MessageCircle className="h-6 w-6" strokeWidth={1.6} />}
          title="No conversations yet"
          description="Once you and a member are a mutual match, you can chat here. Chatting needs an active membership."
          action={<Link href="/dashboard/matches" className="rz-focus text-sm font-semibold text-rz-maroon underline underline-offset-2">Find matches</Link>}
        />
      </>
    );
  }

  return (
    <div>
      {openError && (
        <div className="mb-3 rounded-md border border-rz-danger/30 bg-rz-danger/5 px-4 py-3">
          <ActionError error={openError} className="text-sm text-rz-danger" />
        </div>
      )}
      <div className="flex h-[calc(100dvh-260px)] min-h-[420px] overflow-hidden rounded-lg border border-rz-border bg-white lg:h-[calc(100vh-240px)] lg:min-h-[440px]">
        <aside className={cn("w-full shrink-0 flex-col overflow-y-auto border-rz-border lg:flex lg:w-[300px] lg:border-r", active ? "hidden lg:flex" : "flex")}>
          <ul className="divide-y divide-rz-border">
            {chats.map((c) => {
              const s = c.counterpart.profileId ? summaries[c.counterpart.profileId] : undefined;
              const card = s?.state === "ok" ? s.card : undefined;
              const name = card?.displayName ?? c.counterpart.name ?? "Member";
              return (
                <li key={c.id}>
                  <button
                    type="button"
                    onClick={() => setSelectedId(c.id)}
                    aria-current={selectedId === c.id ? "true" : undefined}
                    className={cn("rz-focus flex w-full items-center gap-3 px-4 py-3.5 text-left transition-colors hover:bg-rz-cream/60", selectedId === c.id && "bg-rz-cream/70")}
                  >
                    <Avatar src={card?.photoSrc} alt={name} size="md" fallbackSrc={card ? cardAvatar(card) : undefined} />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center justify-between gap-2">
                        <span className="truncate font-serif text-sm font-semibold text-rz-navy">{name}</span>
                        {c.unreadCount > 0 && (
                          <span className="flex h-5 min-w-[20px] shrink-0 items-center justify-center rounded-full bg-rz-maroon px-1.5 text-[11px] font-bold text-white" aria-label={`${c.unreadCount} unread`}>
                            {c.unreadCount}
                          </span>
                        )}
                      </span>
                      <span className="mt-0.5 flex items-baseline justify-between gap-2">
                        <span className={cn("min-w-0 truncate text-[13px]", c.unreadCount > 0 ? "font-semibold text-rz-text" : "text-rz-muted")}>
                          {c.blocked ? "Blocked" : c.lastMessage ? `${c.lastMessage.mine ? "You: " : ""}${c.lastMessage.preview}` : "Say hello 👋"}
                        </span>
                        {c.lastMessageAt && <span className="shrink-0 text-[11px] text-rz-muted">{timeAgo(c.lastMessageAt)}</span>}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          {waiting.length > 0 && (
            <div className="border-t border-rz-border">
              <p className="px-4 pb-1 pt-3 text-[11px] font-bold uppercase tracking-wider text-rz-muted">Matched, no chat yet</p>
              <ul className="divide-y divide-rz-border">
                {waiting.map((m) => {
                  const s = m.counterpart.profileId ? summaries[m.counterpart.profileId] : undefined;
                  const card = s?.state === "ok" ? s.card : undefined;
                  const name = card?.displayName ?? m.counterpart.name ?? "Member";
                  return (
                    <li key={m.id} className="flex items-center gap-3 px-4 py-3">
                      <Avatar src={card?.photoSrc} alt={name} size="md" fallbackSrc={card ? cardAvatar(card) : undefined} />
                      <span className="min-w-0 flex-1 truncate font-serif text-sm font-semibold text-rz-navy">{name}</span>
                      <Button type="button" size="sm" variant="outline" disabled={opening === m.counterpart.userId} onClick={() => void openWith(m.counterpart.userId)}>
                        {opening === m.counterpart.userId ? "Opening…" : "Chat"}
                      </Button>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </aside>

        <section className={cn("min-w-0 flex-1 flex-col", active ? "flex" : "hidden lg:flex")}>
          {active ? (
            <Thread
              key={active.id}
              chat={active}
              canSend={chatsQ.data?.canSend !== false}
              summary={active.counterpart.profileId ? summaries[active.counterpart.profileId] : undefined}
              onBack={() => setSelectedId(null)}
              onChatsChanged={reloadChats}
            />
          ) : (
            <div className="flex flex-1 items-center justify-center p-6 text-center text-sm text-rz-muted">Select a conversation to view messages.</div>
          )}
        </section>
      </div>
    </div>
  );
}
