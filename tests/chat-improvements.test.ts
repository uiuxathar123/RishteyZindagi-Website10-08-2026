/**
 * Chat improvements: conversation-list preview, canSend / blocked flags, the delayed offline e-mail nudge
 * (who wrote, never the text; skipped when already read; once per chat per window), and the chat-safety detector.
 */
import { vi, describe, it, expect, beforeEach } from "vitest";

vi.hoisted(() => {
  process.env.CHAT_EMAIL_NUDGE_DELAY_MS = "300";
});

import { and, eq } from "drizzle-orm";
import { db } from "@/server/db/client";
import { notifications } from "@/server/db/schema";
import { POST as sendInterest } from "@/app/api/v1/interactions/interests/route";
import { PATCH as respondInterest } from "@/app/api/v1/interactions/interests/[interestId]/route";
import { POST as blockUser } from "@/app/api/v1/interactions/blocks/route";
import { POST as openChat, GET as listMyChats } from "@/app/api/v1/chats/route";
import { POST as sendMessage } from "@/app/api/v1/chats/[chatId]/messages/route";
import { POST as markChatRead } from "@/app/api/v1/chats/[chatId]/read/route";
import { __resetRateLimitsForTests } from "@/server/middleware/rate-limit";
import { resetTransactionalTables, resetAdminUsers, resetOtpConfigForTests, resetMatchingWeightsForTests, activateMembershipForTests } from "./helpers/reset-db";
import { req, resolveReferenceIds, buildReadyProfile, type ReferenceIds } from "./helpers/profile-fixtures";
import { chatSafetyFlags } from "@/lib/chat-safety";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const post = (url: string, body: unknown, token: string, method = "POST") => req(url, body, { token, method });

async function matchedPairWithChat(refs: ReferenceIds, prefix: string) {
  const a = await buildReadyProfile(`${prefix}-a`, refs, { gender: "FEMALE" });
  const b = await buildReadyProfile(`${prefix}-b`, refs, { gender: "MALE" });
  await activateMembershipForTests(a.member.userId);
  const s = await (await sendInterest(post("http://localhost/api/v1/interactions/interests", { toUserId: b.member.userId }, a.member.sessionToken))).json();
  await respondInterest(post(`http://localhost/api/v1/interactions/interests/${s.data.interest.id}`, { status: "ACCEPTED" }, b.member.sessionToken, "PATCH"), {
    params: { interestId: s.data.interest.id },
  });
  const chat = (await (await openChat(post("http://localhost/api/v1/chats", { counterpartUserId: b.member.userId }, a.member.sessionToken))).json()).data.chat;
  return { a, b, chatId: chat.id as string };
}
const say = (chatId: string, token: string, body: string) => sendMessage(post(`http://localhost/api/v1/chats/${chatId}/messages`, { body }, token), { params: { chatId } });
const list = async (token: string) => (await (await listMyChats(req("http://localhost/api/v1/chats", undefined, { token, method: "GET" }))).json()).data;
const emailNudges = (userId: string) => db.select().from(notifications).where(and(eq(notifications.userId, userId), eq(notifications.channel, "EMAIL")));

describe("chat improvements", () => {
  let refs: ReferenceIds;
  beforeEach(async () => {
    await resetTransactionalTables();
    await resetAdminUsers();
    await resetOtpConfigForTests();
    await resetMatchingWeightsForTests();
    __resetRateLimitsForTests();
    refs = await resolveReferenceIds();
  });

  it("[chat-list-preview] list shows the newest message preview, who sent it, canSend and blocked", async () => {
    const { a, b, chatId } = await matchedPairWithChat(refs, "cl-prev");
    await say(chatId, a.member.sessionToken, "Hello   there,\nnice to meet you");
    const forA = await list(a.member.sessionToken);
    expect(forA.canSend).toBe(true);
    expect(forA.chats[0].lastMessage).toEqual({ preview: "Hello there, nice to meet you", mine: true });
    expect(forA.chats[0].blocked).toBe(false);
    const forB = await list(b.member.sessionToken);
    expect(forB.canSend).toBe(false); // b has no membership: reading is free, replying is not
    expect(forB.chats[0].lastMessage.mine).toBe(false);
    await blockUser(post("http://localhost/api/v1/interactions/blocks", { targetUserId: a.member.userId }, b.member.sessionToken));
    expect((await list(a.member.sessionToken)).chats[0].blocked).toBe(true);
  });

  it("[chat-offline-nudge] unread after the delay → one e-mail naming the sender, without the text; read in time → none", async () => {
    const { a, b, chatId } = await matchedPairWithChat(refs, "cl-nudge");
    await say(chatId, a.member.sessionToken, "secret words only for b");
    await say(chatId, a.member.sessionToken, "second message");
    await sleep(900);
    const rows = await emailNudges(b.member.userId);
    expect(rows).toHaveLength(1); // two unread messages, one nudge per window
    expect(rows[0].title).toMatch(/sent you a message/);
    expect(rows[0].body).not.toContain("secret words");
    expect(rows[0].body).toContain("/dashboard/messages");

    // a read message never triggers a nudge
    const { a: a2, b: b2, chatId: chat2 } = await matchedPairWithChat(refs, "cl-nudge2");
    await say(chat2, a2.member.sessionToken, "hi");
    await markChatRead(post(`http://localhost/api/v1/chats/${chat2}/read`, {}, b2.member.sessionToken), { params: { chatId: chat2 } });
    await sleep(900);
    expect(await emailNudges(b2.member.userId)).toHaveLength(0);
  });
});

describe("chat safety detector", () => {
  it("[chat-safety-flags] spots numbers, e-mails, links and money talk; leaves ordinary text alone", () => {
    expect(chatSafetyFlags("my number is 98765 43210")).toMatchObject({ contact: true });
    expect(chatSafetyFlags("+91-98765-43210")).toMatchObject({ contact: true });
    expect(chatSafetyFlags("mail me at abc.def@gmail.com")).toMatchObject({ contact: true });
    expect(chatSafetyFlags("see www.example.com")).toMatchObject({ link: true });
    expect(chatSafetyFlags("please send money on paytm")).toMatchObject({ money: true });
    expect(chatSafetyFlags("mujhe paise bhej do")).toMatchObject({ money: true });
    expect(chatSafetyFlags("I was born in 1994 and work in Pune. Family of 5.")).toEqual({ contact: false, link: false, money: false });
  });
});
