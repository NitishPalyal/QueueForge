/**
 * Centralized logger utility for the application.
 *
 * Provides a consistent logging interface across all modules.
 * Can be extended to support multiple transports (file, external services, etc.)
 * in the future.
 *
 * Emits only warnings and errors suitable for production diagnostics.
 */

type LogLevel = "warn" | "error";

interface LogEntry {
  timestamp: string;
  level: LogLevel;
  message: string;
  context?: string;
  data?: unknown;
}

/**
 * Formats a log entry for console output.
 */
function formatLogEntry(entry: any): string {
  const levelUpper = entry.level.toUpperCase().padEnd(5);
  const timestamp = entry.timestamp;
  const context = entry.context ? ` [${entry.context}]` : "";
  const message = entry.message;

  return `${timestamp} ${levelUpper}${context} ${message}`;
}

/**
 * Gets the color code for the log level (for terminal output).
 */
function getLevelColor(level: LogLevel): string {
  const colors: Record<LogLevel, string> = {
    warn: "\x1b[33m", // Yellow
    error: "\x1b[31m", // Red
  };
  return colors[level];
}

const SENSITIVE_LOG_KEY =
  /authorization|token|secret|password|credential|api[_-]?key/i;

function redactSensitiveText(value: string): string {
  return value
    .replace(/\bBearer\s+[^\s]+/gi, "Bearer [REDACTED]")
    .replace(
      /\b([A-Z0-9_]*(?:TOKEN|SECRET|PASSWORD|CREDENTIAL|API[_-]?KEY|AUTHORIZATION)[A-Z0-9_]*)\s*[:=]\s*(?:"[^"]*"|'[^']*'|[^,\s;&}]+)/gi,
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
  const apiError = error as Error & {
    code?: unknown;
    status?: unknown;
    response?: { status?: unknown; data?: unknown };
  };
  const details: Record<string, unknown> = {
    message: sanitizeLogValue(error.message, depth + 1),
  };

  if (typeof apiError.code === "string" || typeof apiError.code === "number") {
    details.code = apiError.code;
  }

  const status = apiError.response?.status ?? apiError.status;
  if (typeof status === "string" || typeof status === "number") {
    details.status = status;
  }

  if (apiError.response?.data !== undefined) {
    details.response = sanitizeLogValue(apiError.response.data, depth + 1);
  }

  return details;
}

/**
 * Main logger object with methods for each log level.
 */
export const logger = {
  /**
   * Warn level - warning messages for potentially problematic situations.
   * Reports potentially problematic situations.
   */
  warn(message: string, context?: string, data?: unknown): void {
    const entry = {
      timestamp: new Date().toISOString(),
      level: "warn" as const,
      message,
      context,
      data,
    };

    const color = getLevelColor("warn");
    const reset = "\x1b[0m";
    console.warn(`${color}${formatLogEntry(entry)}${reset}`, data || "");
  },

  /**
   * Error level - error messages for failures and exceptions.
   * Reports failures and exceptions.
   */
  error(message: string, context?: string, error?: unknown): void {
    const entry = {
      timestamp: new Date().toISOString(),
      level: "error" as const,
      message,
      context,
      data: error instanceof Error ? error.message : error,
    };

    const color = getLevelColor("error");
    const reset = "\x1b[0m";
    const safeDetails =
      error instanceof Error ? getErrorDetails(error) : sanitizeLogValue(error);
    console.error(`${color}${formatLogEntry(entry)}${reset}`, safeDetails ?? "");
  },
};
