/**
 * Centralized console logger used by the API and queue workers.
 * Log values are sanitized before they are written to stdout or stderr.
 */

type LogLevel = "warn" | "error";

interface LogEntry {
  timestamp: string;
  level: LogLevel;
  message: string;
  context?: string;
}

type ErrorWithDetails = Error & {
  code?: unknown;
  Code?: unknown;
  status?: unknown;
  statusCode?: unknown;
  response?: { status?: unknown; data?: unknown };
  $metadata?: { httpStatusCode?: unknown; requestId?: unknown };
  cause?: unknown;
};

const SENSITIVE_LOG_KEY =
  /authorization|cookie|token|jwt|secret|password|credential|prompt|body|raw|requestdata|api[_-]?key|app[_-]?key|application[_-]?key|access[_-]?key|private[_-]?key|database[_-]?url|db[_-]?url|connection[_-]?string/i;

function redactSensitiveText(value: string): string {
  return value
    .replace(/\bBearer\s+[^\s,;]+/gi, "Bearer [REDACTED]")
    .replace(/\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g, "[REDACTED JWT]")
    .replace(/\bya29\.[A-Za-z0-9._-]+/g, "[REDACTED OAUTH TOKEN]")
    .replace(/\bAIza[A-Za-z0-9_-]{20,}\b/g, "[REDACTED API KEY]")
    .replace(/\bAKIA[0-9A-Z]{16}\b/g, "[REDACTED ACCESS KEY]")
    .replace(/\b(postgres(?:ql)?:\/\/)[^:\s/@]+:[^@\s/]+@/gi, "$1[REDACTED]@")
    .replace(
      /\b(cookie|authorization|prompt|body|raw|[A-Z0-9_]*(?:TOKEN|JWT|SECRET|PASSWORD|CREDENTIAL|API[_-]?KEY|APP[_-]?KEY|APPLICATION[_-]?KEY|ACCESS[_-]?KEY|PRIVATE[_-]?KEY|DATABASE[_-]?URL|DB[_-]?URL|CONNECTION[_-]?STRING)[A-Z0-9_]*)\s*[:=]\s*(?:"[^"]*"|'[^']*'|[^,\s;&}]+)/gi,
      "$1=[REDACTED]",
    );
}

function sanitizeLogValue(value: unknown, depth = 0): unknown {
  if (depth >= 8) return "[truncated]";
  if (typeof value === "string") return redactSensitiveText(value);
  if (value instanceof Error) return getErrorDetails(value, depth + 1);
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeLogValue(item, depth + 1));
  }
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [
        key,
        SENSITIVE_LOG_KEY.test(key)
          ? "[REDACTED]"
          : sanitizeLogValue(item, depth + 1),
      ]),
    );
  }
  return value;
}

function getErrorDetails(error: Error, depth = 0): Record<string, unknown> {
  const detailsError = error as ErrorWithDetails;
  const details: Record<string, unknown> = {
    name: redactSensitiveText(error.name),
    message: sanitizeLogValue(error.message, depth + 1),
  };

  const code = detailsError.code ?? detailsError.Code;
  if (typeof code === "string" || typeof code === "number") {
    details.code = sanitizeLogValue(code, depth + 1);
  }

  const status =
    detailsError.response?.status ??
    detailsError.statusCode ??
    detailsError.status ??
    detailsError.$metadata?.httpStatusCode;
  if (typeof status === "string" || typeof status === "number") {
    details.status = status;
  }

  if (detailsError.response?.data !== undefined) {
    details.response = sanitizeLogValue(detailsError.response.data, depth + 1);
  }

  if (detailsError.$metadata) {
    details.metadata = sanitizeLogValue(detailsError.$metadata, depth + 1);
  }

  if (error.stack) {
    details.stack = sanitizeLogValue(error.stack, depth + 1);
  }

  if (detailsError.cause !== undefined) {
    details.cause = sanitizeLogValue(detailsError.cause, depth + 1);
  }

  return details;
}

function formatLogEntry(entry: LogEntry): string {
  const level = entry.level.toUpperCase();
  const context = entry.context ? ` [${entry.context}]` : "";
  return `${entry.timestamp} ${level}${context} ${entry.message}`;
}

function writeLog(level: LogLevel, message: string, context?: string, data?: unknown) {
  const entry: LogEntry = {
    timestamp: new Date().toISOString(),
    level,
    message: redactSensitiveText(message),
    ...(context ? { context: redactSensitiveText(context) } : {}),
  };
  const line = formatLogEntry(entry);
  const safeDetails = sanitizeLogValue(data);

  if (level === "warn") {
    console.warn(line, safeDetails ?? "");
  } else {
    console.error(line, safeDetails ?? "");
  }
}

/** Main logger object. Its method signatures remain compatible with callers. */
export const logger = {
  warn(message: string, context?: string, data?: unknown): void {
    writeLog("warn", message, context, data);
  },

  error(message: string, context?: string, error?: unknown): void {
    writeLog("error", message, context, error);
  },
};
