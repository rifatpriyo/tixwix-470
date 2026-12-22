import { body, endpoint, json, mutationGuard } from "@/controllers/http";
import { appOrigin, supabaseConfigured } from "@/lib/config";
import { AppError } from "@/lib/errors";
import { returnPath } from "@/lib/return-path";
import { serverClient } from "@/lib/supabase/server";
import { loginSchema, registerSchema } from "@/lib/validation";
import { AuthService } from "@/services/auth";

/** Sends a signed-in person to the page they came from, if it is one of ours. */
const onward = <T extends { authenticated: boolean }>(
  result: T,
  next: string | undefined,
) => {
  const path = result.authenticated ? returnPath(next) : null;
  return path ? { ...result, redirect: path } : result;
};

export function authController(
  request: Request,
  action: "register" | "login" | "logout",
) {
  return endpoint(async () => {
    mutationGuard(request, false);
    const { next, ...input } =
      action === "register"
        ? registerSchema.parse(await body(request))
        : action === "login"
          ? loginSchema.parse(await body(request))
          : {};
    if (!supabaseConfigured())
      throw new AppError(
        503,
        "Account services are not configured yet. Please try again after setup.",
        "SETUP_REQUIRED",
      );
    const auth = new AuthService(await serverClient());
    if (action === "register")
      return json(
        onward(
          await auth.register(
            input as ReturnType<typeof registerSchema.parse>,
            appOrigin(request.url),
          ),
          next,
        ),
        201,
      );
    if (action === "login")
      return json(
        onward(
          await auth.login(input as ReturnType<typeof loginSchema.parse>),
          next,
        ),
      );
    return json(await auth.logout());
  });
}
