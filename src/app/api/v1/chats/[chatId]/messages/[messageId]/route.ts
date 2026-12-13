import { withErrorHandling } from "@/server/middleware/error-handler";
import { unsendMessageHandler } from "@/server/modules/chat/chat.controller";

export const dynamic = "force-dynamic";

export const DELETE = withErrorHandling((req, ctx) => unsendMessageHandler(req, ctx.params as { chatId: string; messageId: string }));
