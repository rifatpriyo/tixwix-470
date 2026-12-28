import { body, endpoint, json, mutationGuard } from "@/controllers/http";
import { appOrigin, supabaseConfigured } from "@/lib/config";
import { AppError } from "@/lib/errors";
import { returnPath } from "@/lib/return-path";
import { serverClient } from "@/lib/supabase/server";
import {
  codeSchema,
  confirmSchema,
  loginSchema,
  passwordSchema,
  registerSchema,
} from "@/lib/validation";
import { AuthService } from "@/services/auth";

/** Sends a signed-in person to the page they came from, if it is one of ours. */
const onward = <T extends { authenticated: boolean }>(
  result: T,
  next: string | undefined,
) => {
  const path = result.authenticated ? returnPath(next) : null;
  return path ? { ...result, redirect: path } : result;
};

async function service() {
  if (!supabaseConfigured())
    throw new AppError(
      503,
      "Account services are not configured yet. Please try again after setup.",
      "SETUP_REQUIRED",
    );
  return new AuthService(await serverClient());
}

export function authController(
  request: Request,
  action:
    | "register"
    | "login"
    | "logout"
    | "confirm"
    | "code"
    | "password"
    | "password-code",
) {
  return endpoint(async () => {
    mutationGuard(request, false);
    if (action === "confirm") {
      const { next, ...input } = confirmSchema.parse(await body(request));
      return json(onward(await (await service()).confirm(input), next));
    }
    if (action === "password") {
      const { next, ...input } = passwordSchema.parse(await body(request));
      return json(onward(await (await service()).changePassword(input), next));
    }
    if (action === "password-code") {
      const input = codeSchema.parse(await body(request));
      return json(await (await service()).sendPasswordCode(input));
    }
    if (action === "code") {
      const input = codeSchema.parse(await body(request));
      return json(await (await service()).sendCode(input));
    }
    const { next, ...input } =
      action === "register"
        ? registerSchema.parse(await body(request))
        : action === "login"
          ? loginSchema.parse(await body(request))
          : {};
    const auth = await service();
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
