import { createHash } from "node:crypto";
import type { ResumeCreated, ResumeStatus } from "@careerpath/contracts";
import { AppError } from "../../lib/errors";
import { sniffType, zipVerdict, type SourceType } from "./extraction/parse";
import type { ResumeRepository } from "./resumes.repository";

export type ExtractionQueue = {
  enqueue: (resumeId: string) => Promise<void>;
  cancel: (resumeId: string) => Promise<void>;
};

export type UploadInput = { kind: "file"; bytes: Buffer } | { kind: "text"; text: string };

export type ResumeServiceDeps = {
  repo: ResumeRepository;
  queue: ExtractionQueue;
  retentionDays: number;
};

function links(id: string) {
  return { self: `/api/resumes/${id}`, events: `/api/resumes/${id}/events` };
}

export function createResumeService({ repo, queue, retentionDays }: ResumeServiceDeps) {
  async function enqueueOrFail(id: string) {
    try {
      await queue.enqueue(id);
    } catch {
      await repo.markFailed(
        id,
        "queue_unavailable",
        "The extraction queue is unavailable, try again shortly",
      );
      throw new AppError(
        503,
        "queue_unavailable",
        "The extraction queue is unavailable, try again shortly",
      );
    }
  }

  return {
    async create(
      ownerHash: string,
      input: UploadInput,
    ): Promise<{ created: boolean; body: ResumeCreated }> {
      let bytes: Buffer;
      let sourceType: SourceType;
      if (input.kind === "file") {
        const sniffed = sniffType(input.bytes);
        if (!sniffed) {
          throw new AppError(415, "unsupported_file", "Upload a PDF, a DOCX or a plain-text file");
        }
        if (sniffed === "docx" && zipVerdict(input.bytes) === "too_large") {
          throw new AppError(
            413,
            "file_too_complex",
            "This DOCX expands too far to read safely; export it as a PDF instead",
          );
        }
        bytes = input.bytes;
        sourceType = sniffed;
      } else {
        bytes = Buffer.from(input.text, "utf8");
        sourceType = "text";
      }

      const sha256 = createHash("sha256").update(bytes).digest("hex");
      const expiresAt = new Date(Date.now() + retentionDays * 24 * 3600 * 1000);

      const existing = await repo.findByOwnerSha(ownerHash, sha256);
      if (existing && existing.status !== "failed") {
        return {
          created: false,
          body: {
            id: existing.id,
            status: existing.status,
            duplicate: true,
            links: links(existing.id),
          },
        };
      }
      if (existing) {
        await repo.resetForRetry(existing.id, { content: bytes, text: null, expiresAt });
        await enqueueOrFail(existing.id);
        return {
          created: true,
          body: { id: existing.id, status: "queued", duplicate: true, links: links(existing.id) },
        };
      }

      const row = await repo.insert({
        ownerHash,
        sourceType,
        sha256,
        sizeBytes: bytes.length,
        content: bytes,
        text: null,
        expiresAt,
      });
      if (!row) {
        const raced = await repo.findByOwnerSha(ownerHash, sha256);
        if (!raced) throw new AppError(409, "conflict", "Upload conflicted, try again");
        return {
          created: false,
          body: { id: raced.id, status: raced.status, duplicate: true, links: links(raced.id) },
        };
      }
      await enqueueOrFail(row.id);
      return {
        created: true,
        body: {
          id: row.id,
          status: row.status as ResumeStatus,
          duplicate: false,
          links: links(row.id),
        },
      };
    },

    async remove(ownerHash: string, id: string) {
      const deleted = await repo.deleteForOwner(id, ownerHash);
      if (!deleted) return false;
      await queue.cancel(id).catch(() => undefined);
      return true;
    },
  };
}

export type ResumeService = ReturnType<typeof createResumeService>;
