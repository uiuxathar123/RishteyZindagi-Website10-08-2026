import { withErrorHandling } from "@/server/middleware/error-handler";
import { reportConversationHandler } from "@/server/modules/reports/reports.controller";

export const dynamic = "force-dynamic";

export const GET = withErrorHandling((req, ctx) => reportConversationHandler(req, ctx.params as { reportId: string }));
