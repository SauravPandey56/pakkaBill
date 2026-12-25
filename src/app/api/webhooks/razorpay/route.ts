import type { NextRequest } from "next/server";
import { errorResponse, ok, readBody } from "@/lib/http";
import { handleRazorpayWebhook } from "@/modules/payment/webhook";

/** Server-to-server. The HMAC signature is the authentication, so the browser origin check does not apply. */
export async function POST(request: NextRequest): Promise<Response> {
  try {
    const body = await readBody(request, 256 * 1024);
    const outcome = await handleRazorpayWebhook(body, request.headers.get("x-razorpay-signature"), request.headers.get("x-razorpay-event-id"));
    return ok({ outcome });
  } catch (error) {
    return errorResponse(error);
  }
}
