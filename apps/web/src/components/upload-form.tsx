"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, type DragEvent, type FormEvent } from "react";
import { ResumeCreated } from "@careerpath/contracts";
import { apiSend, errorMessage } from "@/lib/api";
import { Button, Card, Notice, Spinner, cx } from "./ui";

const MAX_BYTES = 2 * 1024 * 1024;
const ACCEPT = ".pdf,.docx,.txt,application/pdf,text/plain";

export function UploadForm() {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [mode, setMode] = useState<"file" | "text">("file");
  const [file, setFile] = useState<File | null>(null);
  const [text, setText] = useState("");
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const choose = (f: File | undefined) => {
    setError(null);
    if (!f) return;
    if (f.size > MAX_BYTES) return setError("That file is over 2 MB.");
    setFile(f);
  };

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragging(false);
    choose(e.dataTransfer.files[0]);
  };

  const ready = mode === "file" ? file !== null : text.trim().length >= 200;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!ready || busy) return;
    setBusy(true);
    setError(null);
    try {
      let body: FormData | object;
      if (mode === "file") {
        const form = new FormData();
        form.append("file", file!);
        body = form;
      } else body = { text: text.trim() };
      const created = await apiSend("POST", "/resumes", ResumeCreated, body);
      router.push(`/resumes/${created.id}`);
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };

  return (
    <Card>
      <form onSubmit={submit} className="space-y-4">
        <div className="flex gap-1 rounded-lg bg-zinc-100 p-1 text-sm dark:bg-zinc-800">
          {(["file", "text"] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setMode(m)}
              className={cx(
                "flex-1 rounded-md px-3 py-1.5 font-medium transition-colors",
                mode === m
                  ? "bg-white text-zinc-900 shadow-sm dark:bg-zinc-950 dark:text-zinc-100"
                  : "text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200",
              )}
            >
              {m === "file" ? "Upload a file" : "Paste text"}
            </button>
          ))}
        </div>

        {mode === "file" ? (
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
            className={cx(
              "flex cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed px-6 py-10 text-center transition-colors",
              dragging
                ? "border-indigo-500 bg-indigo-50 dark:bg-indigo-950/40"
                : "border-zinc-300 hover:border-zinc-400 dark:border-zinc-700 dark:hover:border-zinc-600",
            )}
          >
            <input
              ref={input}
              type="file"
              accept={ACCEPT}
              className="sr-only"
              onChange={(e) => choose(e.target.files?.[0])}
            />
            {file ? (
              <>
                <p className="font-medium">{file.name}</p>
                <p className="mt-1 text-sm text-zinc-500">
                  {(file.size / 1024).toFixed(0)} KB · click to choose another
                </p>
              </>
            ) : (
              <>
                <p className="font-medium">Drop your resume here, or click to choose</p>
                <p className="mt-1 text-sm text-zinc-500">PDF, DOCX or TXT, up to 2 MB</p>
              </>
            )}
          </div>
        ) : (
          <div>
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              rows={10}
              placeholder="Paste the text of your resume…"
              className="w-full rounded-lg border border-zinc-300 bg-transparent p-3 text-sm outline-none focus:border-indigo-500 dark:border-zinc-700"
            />
            <p className="mt-1 text-xs text-zinc-500">
              {text.trim().length < 200
                ? `At least 200 characters (${text.trim().length} so far)`
                : `${text.trim().length} characters`}
            </p>
          </div>
        )}

        {error && <Notice tone="bad">{error}</Notice>}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="max-w-sm text-xs text-zinc-500">
            Emails, phone numbers and links are removed before anything is stored or sent to an AI
            model. Resumes are deleted after 30 days.
          </p>
          <Button type="submit" disabled={!ready || busy}>
            {busy && <Spinner />}
            {busy ? "Uploading" : "Analyse resume"}
          </Button>
        </div>
      </form>
    </Card>
  );
}
