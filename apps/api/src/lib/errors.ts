import type { ErrorRequestHandler, RequestHandler } from "express";
import type { ApiError } from "@careerpath/contracts";
import { ZodError } from "zod";

export class AppError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = "AppError";
  }
}

export const notFound: RequestHandler = (req, _res, next) => {
  next(new AppError(404, "not_found", `No route for ${req.method} ${req.path}`));
};

export const errorHandler: ErrorRequestHandler = (err, req, res, _next) => {
  const requestId = typeof req.id === "string" ? req.id : undefined;
  let body: ApiError;
  let status: number;

  if (err instanceof AppError) {
    status = err.status;
    body = { error: { code: err.code, message: err.message, requestId, details: err.details } };
  } else if (err instanceof ZodError) {
    status = 400;
    body = {
      error: {
        code: "invalid_request",
        message: "Request validation failed",
        requestId,
        details: err.issues.map((issue) => ({
          path: issue.path.join("."),
          message: issue.message,
        })),
      },
    };
  } else if (err?.type === "entity.parse.failed") {
    status = 400;
    body = { error: { code: "invalid_json", message: "Body is not valid JSON", requestId } };
  } else {
    status = 500;
    req.log?.error({ err }, "unhandled error");
    body = { error: { code: "internal", message: "Something went wrong", requestId } };
  }

  res.status(status).json(body);
};
