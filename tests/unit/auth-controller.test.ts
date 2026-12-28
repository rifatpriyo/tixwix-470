import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const auth = vi.hoisted(() => ({
  signUp: vi.fn(),
  signInWithPassword: vi.fn(),
}));
vi.mock("@/lib/supabase/server", () => ({
  serverClient: async () => ({ auth }),
}));
import { authController } from "@/controllers/auth";
import { codeSchema } from "@/lib/validation";

const origin = "https://tixwix.example";
const account = { email: "person@example.com", password: "a long password" };
const send = (action: "login" | "register", data: unknown) =>
  authController(
    new Request(`${origin}/api/auth/${action}`, {
      method: "POST",
      headers: { "content-type": "application/json", origin },
      body: JSON.stringify(data),
    }),
    action,
  );
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://test.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "test-public-key");
  vi.stubEnv("APP_URL", origin);
  auth.signInWithPassword.mockResolvedValue({ error: null });
});
afterEach(() => vi.unstubAllEnvs());

describe("Signing in from another page (mocked Auth provider)", () => {
  const next = "/events/a?session=1#tickets";
  it("answers with the page the person came from, and tells Auth nothing about it", async () => {
    const response = await send("login", { ...account, next });
    expect(await response.json()).toEqual({
      authenticated: true,
      redirect: next,
    });
    expect(auth.signInWithPassword).toHaveBeenCalledWith(account);
  });
  it.each(["https://evil.example", "//evil.example", "/api/tickets", 7, null])(
    "goes to the account instead of %j",
    async (next) => {
      const response = await send("login", { ...account, next });
      expect(response.status).toBe(200);
      expect((await response.json()).redirect).toBe("/dashboard");
    },
  );
  it("still refuses fields that do not belong in the form", async () => {
    expect((await send("login", { ...account, role: "admin" })).status).toBe(
      422,
    );
  });
  it("takes a name for an address of one kind, and changes nothing else", async () => {
    const { password } = account;
    for (const [typed, email] of [
      ["door.keeper_2-b", "door.keeper_2-b@example.com"],
      ["  usher ", "usher@example.com"],
      ["person@else.example", "person@else.example"],
    ]) {
      expect((await send("login", { email: typed, password })).status).toBe(
        200,
      );
      expect(auth.signInWithPassword).toHaveBeenLastCalledWith({
        email,
        password,
      });
    }
    auth.signInWithPassword.mockClear();
    for (const typed of ["two words", "usher+1", "উশার", "usher@", ""])
      expect((await send("login", { email: typed, password })).status).toBe(
        422,
      );
    // A new account and the codes by email need a real address.
    const person = { email: "usher", password, display_name: "Usher" };
    expect((await send("register", person)).status).toBe(422);
    expect(codeSchema.safeParse({ email: "usher" }).success).toBe(false);
    expect(auth.signInWithPassword).not.toHaveBeenCalled();
    expect(auth.signUp).not.toHaveBeenCalled();
  });
  it("returns a new account the same way, once it is signed in", async () => {
    const person = { ...account, display_name: "Person" };
    auth.signUp.mockResolvedValue({ data: { session: {} }, error: null });
    expect(await (await send("register", { ...person, next })).json()).toEqual({
      authenticated: true,
      redirect: next,
    });
    auth.signUp.mockResolvedValue({ data: { session: null }, error: null });
    expect(
      (await (await send("register", { ...person, next })).json()).redirect,
    ).toBeUndefined();
  });
});
