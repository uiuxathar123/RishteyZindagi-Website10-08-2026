import { withErrorHandling } from "@/server/middleware/error-handler";
import { otpChannelsHandler } from "@/server/modules/auth/auth.controller";

export const dynamic = "force-dynamic";

export const GET = withErrorHandling((req) => otpChannelsHandler(req));
