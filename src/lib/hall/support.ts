/** Whether to offer the 3D hall before the flat map. The button that opens the
    hall is there either way. */
export function hallFirst() {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return false;
  const { connection } = navigator as { connection?: { saveData?: boolean } };
  if (connection?.saveData) return false;
  try {
    const context = document.createElement("canvas").getContext("webgl2");
    context?.getExtension("WEBGL_lose_context")?.loseContext();
    return !!context;
  } catch {
    return false;
  }
}
