import { withErrorHandling } from "@/server/middleware/error-handler";
import { typingHandler } from "@/server/modules/chat/chat.controller";

export const dynamic = "force-dynamic";

export const POST = withErrorHandling((req, ctx) => typingHandler(req, ctx.params as { chatId: string }));
