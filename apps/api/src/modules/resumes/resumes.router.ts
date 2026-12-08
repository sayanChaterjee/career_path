import express, { Router, type RequestHandler } from "express";
import multer from "multer";
import { z } from "zod";
import {
  ResumeTextInput,
  TERMINAL_STATUSES,
  type ResumeEvent,
  type ResumeStatus,
} from "@careerpath/contracts";
import { AppError } from "../../lib/errors";
import { ownerHashOf } from "../../lib/owner";
import type { StreamSlots } from "../../lib/streams";
import type { ProgressHub } from "./progress-hub";
import type { ResumeRepository } from "./resumes.repository";
import type { ResumeService } from "./resumes.service";

export type ResumesRouterDeps = {
  service: ResumeService;
  repo: ResumeRepository;
  hub: ProgressHub;
  uploadMaxBytes: number;
  uploadLimiter: RequestHandler;
  sse?: { heartbeatMs?: number; pollMs?: number; maxMs?: number };
  streams: StreamSlots;
};

const Id = z.uuid();

function parseId(raw: string | undefined): string {
  const parsed = Id.safeParse(raw);
  if (!parsed.success) throw new AppError(404, "not_found", "Resume not found");
  return parsed.data;
}

export function resumesRouter({
  service,
  repo,
  hub,
  uploadMaxBytes,
  uploadLimiter,
  sse = {},
  streams,
}: ResumesRouterDeps): Router {
  const router = Router();
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: uploadMaxBytes, files: 1, fields: 5 },
  });

  const receiveFile: RequestHandler = (req, res, next) => {
    if (!req.is("multipart/form-data")) return next();
    upload.single("file")(req, res, (err: unknown) => {
      if (err instanceof multer.MulterError) {
        if (err.code === "LIMIT_FILE_SIZE") {
          return next(
            new AppError(
              413,
              "file_too_large",
              `Files must be at most ${Math.round(uploadMaxBytes / 1024)} KB`,
            ),
          );
        }
        return next(new AppError(400, "invalid_upload", err.message));
      }
      next(err);
    });
  };

  router.post(
    "/",
    uploadLimiter,
    receiveFile,
    express.json({ limit: "256kb" }),
    async (req, res) => {
      const owner = ownerHashOf(res);
      let result;
      if (req.file) {
        result = await service.create(owner, { kind: "file", bytes: req.file.buffer });
      } else if (req.is("application/json")) {
        const { text } = ResumeTextInput.parse(req.body);
        result = await service.create(owner, { kind: "text", text });
      } else {
        throw new AppError(
          400,
          "invalid_upload",
          'Send a multipart field named "file" or JSON {"text": "..."}',
        );
      }
      res
        .status(result.created ? 202 : 200)
        .location(result.body.links.self)
        .json(result.body);
    },
  );

  router.get("/", async (_req, res) => {
    const items = await repo.listForOwner(ownerHashOf(res));
    res.json({ items: items.map((i) => ({ ...i, createdAt: i.createdAt.toISOString() })) });
  });

  router.get("/:id", async (req, res) => {
    const view = await repo.viewForOwner(parseId(req.params.id), ownerHashOf(res));
    if (!view) throw new AppError(404, "not_found", "Resume not found");
    res.setHeader("Cache-Control", "no-store");
    res.json(view);
  });

  router.delete("/:id", async (req, res) => {
    const removed = await service.remove(ownerHashOf(res), parseId(req.params.id));
    if (!removed) throw new AppError(404, "not_found", "Resume not found");
    res.status(204).end();
  });

  router.get("/:id/events", async (req, res) => {
    const id = parseId(req.params.id);
    const owner = ownerHashOf(res);
    const first = await repo.statusForOwner(id, owner);
    if (!first) throw new AppError(404, "not_found", "Resume not found");
    const release = streams.acquire(owner);

    res.writeHead(200, {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    });
    res.flushHeaders();

    let last: ResumeStatus | undefined;
    let closed = false;
    let seq = 0;
    const timers: NodeJS.Timeout[] = [];

    const close = () => {
      if (closed) return;
      closed = true;
      release();
      unsubscribe();
      timers.forEach(clearInterval);
      res.end();
    };

    const write = (event: string, data: unknown) => {
      if (closed) return;
      res.write(`id: ${++seq}\nevent: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };

    const emit = (row: {
      status: ResumeStatus;
      errorCode: string | null;
      errorMessage: string | null;
    }) => {
      if (row.status !== last) {
        last = row.status;
        const payload: ResumeEvent = {
          id,
          status: row.status,
          error: row.errorCode ? { code: row.errorCode, message: row.errorMessage ?? "" } : null,
        };
        write("status", payload);
      }
      if (TERMINAL_STATUSES.includes(row.status)) close();
    };

    const refresh = async () => {
      if (closed) return;
      try {
        const row = await repo.statusForOwner(id, owner);
        if (!row) {
          write("deleted", { id });
          return close();
        }
        emit(row);
      } catch (err) {
        req.log?.warn({ err }, "sse refresh failed");
      }
    };

    const unsubscribe = hub.subscribe(id, () => void refresh());
    req.on("close", close);
    timers.push(setInterval(() => !closed && res.write(": ping\n\n"), sse.heartbeatMs ?? 15_000));
    timers.push(setInterval(() => void refresh(), sse.pollMs ?? 5_000));
    timers.push(setTimeout(close, sse.maxMs ?? 10 * 60_000));
    emit(first);
  });

  return router;
}
