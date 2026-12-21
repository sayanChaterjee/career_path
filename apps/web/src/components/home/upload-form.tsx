"use client";

import { startNavigation } from "@/components/fx/nav-progress";
import { FileText, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState, type DragEvent, type FormEvent } from "react";
import { InView } from "@/components/fx/in-view";
import { Button } from "@/components/ui/button";
import { Notice, Spinner } from "@/components/ui/feedback";
import { step } from "@/components/ui/mark";
import { INPUT } from "@/components/ui/select";
import { Field } from "@/components/ui/sheet";
import { errorMessage } from "@/lib/api";
import { cx } from "@/lib/cx";
import { useUploadResume } from "@/lib/mutations";

const MAX_BYTES = 2 * 1024 * 1024;
const MIN_TEXT = 200;
const ACCEPT = ".pdf,.docx,.txt,application/pdf,text/plain";

type Mode = "file" | "text";

export function UploadForm() {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const upload = useUploadResume();
  const [mode, setMode] = useState<Mode>("file");
  const [file, setFile] = useState<File | null>(null);
  const [text, setText] = useState("");
  const [dragging, setDragging] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const choose = (f: File | undefined) => {
    setLocalError(null);
    if (!f) return;
    if (!/\.(pdf|docx|txt)$/i.test(f.name))
      return setLocalError("That file type is not supported. Use a PDF, DOCX or TXT file.");
    if (f.size > MAX_BYTES) return setLocalError("That file is over 2 MB.");
    setMode("file");
    setFile(f);
  };

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragging(false);
    choose(e.dataTransfer.files[0]);
  };

  const length = text.trim().length;
  const ready = mode === "file" ? file !== null : length >= MIN_TEXT;
  const busy = upload.isPending || upload.isSuccess;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!ready || busy) return;
    let body: FormData | { text: string };
    if (mode === "file") {
      body = new FormData();
      body.append("file", file!);
    } else body = { text: text.trim() };
    upload.mutate(body, {
      onSuccess: (created) => {
        startNavigation();
        router.push(`/resumes/${created.id}`);
      },
    });
  };

  const error = localError ?? (upload.error ? errorMessage(upload.error) : null);

  const submitButton = (
    <Button type="submit" disabled={!ready || busy}>
      {busy && <Spinner />}
      {busy ? "Uploading" : "Read my resume"}
    </Button>
  );

  return (
    <section>
      <Field className="px-4 pt-5 sm:px-12 sm:pt-10">
        <form
          onSubmit={submit}
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false);
          }}
          onDrop={onDrop}
          className={cx(
            "sheet-shadow rounded-t-sm bg-raised px-5 pt-8 pb-10 outline-2 -outline-offset-8 transition-[outline-color] sm:px-12 sm:pt-14 sm:pb-12",
            dragging ? "outline-fg outline-dashed" : "outline-transparent",
          )}
        >
          <input
            ref={input}
            type="file"
            accept={ACCEPT}
            aria-label="Resume file"
            tabIndex={-1}
            className="sr-only"
            onChange={(e) => {
              choose(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
          {mode === "text" ? (
            <div className="now-rise">
              <label htmlFor="resume-text" className="text-2xl leading-tight font-semibold">
                Paste your resume
              </label>
              <textarea
                id="resume-text"
                value={text}
                onChange={(e) => setText(e.target.value)}
                rows={9}
                className={cx(INPUT, "mt-4 min-h-52 resize-y p-4 font-doc text-lg leading-normal")}
              />
              <p className="mt-2 text-[15px] text-subtle tabular-nums">
                {length < MIN_TEXT
                  ? `${length} of at least ${MIN_TEXT} characters`
                  : `${length} characters`}
              </p>
              <div className="mt-5 flex flex-wrap gap-3">
                {submitButton}
                <Button
                  type="button"
                  variant="secondary"
                  disabled={busy}
                  onClick={() => setMode("file")}
                >
                  Use a file instead
                </Button>
              </div>
            </div>
          ) : file ? (
            <div className="now-rise" key={file.name}>
              <h2 className="text-2xl leading-tight">Ready to read</h2>
              <div className="mt-4 flex items-center gap-3 border-y border-line py-3">
                <FileText
                  className="size-[18px] shrink-0 text-subtle"
                  strokeWidth={1.75}
                  aria-hidden
                />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{file.name}</span>
                  <span className="block text-[15px] text-subtle">
                    {Math.max(1, Math.round(file.size / 1024))} KB
                  </span>
                </span>
                <button
                  type="button"
                  aria-label="Remove file"
                  disabled={busy}
                  onClick={() => setFile(null)}
                  className="flex size-11 items-center justify-center rounded-lg text-subtle transition-colors hover:bg-elevated hover:text-fg"
                >
                  <X className="size-[18px]" strokeWidth={1.75} />
                </button>
              </div>
              <div className="mt-6">{submitButton}</div>
            </div>
          ) : (
            <>
              <h2 className="text-2xl leading-tight">Drop your resume here</h2>
              <p className="mt-2 text-muted">PDF, DOCX or TXT, up to 2 MB</p>
              <div className="mt-7 flex flex-wrap gap-3">
                <Button type="button" onClick={() => input.current?.click()}>
                  Choose a file
                </Button>
                <Button type="button" variant="secondary" onClick={() => setMode("text")}>
                  Paste text instead
                </Button>
              </div>
              <InView aria-hidden className="mt-12 grid gap-3.5">
                {SKETCH.map(([width, mark, start], i) => (
                  <span
                    key={width}
                    className="block h-2 rounded-xs bg-elevated"
                    style={{ width: `${width}%` }}
                  >
                    <span
                      className="in-grow block h-full rounded-xs bg-mark"
                      style={{ ...step(i * 3), width: `${mark}%`, marginLeft: `${start}%` }}
                    />
                  </span>
                ))}
              </InView>
            </>
          )}
          {error && (
            <Notice tone="bad" className="mt-6">
              {error}
            </Notice>
          )}
        </form>
      </Field>
      <p className="mt-4 text-[15px] text-subtle">
        Your name, emails, phone numbers and links are removed before anything is stored or sent to
        an AI model. Resumes are deleted after 30 days.
      </p>
    </section>
  );
}

const SKETCH = [
  [92, 34, 22],
  [78, 26, 0],
  [86, 40, 38],
] as const;
