export type ApiResult = {
  error?: string;
  code?: string;
  fields?: Record<string, string[]>;
  message?: string;
  redirect?: string;
};
export async function mutate<Answer = object>(
  path: string,
  data: unknown,
  method = "POST",
): Promise<ApiResult & Partial<Answer>> {
  const response = await fetch(path, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  const result: ApiResult & Partial<Answer> = await response.json();
  if (!response.ok && !result.error)
    return { ...result, error: "The request failed. Please try again." };
  return result;
}
