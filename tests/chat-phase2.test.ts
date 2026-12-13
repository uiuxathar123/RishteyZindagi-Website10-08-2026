/**
 * Chat phase 2: typing indicator pings, unsend ("delete for everyone" within 15 minutes, text never served to members
 * afterwards), and the moderator's audited view of the chat behind a report.
 */
import { describe, it, expect, beforeEach } from "vitest";
import { and, eq } from "drizzle-orm";
import { db } from "@/server/db/client";
import { auditLogs, chatParticipants, messages, reportCategories } from "@/server/db/schema";
import { POST as sendInterest } from "@/app/api/v1/interactions/interests/route";
import { PATCH as respondInterest } from "@/app/api/v1/interactions/interests/[interestId]/route";
import { POST as openChat, GET as listMyChats } from "@/app/api/v1/chats/route";
import { GET as listMessages, POST as sendMessage } from "@/app/api/v1/chats/[chatId]/messages/route";
import { DELETE as unsend } from "@/app/api/v1/chats/[chatId]/messages/[messageId]/route";
import { POST as typing } from "@/app/api/v1/chats/[chatId]/typing/route";
import { POST as fileReport } from "@/app/api/v1/reports/route";
import { GET as reportConversation } from "@/app/api/v1/admin/reports/[reportId]/conversation/route";
import { __resetRateLimitsForTests } from "@/server/middleware/rate-limit";
import { resetTransactionalTables, resetAdminUsers, resetOtpConfigForTests, resetMatchingWeightsForTests, activateMembershipForTests } from "./helpers/reset-db";
import { req, resolveReferenceIds, buildReadyProfile, type ReferenceIds } from "./helpers/profile-fixtures";
import { createAdmin, jreq, resetPcpTables } from "./helpers/pcp";
import { counterpartTyping } from "@/server/modules/chat/chat.repository";

const post = (url: string, body: unknown, token: string, method = "POST") => req(url, body, { token, method });

async function pair(refs: ReferenceIds, prefix: string) {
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
const say = async (chatId: string, token: string, body: string) =>
  (await (await sendMessage(post(`http://localhost/api/v1/chats/${chatId}/messages`, { body }, token), { params: { chatId } })).json()).data.message;

describe("chat phase 2", () => {
  let refs: ReferenceIds;
  beforeEach(async () => {
    await resetTransactionalTables();
    await resetAdminUsers();
    await resetOtpConfigForTests();
    await resetMatchingWeightsForTests();
    await resetPcpTables();
    __resetRateLimitsForTests();
    refs = await resolveReferenceIds();
  });

  it("[chat-typing] a typing ping is visible to the other member only, cleared by sending or typing:false; strangers are refused", async () => {
    const { a, b, chatId } = await pair(refs, "ty");
    const ping = (token: string, t: boolean) => typing(post(`http://localhost/api/v1/chats/${chatId}/typing`, { typing: t }, token), { params: { chatId } });
    expect((await ping(a.member.sessionToken, true)).status).toBe(200);
    expect(await counterpartTyping(chatId, b.member.userId)).toBe(true);
    expect(await counterpartTyping(chatId, a.member.userId)).toBe(false);
    await say(chatId, a.member.sessionToken, "hi");
    expect(await counterpartTyping(chatId, b.member.userId)).toBe(false);
    await ping(a.member.sessionToken, true);
    await ping(a.member.sessionToken, false);
    expect(await counterpartTyping(chatId, b.member.userId)).toBe(false);
    const stranger = await buildReadyProfile("ty-c", refs, { gender: "MALE" });
    expect((await ping(stranger.member.sessionToken, true)).status).toBe(403);
  });

  it("[chat-unsend] sender deletes within 15 minutes; text disappears for both; others/late are refused; preview says deleted", async () => {
    const { a, b, chatId } = await pair(refs, "us");
    const m = await say(chatId, a.member.sessionToken, "oops wrong chat");
    const del = (token: string, id: string) => unsend(req(`http://localhost/api/v1/chats/${chatId}/messages/${id}`, undefined, { token, method: "DELETE" }), { params: { chatId, messageId: id } });

    expect((await del(b.member.sessionToken, m.id)).status).toBe(404); // not the sender
    const ok = await del(a.member.sessionToken, m.id);
    expect(ok.status).toBe(200);
    expect((await ok.json()).data.message).toMatchObject({ deleted: true, body: "" });

    const forB = await (await listMessages(req(`http://localhost/api/v1/chats/${chatId}/messages`, undefined, { token: b.member.sessionToken, method: "GET" }), { params: { chatId } })).json();
    expect(forB.data.items[0]).toMatchObject({ deleted: true, body: "" });
    expect(JSON.stringify(forB)).not.toContain("oops");
    const list = await (await listMyChats(req("http://localhost/api/v1/chats", undefined, { token: b.member.sessionToken, method: "GET" }))).json();
    expect(list.data.chats[0].lastMessage.preview).toBe("Message deleted");
    // kept for moderation
    expect((await db.select().from(messages).where(eq(messages.id, m.id)))[0].body).toBe("oops wrong chat");

    const old = await say(chatId, a.member.sessionToken, "old one");
    await db.update(messages).set({ sentAt: new Date(Date.now() - 16 * 60_000) }).where(eq(messages.id, old.id));
    expect((await del(a.member.sessionToken, old.id)).status).toBe(400);
  });

  it("[report-conversation] moderator with reports.resolve reads the chat behind a report (incl. unsent text), audited; members refused", async () => {
    const { a, b, chatId } = await pair(refs, "rc");
    await say(chatId, a.member.sessionToken, "hello");
    const bad = await say(chatId, a.member.sessionToken, "send me money on paytm");
    await unsend(req(`http://localhost/api/v1/chats/${chatId}/messages/${bad.id}`, undefined, { token: a.member.sessionToken, method: "DELETE" }), { params: { chatId, messageId: bad.id } });
    const [category] = await db.select().from(reportCategories).limit(1);
    const report = (await (await fileReport(post("http://localhost/api/v1/reports", { reportedUserId: a.member.userId, categoryId: category.id }, b.member.sessionToken))).json()).data.report;

    const staff = await createAdmin("STAFF_ADMIN");
    const view = (token: string) => reportConversation(jreq(`http://localhost/api/v1/admin/reports/${report.id}/conversation`, { token }), { params: { reportId: report.id } });
    const res = await view(staff.token);
    expect(res.status).toBe(200);
    const d = (await res.json()).data;
    expect(d.chatId).toBe(chatId);
    expect(d.messages.map((m: { from: string; body: string }) => [m.from, m.body])).toEqual([
      ["REPORTED", "hello"],
      ["REPORTED", "send me money on paytm"],
    ]);
    expect(d.messages[1].deletedAt).not.toBeNull();
    expect(await db.select().from(auditLogs).where(and(eq(auditLogs.action, "report.conversation_viewed"), eq(auditLogs.entityId, report.id)))).toHaveLength(1);
    expect([401, 403]).toContain((await view(b.member.sessionToken)).status);
    void chatParticipants;
  });
});
