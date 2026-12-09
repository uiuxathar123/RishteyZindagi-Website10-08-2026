"use client";

/**
 * Lets a member choose where their one-time code goes: E-mail or WhatsApp.
 * Which channels exist comes from GET /auth/otp-channels (only the ones the
 * server can actually deliver right now). With fewer than two channels the
 * picker renders nothing and the server default is used. The last choice is
 * remembered on this browser only (a convenience, never relied on).
 */
import { api } from "@/lib/api/client";
import type { MemberOtpChannel, OtpChannelsResponse } from "@/lib/api/types";
import { cn } from "@/lib/utils";
import { Mail, MessageCircle } from "lucide-react";
import { useEffect, useState } from "react";

const STORE_KEY = "rz_otp_channel";

function readStored(): MemberOtpChannel | null {
  try {
    const v = window.localStorage.getItem(STORE_KEY);
    return v === "EMAIL" || v === "WHATSAPP" ? v : null;
  } catch {
    return null;
  }
}

function store(v: MemberOtpChannel) {
  try {
    window.localStorage.setItem(STORE_KEY, v);
  } catch {
    /* private mode etc. — not important */
  }
}

let cache: Promise<OtpChannelsResponse> | null = null;
function loadChannels(): Promise<OtpChannelsResponse> {
  if (!cache) {
    cache = api.get<OtpChannelsResponse>("/auth/otp-channels").catch(() => {
      cache = null;
      return { channels: [], defaultChannel: null, codeLength: 6 };
    });
  }
  return cache;
}

/** Available channels + the member's current choice. `channel` is undefined while loading or when there is no choice to make. */
export function useOtpChannel() {
  const [channels, setChannels] = useState<MemberOtpChannel[]>([]);
  const [codeLength, setCodeLength] = useState(6);
  const [channel, setChannelState] = useState<MemberOtpChannel | undefined>(undefined);

  useEffect(() => {
    let alive = true;
    loadChannels().then((r) => {
      if (!alive) return;
      setChannels(r.channels);
      if (r.codeLength && r.codeLength >= 4 && r.codeLength <= 10) setCodeLength(r.codeLength);
      const stored = readStored();
      setChannelState(stored && r.channels.includes(stored) ? stored : (r.defaultChannel ?? undefined));
    });
    return () => {
      alive = false;
    };
  }, []);

  const setChannel = (v: MemberOtpChannel) => {
    setChannelState(v);
    store(v);
  };
  return { channels, channel, setChannel, canChoose: channels.length > 1, codeLength };
}

export const CHANNEL_LABEL: Record<MemberOtpChannel, string> = { EMAIL: "E-mail", WHATSAPP: "WhatsApp" };

export function OtpChannelPicker({
  channels,
  value,
  onChange,
  emailHint,
  whatsappHint,
}: {
  channels: MemberOtpChannel[];
  value: MemberOtpChannel | undefined;
  onChange: (v: MemberOtpChannel) => void;
  /** Small line under each option, e.g. the address the code will go to. */
  emailHint?: string;
  whatsappHint?: string;
}) {
  if (channels.length < 2) return null;
  const opts: { key: MemberOtpChannel; icon: typeof Mail; hint: string }[] = [
    { key: "WHATSAPP", icon: MessageCircle, hint: whatsappHint || "Code on your WhatsApp" },
    { key: "EMAIL", icon: Mail, hint: emailHint || "Code in your inbox" },
  ];
  return (
    <fieldset>
      <legend className="mb-1.5 block text-sm font-semibold text-rz-navy">Get your verification code on</legend>
      <div role="radiogroup" aria-label="Where to send your verification code" className="grid grid-cols-2 gap-2">
        {opts.map(({ key, icon: Icon, hint }) => {
          const active = value === key;
          return (
            <button
              key={key}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => onChange(key)}
              className={cn(
                "rz-focus flex items-start gap-2.5 rounded-lg border px-3 py-2.5 text-left transition-colors",
                active ? "border-rz-maroon bg-rz-maroon/5 ring-1 ring-rz-maroon" : "border-rz-border bg-white hover:border-rz-maroon/50"
              )}
            >
              <span
                className={cn(
                  "mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full",
                  key === "WHATSAPP" ? "bg-[#25D366]/15 text-[#128C4A]" : "bg-rz-info/10 text-rz-info"
                )}
                aria-hidden
              >
                <Icon className="h-4 w-4" />
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-semibold text-rz-navy">{CHANNEL_LABEL[key]}</span>
                <span className="block truncate text-[11.5px] text-rz-muted">{hint}</span>
              </span>
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}
