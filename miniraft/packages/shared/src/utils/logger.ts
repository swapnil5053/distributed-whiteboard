/**
 * Structured Logger
 *
 * A lightweight structured logger that outputs JSON in production
 * and human-readable format in development. Designed to be compatible
 * with log aggregation tools (CloudWatch, Datadog) in Phase 5.
 */

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

export interface LogContext {
  [key: string]: unknown;
}

export interface LoggerEntry {
  level: LogLevel;
  message: string;
  timestamp: string;
  context?: LogContext;
}

const LEVEL_PRIORITY: Record<LogLevel, number> = {
  debug: 0,
  info: 1,
  warn: 2,
  error: 3,
};

// ANSI colors for dev mode
const COLORS: Record<LogLevel, string> = {
  debug: '\x1b[36m', // cyan
  info: '\x1b[32m',  // green
  warn: '\x1b[33m',  // yellow
  error: '\x1b[31m', // red
};
const RESET = '\x1b[0m';

export class Logger {
  private readonly prefix: string;
  private readonly minLevel: LogLevel;
  private readonly isJson: boolean;

  constructor(prefix: string, minLevel: LogLevel = 'info') {
    this.prefix = prefix;
    this.minLevel = minLevel;
    this.isJson = process.env.LOG_FORMAT === 'json';
  }

  private shouldLog(level: LogLevel): boolean {
    return LEVEL_PRIORITY[level] >= LEVEL_PRIORITY[this.minLevel];
  }

  private write(level: LogLevel, message: string, context?: LogContext): void {
    if (!this.shouldLog(level)) return;

    const entry: LoggerEntry = {
      level,
      message: `[${this.prefix}] ${message}`,
      timestamp: new Date().toISOString(),
      ...(context && { context }),
    };

    if (this.isJson) {
      process.stdout.write(JSON.stringify(entry) + '\n');
    } else {
      const color = COLORS[level];
      const ctx = context ? ` ${JSON.stringify(context)}` : '';
      console.log(
        `${color}[${entry.timestamp}] [${level.toUpperCase()}] ${entry.message}${ctx}${RESET}`
      );
    }
  }

  debug(message: string, context?: LogContext): void {
    this.write('debug', message, context);
  }

  info(message: string, context?: LogContext): void {
    this.write('info', message, context);
  }

  warn(message: string, context?: LogContext): void {
    this.write('warn', message, context);
  }

  error(message: string, context?: LogContext): void {
    this.write('error', message, context);
  }

  /** Create a child logger with an extended prefix */
  child(subPrefix: string): Logger {
    return new Logger(`${this.prefix}:${subPrefix}`, this.minLevel);
  }
}

/** Factory — creates a logger for a given module */
export function createLogger(prefix: string): Logger {
  const level = (process.env.LOG_LEVEL as LogLevel | undefined) ?? 'info';
  return new Logger(prefix, level);
}
