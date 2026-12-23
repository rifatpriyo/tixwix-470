"use client";

import {
  useCallback,
  useRef,
  useState,
  useSyncExternalStore,
  type FormEvent,
} from "react";
import {
  CameraIcon,
  Cross2Icon,
  KeyboardIcon,
  LightningBoltIcon,
  MobileIcon,
  SpeakerLoudIcon,
  SpeakerOffIcon,
} from "@radix-ui/react-icons";
import * as DialogPrimitive from "radix-ui/dialog";
import { DoorResult } from "@/components/door-result";
import { QrScanner } from "@/components/qr-scanner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Notice } from "@/components/ui/notice";
import { Select } from "@/components/ui/select";
import { useScreenAwake } from "@/components/use-screen-awake";
import {
  eventGroups,
  eventNow,
  letIn,
  outcomeOf,
  outcomes,
  refusedDetail,
  sessionNow,
  placeOf,
  type Outcome,
  type Place,
} from "@/lib/check-in";
import type { AdmissionEvent, CheckInResult } from "@/lib/checkout";
import { doorMemory, useDoorMemory } from "@/lib/door-memory";
import { canVibrate, readySound, signal } from "@/lib/door-signal";
import { dhakaDay, dhakaTime, textLang } from "@/lib/events";

type Checked = {
  key: number;
  code: string;
  outcome: Outcome;
  detail: string;
  place: Place | null;
  at: string;
};

/** How long the door waits for an answer before it says there is none. */
const patience = 10_000;
const noAnswer =
  "No answer came back. Check the connection, then try again before you let anyone in.";
const badge = {
  pass: "success",
  hold: "warning",
  stop: "destructive",
  none: "outline",
} as const;
const sessionText = ({ starts_at }: { starts_at: string }) =>
  `${dhakaDay(starts_at)}, ${dhakaTime(starts_at)}`;
const never = () => () => {};

function Switch({
  label,
  on,
  icon,
  onChange,
}: {
  label: string;
  on: boolean;
  icon: React.ReactNode;
  onChange: (on: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      onClick={() => onChange(!on)}
      className="flex min-h-13 min-w-19 flex-1 items-center justify-center gap-2 rounded-md border border-input px-2.5 text-left text-xs leading-tight font-medium transition-colors hover:bg-accent aria-checked:border-primary aria-checked:bg-secondary [&_svg]:size-4 [&_svg]:shrink-0"
    >
      {icon}
      <span>
        {label}
        <span aria-hidden className="block text-muted-foreground">
          {on ? "On" : "Off"}
        </span>
      </span>
    </button>
  );
}

/** Sound and vibration, remembered on this device. */
function Signals() {
  const { sound, vibration } = useDoorMemory();
  const vibrates = useSyncExternalStore(never, canVibrate, () => false);
  return (
    <>
      <Switch
        label="Sound"
        on={sound}
        icon={sound ? <SpeakerLoudIcon /> : <SpeakerOffIcon />}
        onChange={(on) => {
          doorMemory.set({ sound: on });
          // Switching it on plays it, so the volume can be set before the doors
          // open.
          if (on)
            void readySound().then(() =>
              signal("pass", { sound: true, vibration: false }),
            );
        }}
      />
      {vibrates && (
        <Switch
          label="Vibration"
          on={vibration}
          icon={<MobileIcon />}
          onChange={(on) => {
            doorMemory.set({ vibration: on });
            if (on) signal("pass", { sound: false, vibration: true });
          }}
        />
      )}
    </>
  );
}

/** Lets people in, one ticket after another. Imports nothing from Next.js, so
    that the browser tests can run it alone. */
export function CheckInPanel({
  events,
  defaultEvent,
  now,
}: {
  events: AdmissionEvent[];
  defaultEvent?: string;
  /** When the page was made. */
  now?: number;
}) {
  const [opened] = useState(() => now ?? Date.now());
  const [eventId, setEventId] = useState(
    () => eventNow(events, opened, defaultEvent)?.id ?? "",
  );
  const event = events.find(({ id }) => id === eventId);
  const [sessionId, setSessionId] = useState(
    () => sessionNow(event?.sessions ?? [], opened)?.id ?? "",
  );
  const session = event?.sessions.find(({ id }) => id === sessionId);
  const [code, setCode] = useState("");
  const [scanning, setScanning] = useState(false);
  const [light, setLight] = useState(false);
  const [hasLight, setHasLight] = useState(false);
  const [busy, setBusy] = useState(false);
  const [shown, setShown] = useState<Checked | null>(null);
  const [recent, setRecent] = useState<Checked[]>([]);
  const [problem, setProblem] = useState("");
  /** True from asking until the answer has been seen. The scanner looks many
      times a second, which is faster than state. */
  const taken = useRef(false);
  /** Codes whose first try got no answer. It may have counted all the same. */
  const lost = useRef(new Set<string>());
  /** What gets the focus when the whole screen gives way to the page. */
  const back = useRef<"scan" | "code">("scan");
  const scanButton = useRef<HTMLButtonElement>(null);
  const codeField = useRef<HTMLInputElement>(null);
  const { counts } = useDoorMemory();
  const count = counts[sessionId]?.n ?? 0;
  const today = dhakaDay(new Date(opened).toISOString());
  useScreenAwake(scanning);

  const check = useCallback(
    async (credential: string) => {
      if (taken.current || !sessionId) return;
      taken.current = true;
      setProblem("");
      setBusy(true);
      let outcome: Outcome = "unchecked";
      let detail = noAnswer;
      let place: Place | null = null;
      let answered = true;
      if (!credential.trim() || credential.trim().length > 128) {
        outcome = "invalid";
      } else {
        try {
          const response = await fetch("/api/admission/check-in", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              event_id: eventId,
              session_id: sessionId,
              code: credential,
            }),
            signal: AbortSignal.timeout(patience),
          });
          const data: { result?: CheckInResult; error?: string } =
            await response.json();
          if (response.ok && data.result) {
            outcome = outcomeOf(data.result);
            place = placeOf(data.result);
            if ("checked_in_at" in data.result)
              detail = `Let in: ${letIn(data.result.checked_in_at, Date.now())}.`;
          } else if (data.error) detail = data.error;
          else answered = false;
        } catch {
          answered = false;
        }
      }
      if (!answered) lost.current.add(credential);
      else if (outcome === "already_checked_in" && lost.current.has(credential))
        detail += " The try without an answer probably went through.";
      if (outcome !== "unchecked") lost.current.delete(credential);
      if (outcome === "accepted") doorMemory.count(sessionId, Date.now());
      const checked = {
        key: Date.now(),
        code: credential.trim(),
        outcome,
        detail,
        place,
        at: new Date().toISOString(),
      };
      signal(outcomes[outcome].tone, doorMemory.read());
      setRecent((list) => [checked, ...list].slice(0, 5));
      setShown(checked);
      setBusy(false);
    },
    [eventId, sessionId],
  );
  const proceed = useCallback(() => {
    taken.current = false;
    setShown(null);
  }, []);
  const scanned = useCallback(
    (credential: string) => {
      if (taken.current) return false;
      if (credential.length <= 128) setCode(credential);
      void check(credential);
      return true;
    },
    [check],
  );
  const cameraError = useCallback((message: string) => {
    back.current = "code";
    setScanning(false);
    setProblem(message);
  }, []);

  function manual(submitted: FormEvent<HTMLFormElement>) {
    submitted.preventDefault();
    back.current = "code";
    void readySound();
    void check(code);
  }
  function stop(focus: typeof back.current) {
    back.current = focus;
    setScanning(false);
    setLight(false);
  }
  function choose(event: string, session: string) {
    setEventId(event);
    setSessionId(session);
    setProblem("");
  }

  const detail =
    shown &&
    {
      accepted: `${count} let in on this device`,
      already_checked_in: shown.detail,
      wrong_session: session && `You are checking ${sessionText(session)}.`,
      ...refusedDetail,
      unchecked: shown.detail,
    }[shown.outcome];

  return (
    <div className="grid items-start gap-x-10 gap-y-8 @3xl:grid-cols-[minmax(0,1fr)_18rem]">
      <div className="max-w-xl space-y-6">
        <div className="grid gap-4 @lg:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="door-event">Event</Label>
            <Select
              id="door-event"
              value={eventId}
              disabled={busy}
              onChange={({ target }) =>
                choose(
                  target.value,
                  sessionNow(
                    events.find(({ id }) => id === target.value)?.sessions ??
                      [],
                    opened,
                  )?.id ?? "",
                )
              }
            >
              {eventGroups(events, opened).map((group) => (
                <optgroup key={group.label} label={group.label}>
                  {group.events.map(({ id, title }) => (
                    <option key={id} value={id} lang={textLang(title)}>
                      {title || "Untitled event"}
                    </option>
                  ))}
                </optgroup>
              ))}
            </Select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="door-session">Session (Asia/Dhaka)</Label>
            <Select
              id="door-session"
              value={sessionId}
              disabled={busy || !event?.sessions.length}
              onChange={({ target }) => choose(eventId, target.value)}
            >
              {event?.sessions.length ? (
                event.sessions.map((option) => (
                  <option key={option.id} value={option.id}>
                    {sessionText(option)}
                  </option>
                ))
              ) : (
                <option value="">No session yet</option>
              )}
            </Select>
          </div>
        </div>
        {!session ? (
          <Notice>
            <p>
              This event has no session with a date, so there is nothing to
              check in.
            </p>
          </Notice>
        ) : (
          dhakaDay(session.starts_at) !== today && (
            <Notice tone="warning">
              <p>
                You are checking {dhakaDay(session.starts_at)}. Today is {today}
                .
              </p>
            </Notice>
          )
        )}
        <Button
          type="button"
          ref={scanButton}
          size="lg"
          className="h-16 w-full text-lg"
          disabled={busy || !session}
          onClick={() => {
            void readySound();
            setProblem("");
            back.current = "scan";
            setScanning(true);
          }}
        >
          <CameraIcon aria-hidden className="size-5" />
          Scan QR code
        </Button>
        <form onSubmit={manual} className="space-y-2">
          <div role="status" className="empty:hidden">
            {problem && (
              <Notice tone="danger" className="mb-4">
                <p>{problem}</p>
              </Notice>
            )}
          </div>
          <Label htmlFor="admission-code">Ticket code</Label>
          <div className="flex gap-3">
            <Input
              ref={codeField}
              // It has no name: somebody faster than the page's script would
              // send the form by hand, and the code would be in the address.
              id="admission-code"
              value={code}
              onChange={({ target }) => setCode(target.value)}
              required
              maxLength={128}
              autoCapitalize="characters"
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              enterKeyHint="go"
              aria-describedby="admission-code-hint"
              disabled={busy || !session}
              className="font-mono"
            />
            <Button variant="outline" disabled={busy || !session}>
              {busy ? "Checking…" : "Check in"}
            </Button>
          </div>
          <p id="admission-code-hint" className="subtle">
            It is under the QR code on the ticket. Dashes do not matter.
          </p>
        </form>
      </div>

      <aside aria-label="This device" className="panel space-y-5 p-5 sm:p-5">
        <p>
          <span className="block font-display text-5xl leading-none font-bold tabular-nums">
            {count}
          </span>
          <span className="mt-1 block font-medium">let in on this device</span>
          <span className="subtle block">
            For this session. Other doors keep their own count.
          </span>
        </p>
        <div className="flex gap-2">
          <Signals />
        </div>
        {!!recent.length && (
          <div>
            <h2 className="text-base">Last tickets</h2>
            <ul className="mt-1 divide-y">
              {recent.map((ticket) => (
                <li
                  key={ticket.key}
                  className="flex items-center gap-3 py-2 text-sm tabular-nums"
                >
                  <Badge variant={badge[outcomes[ticket.outcome].tone]}>
                    {outcomes[ticket.outcome].short}
                  </Badge>
                  {ticket.place ? (
                    <span
                      lang={textLang(ticket.place.label)}
                      className="min-w-0 truncate"
                    >
                      {ticket.place.label}
                    </span>
                  ) : (
                    <span className="font-mono text-xs text-muted-foreground">
                      …{ticket.code.slice(-4)}
                    </span>
                  )}
                  <span className="ml-auto">{dhakaTime(ticket.at)}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </aside>

      <DialogPrimitive.Root
        open={scanning || !!shown}
        onOpenChange={(open) => {
          if (open) return;
          if (shown) proceed();
          else stop("scan");
        }}
      >
        <DialogPrimitive.Portal>
          <DialogPrimitive.Content
            // Dark in both themes: it is held up in a dark doorway.
            data-theme="dark"
            {...(!shown && { "aria-describedby": undefined })}
            onCloseAutoFocus={(closed) => {
              closed.preventDefault();
              if (back.current === "scan") scanButton.current?.focus();
              else {
                codeField.current?.focus();
                codeField.current?.select();
              }
            }}
            className="fixed inset-0 z-50 flex flex-col bg-background text-foreground outline-none [container-type:size]"
          >
            <DialogPrimitive.Title className="sr-only">
              {scanning ? "Scan tickets" : "Ticket result"}
            </DialogPrimitive.Title>
            {scanning && (
              // Behind an answer nothing can be reached.
              <div inert={!!shown} className="flex min-h-0 flex-1 flex-col">
                <div className="flex items-center gap-3 border-b py-2 pr-2 pl-4">
                  <p className="min-w-0 flex-1 text-sm leading-snug">
                    <span
                      lang={textLang(event?.title ?? "")}
                      className="block truncate font-semibold"
                    >
                      {event?.title || "Untitled event"}
                    </span>
                    <span className="block text-muted-foreground tabular-nums">
                      {session && sessionText(session)}
                    </span>
                  </p>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label="Stop camera"
                    onClick={() => stop("scan")}
                  >
                    <Cross2Icon className="size-5" />
                  </Button>
                </div>
                <div className="relative min-h-0 flex-1 overflow-hidden [container-type:size]">
                  <QrScanner
                    paused={busy || !!shown}
                    light={light}
                    hint={busy ? "Checking the ticket…" : undefined}
                    onCode={scanned}
                    onError={cameraError}
                    onLight={setHasLight}
                  />
                </div>
                <div className="mx-auto w-full max-w-2xl space-y-3 px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
                  <p className="flex items-center justify-between gap-3 text-sm tabular-nums">
                    <span>
                      <strong className="text-lg">{count}</strong> let in on
                      this device
                    </span>
                    {recent[0] && (
                      <span className="flex items-center gap-2 text-muted-foreground">
                        Last
                        <Badge
                          variant={badge[outcomes[recent[0].outcome].tone]}
                        >
                          {outcomes[recent[0].outcome].short}
                        </Badge>
                      </span>
                    )}
                  </p>
                  <Button
                    type="button"
                    variant="outline"
                    className="h-13 w-full text-base"
                    onClick={() => stop("code")}
                  >
                    <KeyboardIcon aria-hidden />
                    Enter code
                  </Button>
                  <div className="flex gap-2">
                    <Signals />
                    {hasLight && (
                      <Switch
                        label="Light"
                        on={light}
                        icon={<LightningBoltIcon />}
                        onChange={setLight}
                      />
                    )}
                  </div>
                </div>
              </div>
            )}
            <div role="status">
              {shown && (
                <DoorResult
                  key={shown.key}
                  outcome={shown.outcome}
                  place={shown.place}
                  detail={
                    <DialogPrimitive.Description>
                      {detail}
                    </DialogPrimitive.Description>
                  }
                  next={
                    shown.outcome === "unchecked"
                      ? "Skip this ticket"
                      : scanning
                        ? "Next ticket"
                        : "Continue"
                  }
                  onContinue={proceed}
                  onRetry={
                    shown.outcome === "unchecked"
                      ? () => {
                          proceed();
                          void check(shown.code);
                        }
                      : undefined
                  }
                />
              )}
            </div>
          </DialogPrimitive.Content>
        </DialogPrimitive.Portal>
      </DialogPrimitive.Root>
    </div>
  );
}
