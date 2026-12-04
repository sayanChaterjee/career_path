import { UnrecoverableError, type Job } from "bullmq";
import type { Logger } from "pino";
import { ExtractionError, parseDocument } from "../modules/resumes/extraction/parse";
import {
  prepareText,
  runPipeline,
  type PipelineDeps,
  type PreparedText,
} from "../modules/resumes/extraction/pipeline";
import type { ResumeRepository } from "../modules/resumes/resumes.repository";
import type { ExtractionJob, ExtractionProgress } from "./queues";

export type ExtractionProcessorDeps = {
  repo: ResumeRepository;
  pipeline: Omit<PipelineDeps, "allowKeywordFallback" | "onStage">;
  logger: Logger;
};

export type ExtractionOutcome = { status: "succeeded" | "skipped"; skills?: number; mode?: string };

export function createExtractionProcessor({ repo, pipeline, logger }: ExtractionProcessorDeps) {
  return async function process(job: Job<ExtractionJob>): Promise<ExtractionOutcome> {
    const { resumeId } = job.data;
    const log = logger.child({ resumeId, jobId: job.id, attempt: job.attemptsMade + 1 });
    const maxAttempts = job.opts.attempts ?? 1;
    const lastAttempt = job.attemptsMade + 1 >= maxAttempts;

    const stage = async (status: ExtractionProgress["status"]) => {
      await repo.setStatus(resumeId, status, job.attemptsMade + 1);
      await job.updateProgress({ status } satisfies ExtractionProgress);
    };

    const row = await repo.loadForProcessing(resumeId);
    if (!row) {
      log.info("resume was deleted before processing");
      return { status: "skipped" };
    }

    try {
      let prepared: PreparedText;
      if (row.text) {
        prepared = {
          text: row.text,
          truncated: row.stats?.truncated ?? false,
          redactions: row.stats?.redactions ?? 0,
        };
      } else {
        await stage("parsing");
        if (!row.content)
          throw new ExtractionError("missing_content", "The uploaded file is no longer available");
        const parsed = await parseDocument(row.content, row.sourceType);
        prepared = prepareText(parsed.text);
        await repo.saveText(resumeId, prepared.text, parsed.pageCount, {
          truncated: prepared.truncated,
          redactions: prepared.redactions,
        });
      }

      const result = await runPipeline(prepared, {
        ...pipeline,
        allowKeywordFallback: lastAttempt,
        onStage: (s) => stage(s),
      });
      if (result.llmErrors.length > 0)
        log.warn({ errors: result.llmErrors }, "llm provider errors");

      await repo.saveResult(resumeId, result);
      log.info(
        {
          mode: result.mode,
          skills: result.skills.length,
          stats: result.stats,
          timings: result.timings,
          llm: result.llm,
        },
        "resume extracted",
      );
      return { status: "succeeded", skills: result.skills.length, mode: result.mode };
    } catch (err) {
      const known = err instanceof ExtractionError;
      const final = (known && !err.retryable) || lastAttempt;
      log.warn({ err, final }, "extraction attempt failed");
      if (!final) throw err;
      const code = known ? err.code : "internal";
      const message = known ? err.message : "Extraction failed unexpectedly";
      await repo.markFailed(resumeId, code, message);
      throw new UnrecoverableError(`${code}: ${message}`);
    }
  };
}
