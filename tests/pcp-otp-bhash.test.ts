/**
 * Member-chosen OTP channel (E-mail or WhatsApp) + the BhashSMS WhatsApp adapter,
 * against a local contract mock of bhashsms.com and a local SMTP server.
 */
import { vi, describe, it, expect, beforeAll, afterAll, beforeEach, afterEach } from "vitest";

vi.hoisted(() => {
  process.env.WHATSAPP_OTP_VENDOR = "bhashsms";
  process.env.BHASHSMS_USER = "rz_user";
  process.env.BHASHSMS_PASS = "bhash-secret-pass-987";
  process.env.BHASHSMS_SENDER = "BUZWAP";
  process.env.BHASHSMS_OTP_TEMPLATE = "otp_service";
  process.env.BHASHSMS_API_BASE = "http://127.0.0.1:45878/api";
  process.env.SMTP_HOST = "127.0.0.1";
  process.env.SMTP_PORT = "45879";
  process.env.SMTP_USER = "smtp-user";
  process.env.SMTP_PASS = "smtp-pass-secret-xyz";
  process.env.EMAIL_FROM = "RishteyZindagi <no-reply@rishteyzindagi.test>";
});

import http from "node:http";
import { eq } from "drizzle-orm";
import { db } from "@/server/db/client";
import { otpConfigs } from "@/server/db/schema";
import { __resetRateLimitsForTests } from "@/server/middleware/rate-limit";
import { __resetMailerForTests } from "@/server/lib/mailer";
import { resetTransactionalTables, resetAdminUsers, resetOtpConfigForTests } from "./helpers/reset-db";
import { createVerifiedMember, req } from "./helpers/profile-fixtures";
import { resetPcpTables } from "./helpers/pcp";
import { codeFromMail, startMockSmtp, type MockSmtp } from "./helpers/mock-otp";

import { GET as otpChannels } from "@/app/api/v1/auth/otp-channels/route";
import { POST as register } from "@/app/api/v1/auth/register/route";
import { POST as verifySignupOtp } from "@/app/api/v1/auth/verify-signup-otp/route";
import { POST as resendOtp } from "@/app/api/v1/auth/resend-otp/route";
import { POST as requestLoginOtp } from "@/app/api/v1/auth/request-login-otp/route";
import { POST as verifyLoginOtp } from "@/app/api/v1/auth/verify-login-otp/route";
import { POST as forgotPassword } from "@/app/api/v1/auth/forgot-password/route";

const PASS = "bhash-secret-pass-987";
const calls: URLSearchParams[] = [];
let reply = "S.976410";
let server: http.Server;
let smtp: MockSmtp;

beforeAll(async () => {
  server = http.createServer((rq, rs) => {
    const u = new URL(rq.url ?? "/", "http://x");
    if (u.pathname === "/api/sendmsgutil.php") calls.push(u.searchParams);
    rs.writeHead(200, { "Content-Type": "text/plain" });
    rs.end(reply);
  });
  await new Promise<void>((r) => server.listen(45878, "127.0.0.1", () => r()));
  smtp = await startMockSmtp({ user: "smtp-user", pass: "smtp-pass-secret-xyz" }, 45879);
});
afterAll(async () => {
  __resetMailerForTests();
  await new Promise<void>((r) => server.close(() => r()));
  await smtp.close();
});
beforeEach(async () => {
  await resetTransactionalTables();
  await resetAdminUsers();
  await resetOtpConfigForTests();
  await resetPcpTables();
  __resetRateLimitsForTests();
  __resetMailerForTests();
  calls.length = 0;
  reply = "S.976410";
  smtp.mails.length = 0;
  smtp.rejectNext = false;
});
afterEach(() => vi.restoreAllMocks());

const realDelivery = (active: "EMAIL" | "WHATSAPP" = "EMAIL") =>
  db.update(otpConfigs).set({ devMode: false, activeMethod: active, resendCooldownSeconds: 0 }).where(eq(otpConfigs.id, 1));
let n = 0;
const newSignup = (channel?: string) => {
  n += 1;
  return { name: "Bhash Tester", email: `bh-${n}-${Date.now()}@example.com`, mobileNumber: `6${String(n).padStart(9, "0")}`, ...(channel ? { channel } : {}) };
};
const get = () => otpChannels(new Request("http://localhost/api/v1/auth/otp-channels") as never);
const verify = (identifier: string, code: string) => verifySignupOtp(req("http://localhost/api/v1/auth/verify-signup-otp", { identifier, code }));

describe("member-chosen OTP channel", () => {
  it("[ch-list] lists E-mail and WhatsApp when both are configured; default = the admin's active one", async () => {
    await realDelivery("WHATSAPP");
    const body = (await (await get()).json()).data;
    expect(body).toEqual({ channels: ["EMAIL", "WHATSAPP"], defaultChannel: "WHATSAPP" });
    expect(JSON.stringify(body)).not.toContain(PASS);
  });

  it("[ch-signup-whatsapp] sign-up with channel WHATSAPP goes through BhashSMS auth template; code verifies", async () => {
    await realDelivery("EMAIL");
    const s = newSignup("WHATSAPP");
    const res = await register(req("http://localhost/api/v1/auth/register", s));
    const out = await res.json();
    expect(res.status).toBeLessThan(300);
    expect(out.data.channel).toBe("WHATSAPP");
    expect(out.data.identifier).toBe(`+91${s.mobileNumber}`);
    expect(calls).toHaveLength(1);
    const q = calls[0];
    expect(Object.fromEntries(q)).toMatchObject({ user: "rz_user", pass: PASS, sender: "BUZWAP", phone: s.mobileNumber, text: "otp_service", priority: "wa", stype: "auth" });
    const code = q.get("Params")!;
    expect(code).toMatch(/^\d{6}$/);
    expect(smtp.mails).toHaveLength(0);
    expect(JSON.stringify(out)).not.toContain(PASS);
    expect((await verify(out.data.identifier, code)).status).toBe(200);
  });

  it("[ch-signup-email] sign-up with channel EMAIL e-mails the code even when WhatsApp is the admin default", async () => {
    await realDelivery("WHATSAPP");
    const s = newSignup("EMAIL");
    const out = await (await register(req("http://localhost/api/v1/auth/register", s))).json();
    expect(out.data.channel).toBe("EMAIL");
    expect(calls).toHaveLength(0);
    expect(smtp.mails).toHaveLength(1);
    expect((await verify(out.data.identifier, codeFromMail(smtp.mails[0].text))).status).toBe(200);
  });

  it("[ch-login-switch] login code on WhatsApp, then 'get it by e-mail instead' → the e-mailed code logs in", async () => {
    const member = await createVerifiedMember("bh-login");
    await realDelivery("EMAIL");
    const r1 = await requestLoginOtp(req("http://localhost/api/v1/auth/request-login-otp", { email: member.email, channel: "WHATSAPP" }));
    expect((await r1.json()).data.channel).toBe("WHATSAPP");
    expect(calls).toHaveLength(1);
    expect(calls[0].get("phone")).toMatch(/^[6-9]\d{9}$/);
    const r2 = await resendOtp(req("http://localhost/api/v1/auth/resend-otp", { identifier: member.email, purpose: "LOGIN", channel: "EMAIL" }));
    expect((await r2.json()).data.channel).toBe("EMAIL");
    expect(smtp.mails).toHaveLength(1);
    const ok = await verifyLoginOtp(req("http://localhost/api/v1/auth/verify-login-otp", { email: member.email, code: codeFromMail(smtp.mails[0].text) }, { deviceId: member.deviceId }));
    expect(ok.status).toBe(200);
  });

  it("[ch-no-enumeration] an unknown e-mail gets the same answer for the chosen channel and nothing is sent", async () => {
    await realDelivery("EMAIL");
    for (const ch of ["WHATSAPP", "EMAIL"]) {
      const a = await (await requestLoginOtp(req("http://localhost/api/v1/auth/request-login-otp", { email: `nobody-${ch}@example.com`, channel: ch }))).json();
      const b = await (await forgotPassword(req("http://localhost/api/v1/auth/forgot-password", { email: `nobody2-${ch}@example.com`, channel: ch }))).json();
      expect(a.data.channel).toBe(ch);
      expect(b.data.channel).toBe(ch);
    }
    expect(calls).toHaveLength(0);
    expect(smtp.mails).toHaveLength(0);
  });

  it("[ch-bhash-reject] BhashSMS refuses → the same code is e-mailed; password never logged", async () => {
    await realDelivery("EMAIL");
    const logs: string[] = [];
    vi.spyOn(console, "log").mockImplementation((...a) => void logs.push(a.join(" ")));
    vi.spyOn(console, "error").mockImplementation((...a) => void logs.push(a.join(" ")));
    reply = "Invalid User or Password";
    const s = newSignup("WHATSAPP");
    const out = await (await register(req("http://localhost/api/v1/auth/register", s))).json();
    expect(calls).toHaveLength(1);
    expect(smtp.mails).toHaveLength(1);
    expect((await verify(out.data.identifier, codeFromMail(smtp.mails[0].text))).status).toBe(200);
    expect(logs.join("\n")).not.toContain(PASS);
  });

  it("[ch-invalid] an unknown channel value is rejected (400)", async () => {
    await realDelivery("EMAIL");
    const res = await register(req("http://localhost/api/v1/auth/register", { ...newSignup(), channel: "SMS" }));
    expect(res.status).toBe(400);
  });
});
