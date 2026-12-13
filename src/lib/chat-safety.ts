/**
 * Spots the things matrimony scams usually start with, so the chat can warn people BEFORE harm:
 * sharing a phone number / e-mail early, links to other sites, and any mention of money transfers.
 * Detection only — nothing is blocked or changed; members stay in control of what they share.
 */
export interface ChatSafetyFlags {
  contact: boolean;
  link: boolean;
  money: boolean;
}

const PHONE = /(?:\+?\d[\s\-.()]*){10,}/;
const EMAIL = /[^\s@]+@[^\s@]+\.[a-z]{2,}/i;
const LINK = /\b(?:https?:\/\/|www\.)\S+|\b[a-z0-9-]{2,}\.(?:com|in|net|org|me|co|io|info|link|xyz|app|site|online|ly)\b/i;
const MONEY =
  /\b(?:upi|paytm|g\s?pay|google\s?pay|phone\s?pe|bhim|ifsc|bank\s+(?:account|details|transfer)|send\s+(?:me\s+)?money|transfer\s+(?:money|amount|rs|₹)|loan|western\s+union|gift\s+card|crypto|bitcoin|customs\s+(?:fee|duty|charges)|(?:paise|paisa|rupay|rupees)\s+(?:bhej|chahiye|do|de\s?do))\b/i;

export function chatSafetyFlags(text: string): ChatSafetyFlags {
  const t = text ?? "";
  return { contact: PHONE.test(t) || EMAIL.test(t), link: LINK.test(t), money: MONEY.test(t) };
}

export function hasAnyFlag(f: ChatSafetyFlags): boolean {
  return f.contact || f.link || f.money;
}
