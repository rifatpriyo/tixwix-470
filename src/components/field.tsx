import type { ComponentProps, ReactNode } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

type Props = ComponentProps<"input"> & {
  label: string;
  error?: string[];
  hint?: ReactNode;
  multiline?: boolean;
  rows?: number;
};
/** What a control needs to be tied to its hint and its error. */
export const described = (id: string, error?: string[], hint?: ReactNode) => ({
  "aria-invalid": !!error,
  "aria-describedby":
    [error && `${id}-error`, hint && `${id}-hint`].filter(Boolean).join(" ") ||
    undefined,
});
/** The hint stays when there is an error: it often says how to fix it. */
export function FieldHelp({
  id,
  error,
  hint,
}: {
  id: string;
  error?: string[];
  hint?: ReactNode;
}) {
  return (
    <>
      {error && (
        <p id={`${id}-error`} className="text-sm text-destructive">
          {error[0]}
        </p>
      )}
      {hint && (
        <p id={`${id}-hint`} className="subtle">
          {hint}
        </p>
      )}
    </>
  );
}
export function Field({
  label,
  error,
  hint,
  multiline,
  rows = 5,
  ...props
}: Props) {
  const id = props.id ?? props.name!;
  const common = {
    id,
    name: props.name,
    required: props.required,
    disabled: props.disabled,
    defaultValue: props.defaultValue,
    maxLength: props.maxLength,
    ...described(id, error, hint),
  };
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      {multiline ? (
        <Textarea {...common} rows={rows} className="min-h-24" />
      ) : (
        <Input {...props} {...common} />
      )}
      <FieldHelp id={id} error={error} hint={hint} />
    </div>
  );
}
