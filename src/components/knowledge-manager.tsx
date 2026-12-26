"use client";

import { useRouter } from "next/navigation";
import {
  useEffect,
  useRef,
  useState,
  useTransition,
  type FormEvent,
} from "react";
import { Field } from "@/components/field";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { WrittenText } from "@/components/written-text";
import {
  kinds,
  mostBody,
  mostEntries,
  mostTitle,
  type KnowledgeEntry,
} from "@/lib/assistant";
import { mutate, type ApiResult } from "@/lib/client-api";
import { textLang } from "@/lib/events";

function EntryButton({
  name,
  of,
  disabled,
  onPress,
}: {
  name: string;
  of: KnowledgeEntry;
  disabled: boolean;
  onPress: () => void;
}) {
  return (
    <Button
      type="button"
      size="sm"
      variant="outline"
      className="needs-script max-md:min-h-11"
      disabled={disabled}
      onClick={onPress}
    >
      {name}
      <span className="sr-only"> “{of.title}”</span>
    </Button>
  );
}

/** What a host wants the assistant to know about an event. */
export function KnowledgeManager({
  event,
  entries,
}: {
  event: string;
  entries: KnowledgeEntry[];
}) {
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  /** The entry in the form, or null for a new one. */
  const [editing, setEditing] = useState<KnowledgeEntry | null>(null);
  /** A new number empties the form. */
  const [round, setRound] = useState(0);
  /** The entry whose deletion has to be pressed once more. */
  const [deleting, setDeleting] = useState("");
  const [busy, setBusy] = useState(false);
  const [refreshing, refresh] = useTransition();
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [wrong, setWrong] = useState<NonNullable<ApiResult["fields"]>>({});
  const locked = busy || refreshing;
  const path = `/api/host/events/${event}/knowledge`;

  // What was pressed is switched off until the answer is on the page, or gone
  // with it, so the focus is lost. Then it goes to what is wrong or to the list.
  const acted = useRef(false);
  useEffect(() => {
    if (locked || !acted.current) return;
    acted.current = false;
    if (document.activeElement !== document.body) return;
    const invalid = form.current?.querySelector<HTMLElement>(
      "[aria-invalid=true]",
    );
    (invalid ?? heading.current)?.focus();
  }, [locked]);
  // The form is somewhere else than the button that filled it.
  useEffect(() => {
    if (editing)
      (form.current?.elements.namedItem("title") as HTMLInputElement).focus();
  }, [editing]);

  /** Answers whether it worked. */
  async function send(to: string, data: object, done: string) {
    acted.current = true;
    setBusy(true);
    setMessage("");
    setError("");
    setWrong({});
    try {
      const result = await mutate(to, data);
      if (result.error) {
        setWrong(result.fields ?? {});
        setError(result.error);
        return false;
      }
      setMessage(done);
      refresh(() => router.refresh());
      return true;
    } catch {
      setError("Could not reach TixWix. Try again.");
      return false;
    } finally {
      setBusy(false);
    }
  }
  const clear = () => {
    setEditing(null);
    setRound((before) => before + 1);
    setWrong({});
  };
  async function save(submitted: FormEvent<HTMLFormElement>) {
    submitted.preventDefault();
    const { submitter } = submitted.nativeEvent as SubmitEvent;
    const data = new FormData(submitted.currentTarget, submitter);
    const published = data.get("published") === "yes";
    const saved = await send(
      path,
      {
        id: editing?.id ?? null,
        kind: data.get("kind"),
        title: data.get("title"),
        body: data.get("body"),
        published,
      },
      published
        ? "Saved. The assistant uses it now."
        : "Saved as a draft. The assistant does not use it yet.",
    );
    if (saved) clear();
  }
  const change = ({ id, kind, title, body }: KnowledgeEntry, on: boolean) =>
    send(
      path,
      { id, kind, title, body, published: on },
      on ? `Published “${title}”.` : `Unpublished “${title}”.`,
    );
  async function remove({ id, title }: KnowledgeEntry) {
    const gone = await send(
      `${path}/${id}`,
      { action: "delete" },
      `Deleted “${title}”.`,
    );
    if (gone && editing?.id === id) clear();
  }

  return (
    <div className="space-y-10">
      <section aria-labelledby="entry">
        <h2 id="entry" className="text-2xl">
          {editing ? "Change an entry" : "Add an entry"}
        </h2>
        <p className="mt-1 mb-5 max-w-prose text-muted-foreground">
          Customers can ask an assistant about this event. It answers from the
          event’s page and from what you publish here. Everybody who can see the
          event can read it that way, so write nothing private. Changes do not
          send the event back to review.
        </p>
        <form
          key={`${editing?.id}-${round}`}
          ref={form}
          noValidate
          method="post"
          onSubmit={(submitted) => void save(submitted)}
        >
          <fieldset disabled={locked} className="min-w-0 max-w-2xl space-y-5">
            <legend className="sr-only">Entry</legend>
            <div className="space-y-2">
              <Label htmlFor="kind">Kind</Label>
              <Select
                id="kind"
                name="kind"
                defaultValue={editing?.kind}
                className="max-w-xs"
              >
                {Object.entries(kinds).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </Select>
            </div>
            <Field
              name="title"
              label="Title"
              maxLength={mostTitle}
              defaultValue={editing?.title}
              error={wrong.title}
              hint="For example the question. Customers see it as the source."
            />
            <Field
              name="body"
              label="Text"
              multiline
              maxLength={mostBody}
              defaultValue={editing?.body}
              error={wrong.body}
              hint={`Up to ${mostBody.toLocaleString("en-US")} characters.`}
            />
            <div className="flex flex-wrap items-center gap-3">
              <Button name="published" value="yes">
                {editing?.published ? "Save changes" : "Save and publish"}
              </Button>
              <Button name="published" value="no" variant="outline">
                {editing?.published ? "Save and unpublish" : "Save as draft"}
              </Button>
              {editing && (
                <Button type="button" variant="ghost" onClick={clear}>
                  Cancel
                </Button>
              )}
            </div>
          </fieldset>
        </form>
        <p
          role="status"
          className={
            error
              ? "mt-3 text-sm break-words text-destructive"
              : "mt-3 text-sm font-medium break-words"
          }
        >
          {error || message}
        </p>
      </section>
      <section aria-labelledby="entries" className="border-t pt-8">
        <h2
          id="entries"
          ref={heading}
          tabIndex={-1}
          className="text-2xl outline-none"
        >
          Entries
        </h2>
        <p className="subtle mt-1 mb-5">
          {entries.length} of {mostEntries}
        </p>
        {entries.length ? (
          <ul className="grid gap-4">
            {entries.map((entry) => (
              <Card key={entry.id} asChild>
                <li className="space-y-3 p-5">
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                    <h3
                      lang={textLang(entry.title)}
                      className="text-lg wrap-anywhere"
                    >
                      {entry.title}
                    </h3>
                    <Badge variant={entry.published ? "success" : "outline"}>
                      {entry.published ? "Published" : "Draft"}
                    </Badge>
                    <p className="subtle w-full">{kinds[entry.kind]}</p>
                  </div>
                  <WrittenText>{entry.body}</WrittenText>
                  <div className="flex flex-wrap gap-3">
                    <EntryButton
                      name="Edit"
                      of={entry}
                      disabled={locked}
                      onPress={() => setEditing(entry)}
                    />
                    <EntryButton
                      name={entry.published ? "Unpublish" : "Publish"}
                      of={entry}
                      disabled={locked}
                      onPress={() => void change(entry, !entry.published)}
                    />
                    <EntryButton
                      name={
                        deleting === entry.id ? "Delete for good" : "Delete"
                      }
                      of={entry}
                      disabled={locked}
                      onPress={() =>
                        deleting === entry.id
                          ? void remove(entry)
                          : setDeleting(entry.id)
                      }
                    />
                    {deleting === entry.id && (
                      <EntryButton
                        name="Keep"
                        of={entry}
                        disabled={locked}
                        onPress={() => {
                          setDeleting("");
                          heading.current?.focus();
                        }}
                      />
                    )}
                  </div>
                </li>
              </Card>
            ))}
          </ul>
        ) : (
          <EmptyState
            className="py-8"
            heading="h3"
            title="No entries yet"
            description="Start with what customers ask you most, for example about parking, food or age limits."
          />
        )}
      </section>
    </div>
  );
}
