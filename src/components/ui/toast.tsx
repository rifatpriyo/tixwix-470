"use client";

import * as React from "react";
import { Cross2Icon } from "@radix-ui/react-icons";
import { Toast as ToastPrimitive } from "radix-ui";
import { tones, type Tone } from "@/components/ui/notice";
import { cn } from "@/lib/utils";

type Message = { title: string; description?: string; tone?: Tone };
type Item = Message & { id: number; open: boolean };
const ToastContext = React.createContext<(message: Message) => void>(() => {});
/** For an outcome with no natural place on the page. Errors in a form belong
    beside the field instead. */
export const useToast = () => React.useContext(ToastContext);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = React.useState<Item[]>([]);
  const next = React.useRef(0);
  const show = React.useCallback((message: Message) => {
    const id = next.current++;
    setItems((list) => [
      ...list.filter((item) => item.open).slice(-2),
      { ...message, id, open: true },
    ]);
  }, []);
  return (
    <ToastContext.Provider value={show}>
      <ToastPrimitive.Provider duration={6000} swipeDirection="right">
        {children}
        {items.map(({ id, open, title, description, tone = "info" }) => {
          const [colors, Icon] = tones[tone];
          return (
            <ToastPrimitive.Root
              key={id}
              open={open}
              type={tone === "danger" ? "foreground" : "background"}
              onOpenChange={(open) =>
                setItems((list) =>
                  list.map((item) =>
                    item.id === id ? { ...item, open } : item,
                  ),
                )
              }
              className={cn(
                "flex items-start gap-3 rounded-lg border p-4 shadow-overlay duration-200 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:slide-in-from-bottom-4 data-[swipe=end]:animate-out data-[swipe=end]:slide-out-to-right data-[swipe=move]:translate-x-(--radix-toast-swipe-move-x)",
                colors,
              )}
            >
              <Icon aria-hidden className="mt-0.5 size-4 shrink-0" />
              <div className="min-w-0 flex-1">
                <ToastPrimitive.Title className="text-sm font-semibold">
                  {title}
                </ToastPrimitive.Title>
                {description && (
                  <ToastPrimitive.Description className="text-sm">
                    {description}
                  </ToastPrimitive.Description>
                )}
              </div>
              <ToastPrimitive.Close
                aria-label="Dismiss"
                className="-m-2 flex size-9 shrink-0 items-center justify-center rounded-md"
              >
                <Cross2Icon />
              </ToastPrimitive.Close>
            </ToastPrimitive.Root>
          );
        })}
        <ToastPrimitive.Viewport className="fixed right-0 bottom-0 z-60 flex w-full max-w-sm flex-col gap-2 p-4 empty:pointer-events-none" />
      </ToastPrimitive.Provider>
    </ToastContext.Provider>
  );
}
