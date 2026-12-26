import type { ErrorRequestHandler } from "express";
import { logger } from "./logger.ts";

type RequestError = Error & {
  code?: unknown;
  status?: unknown;
  statusCode?: unknown;
  type?: unknown;
};

function getRequestErrorResponse(error: RequestError) {
  if (error.name === "MulterError") {
    if (error.code === "LIMIT_FILE_SIZE") {
      return {
        status: 413,
        code: "UPLOAD_TOO_LARGE",
        message: "Uploaded file is too large.",
      };
    }
    return {
      status: 400,
      code: "INVALID_UPLOAD",
      message: "The uploaded file could not be processed.",
    };
  }

  if (error.type === "entity.parse.failed") {
    return {
      status: 400,
      code: "INVALID_JSON",
      message: "Request body contains invalid JSON.",
    };
  }

  if (error.type === "entity.too.large") {
    return {
      status: 413,
      code: "REQUEST_TOO_LARGE",
      message: "Request body is too large.",
    };
  }

  const status = error.statusCode ?? error.status;
  if (typeof status === "number" && status >= 400 && status < 500) {
    return {
      status,
      code: status === 404 ? "NOT_FOUND" : "BAD_REQUEST",
      message:
        status === 404
          ? "Resource not found."
          : "Request could not be processed.",
    };
  }

  return {
    status: 500,
    code: "INTERNAL_SERVER_ERROR",
    message: "Internal server error.",
  };
}

/** Handles errors not already converted into a response by a controller. */
export const errorHandler: ErrorRequestHandler = (error, req, res, next) => {
  if (res.headersSent) {
    next(error);
    return;
  }

  const requestError =
    error instanceof Error
      ? (error as RequestError)
      : new Error("A non-Error value was thrown by request handling.");
  const response = getRequestErrorResponse(requestError);

  logger.error("Request failed", "express", {
    method: req.method,
    path: req.originalUrl,
    status: response.status,
    error,
  });

  res.status(response.status).json({
    success: false,
    message: response.message,
    error: { code: response.code },
  });
};
