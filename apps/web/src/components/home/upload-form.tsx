"use client";

import { FileUp, FileText, Sparkles, X } from "lucide-react";
import { AnimatePresence, m } from "motion/react";
import { useRouter } from "next/navigation";
import { useRef, useState, type DragEvent, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Notice, Spinner } from "@/components/ui/feedback";
import { Segmented } from "@/components/ui/select";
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
    if (f.size > MAX_BYTES) return setLocalError("That file is over 2 MB.");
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
    upload.mutate(body, { onSuccess: (created) => router.push(`/resumes/${created.id}`) });
  };

  const error = localError ?? (upload.error ? errorMessage(upload.error) : null);

  return (
    <Card className="p-2! sm:p-2!">
      <form onSubmit={submit} className="space-y-3 p-3 sm:p-4">
        <Segmented<Mode>
          label="How to add your resume"
          value={mode}
          onChange={setMode}
          options={[
            { value: "file", label: "Upload a file" },
            { value: "text", label: "Paste text" },
          ]}
        />

        <AnimatePresence mode="wait" initial={false}>
          {mode === "file" ? (
            <m.div
              key="file"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.2 }}
            >
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragging(true);
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={onDrop}
                onClick={() => input.current?.click()}
                onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && input.current?.click()}
                role="button"
                tabIndex={0}
                aria-label="Choose a resume file"
                className={cx(
                  "group relative flex min-h-52 cursor-pointer flex-col items-center justify-center overflow-hidden rounded-xl border border-dashed px-6 py-10 text-center transition-all duration-300",
                  dragging
                    ? "scale-[1.01] border-brand bg-brand/[0.07]"
                    : "border-line-strong bg-white/[0.015] hover:border-white/25 hover:bg-white/[0.03]",
                )}
              >
                <div
                  aria-hidden
                  className="bg-grid absolute inset-0 opacity-40 [mask-image:radial-gradient(circle_at_center,#000,transparent_70%)]"
                />
                <input
                  ref={input}
                  type="file"
                  accept={ACCEPT}
                  className="sr-only"
                  onChange={(e) => choose(e.target.files?.[0])}
                />
                {file ? (
                  <div className="relative flex items-center gap-3 rounded-xl border border-line-strong bg-elevated px-4 py-3 text-left">
                    <span className="flex size-10 items-center justify-center rounded-lg bg-brand/15 text-brand">
                      <FileText className="size-5" />
                    </span>
                    <div className="min-w-0">
                      <p className="max-w-56 truncate text-sm font-medium">{file.name}</p>
                      <p className="text-xs text-subtle">
                        {(file.size / 1024).toFixed(0)} KB · ready
                      </p>
                    </div>
                    <button
                      type="button"
                      aria-label="Remove file"
                      onClick={(e) => {
                        e.stopPropagation();
                        setFile(null);
                      }}
                      className="ml-2 rounded-md p-1 text-subtle hover:bg-white/10 hover:text-fg"
                    >
                      <X className="size-4" />
                    </button>
                  </div>
                ) : (
                  <div className="relative">
                    <span className="mx-auto flex size-12 items-center justify-center rounded-2xl border border-line-strong bg-elevated shadow-[0_0_40px_-8px_rgb(139_124_255/0.6)] transition-transform duration-500 ease-out-expo group-hover:-translate-y-1">
                      <FileUp className="size-5 text-brand" />
                    </span>
                    <p className="mt-4 font-medium">Drop your resume here, or click to choose</p>
                    <p className="mt-1 text-sm text-subtle">PDF, DOCX or TXT, up to 2 MB</p>
                  </div>
                )}
              </div>
            </m.div>
          ) : (
            <m.div
              key="text"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.2 }}
            >
              <textarea
                value={text}
                onChange={(e) => setText(e.target.value)}
                rows={9}
                aria-label="Resume text"
                placeholder="Paste the text of your resume…"
                className="min-h-52 w-full resize-y rounded-xl border border-line-strong bg-white/[0.02] p-4 text-sm leading-relaxed outline-none placeholder:text-subtle focus:border-brand/60"
              />
              <div className="mt-1.5 flex items-center gap-3">
                <div className="h-1 flex-1 overflow-hidden rounded-full bg-white/[0.06]">
                  <div
                    className="h-full rounded-full bg-linear-to-r from-brand to-brand-2 transition-[width] duration-300"
                    style={{ width: `${Math.min(100, (length / MIN_TEXT) * 100)}%` }}
                  />
                </div>
                <p className="text-xs text-subtle tabular-nums">
                  {length < MIN_TEXT ? `${length} / ${MIN_TEXT}` : `${length} characters`}
                </p>
              </div>
            </m.div>
          )}
        </AnimatePresence>

        {error && <Notice tone="bad">{error}</Notice>}

        <div className="flex flex-col-reverse gap-4 pt-1 sm:flex-row sm:items-center sm:justify-between">
          <p className="max-w-sm text-xs leading-relaxed text-subtle">
            Emails, phone numbers and links are removed before anything is stored or sent to an AI
            model. Resumes are deleted after 30 days.
          </p>
          <Button type="submit" variant="brand" size="lg" disabled={!ready || busy}>
            {busy ? <Spinner /> : <Sparkles />}
            {busy ? "Uploading" : "Analyse resume"}
          </Button>
        </div>
      </form>
    </Card>
  );
}
