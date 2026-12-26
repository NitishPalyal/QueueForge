import type { Request, Response } from "express";
import { afterEach, describe, expect, it, vi } from "vitest";
import { errorHandler } from "../../src/shared/error.middleware.ts";

afterEach(() => vi.restoreAllMocks());

function createResponse() {
  const response = {
    headersSent: false,
    status: vi.fn(),
    json: vi.fn(),
  };
  response.status.mockReturnValue(response);
  return response;
}

describe("Express error handler", () => {
  it("returns a consistent client response for invalid JSON", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const response = createResponse();
    const request = { method: "POST", originalUrl: "/api/jobs" } as Request;
    const error = Object.assign(new SyntaxError("parser detail"), {
      type: "entity.parse.failed",
      status: 400,
    });

    errorHandler(error, request, response as unknown as Response, vi.fn());

    expect(response.status).toHaveBeenCalledWith(400);
    expect(response.json).toHaveBeenCalledWith({
      success: false,
      message: "Request body contains invalid JSON.",
      error: { code: "INVALID_JSON" },
    });
  });

  it("returns a safe 500 response without exposing the internal error", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const response = createResponse();
    const request = { method: "GET", originalUrl: "/api/jobs" } as Request;

    errorHandler(
      new Error("Database password=do-not-show"),
      request,
      response as unknown as Response,
      vi.fn(),
    );

    expect(response.status).toHaveBeenCalledWith(500);
    expect(response.json).toHaveBeenCalledWith({
      success: false,
      message: "Internal server error.",
      error: { code: "INTERNAL_SERVER_ERROR" },
    });
  });

  it("maps oversized Multer uploads to HTTP 413", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const response = createResponse();
    const error = Object.assign(new Error("File too large"), {
      name: "MulterError",
      code: "LIMIT_FILE_SIZE",
    });

    errorHandler(
      error,
      { method: "POST", originalUrl: "/api/image" } as Request,
      response as unknown as Response,
      vi.fn(),
    );

    expect(response.status).toHaveBeenCalledWith(413);
    expect(response.json).toHaveBeenCalledWith({
      success: false,
      message: "Uploaded file is too large.",
      error: { code: "UPLOAD_TOO_LARGE" },
    });
  });
});
