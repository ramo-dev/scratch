import type { ReactElement } from "react";
import { useEffect, useId, useRef, useState } from "react";
import { Button, Input } from "../ui";
import { normalizeEmbedUrl } from "./extensions/Iframe";

export interface IframeDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmit: (src: string, title?: string) => void;
}

/**
 * Plain overlay dialog (no @radix-ui/react-dialog in this project) for adding
 * an iframe embed. Enter submits, Escape / Cancel closes, invalid URLs show an
 * inline error instead of inserting a broken embed.
 */
export function IframeDialog({
  open,
  onOpenChange,
  onSubmit,
}: IframeDialogProps): ReactElement {
  const [url, setUrl] = useState("");
  const [title, setTitle] = useState("");
  const [error, setError] = useState("");
  const urlInputRef = useRef<HTMLInputElement>(null);
  const urlId = useId();
  const titleId = useId();

  useEffect(() => {
    if (!open) return;
    setUrl("");
    setTitle("");
    setError("");
    const frame = requestAnimationFrame(() => urlInputRef.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [open]);

  if (!open) return <></>;

  const close = () => onOpenChange(false);

  const submit = () => {
    const src = normalizeEmbedUrl(url);
    if (!src) {
      setError(
        "Enter a valid https URL. YouTube and Vimeo links are converted automatically.",
      );
      return;
    }
    onSubmit(src, title.trim() || undefined);
    onOpenChange(false);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        className="absolute inset-0 bg-black/40"
        aria-hidden="true"
        onClick={close}
      />
      <form
        role="dialog"
        aria-modal="true"
        aria-label="Insert embed"
        className="relative w-[28rem] max-w-full rounded-lg border border-border bg-bg p-4 shadow-lg"
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.preventDefault();
            close();
          }
        }}
      >
        <h2 className="mb-3 text-sm font-medium text-text">Insert embed</h2>

        <label
          htmlFor={urlId}
          className="mb-1 block text-xs text-text-muted"
        >
          URL
        </label>
        <Input
          id={urlId}
          ref={urlInputRef}
          type="url"
          value={url}
          onChange={(event) => {
            setUrl(event.target.value);
            setError("");
          }}
          placeholder="https://www.youtube.com/watch?v=…"
          autoComplete="off"
          spellCheck={false}
          className="h-9"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${urlId}-error` : undefined}
        />
        {error && (
          <p
            id={`${urlId}-error`}
            role="alert"
            className="mt-1.5 text-xs text-red-500"
          >
            {error}
          </p>
        )}

        <label
          htmlFor={titleId}
          className="mb-1 mt-3 block text-xs text-text-muted"
        >
          Title <span className="opacity-70">(optional)</span>
        </label>
        <Input
          id={titleId}
          type="text"
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          placeholder="e.g. Product demo"
          autoComplete="off"
          className="h-9"
        />

        <div className="mt-4 flex items-center justify-end gap-2">
          <Button type="button" variant="ghost" size="sm" onClick={close}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" size="sm">
            Embed
          </Button>
        </div>
      </form>
    </div>
  );
}
