import { useRef, useState } from "react";
import { mutate, type ApiResult } from "@/lib/client-api";

/** Sends one request at a time to /api/auth and follows where it leads. */
export function useAccountRequest<Action extends string>() {
  const [result, setResult] = useState<ApiResult>({});
  const [pending, setPending] = useState<Action | null>(null);
  const locked = useRef(false);
  async function send(action: Action, data: object): Promise<ApiResult> {
    if (locked.current) return {};
    locked.current = true;
    setPending(action);
    setResult({});
    let response: ApiResult;
    try {
      response = await mutate(`/api/auth/${action}`, data);
      if (response.redirect) window.location.assign(response.redirect);
    } catch {
      response = {
        error: "Unable to connect. Check your connection and try again.",
      };
    }
    // While the next page loads, the button stays off.
    if (response.redirect) return response;
    setResult(response);
    locked.current = false;
    setPending(null);
    return response;
  }
  return { result, pending, send };
}
