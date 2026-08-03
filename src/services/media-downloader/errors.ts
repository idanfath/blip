export class Aria2cNotFoundError extends Error {
  readonly code = "ARIA2C_NOT_FOUND";

  constructor(readonly binary: string) {
    super(`aria2c executable not found: ${binary}`);
    this.name = "Aria2cNotFoundError";
  }
}

export class Aria2cProcessError extends Error {
  readonly code = "ARIA2C_PROCESS_FAILED";

  constructor(
    message: string,
    readonly exitCode?: number,
    readonly stderr?: string,
  ) {
    super(message);
    this.name = "Aria2cProcessError";
  }
}

export class YtDlpNotFoundError extends Error {
  readonly code = "YTDLP_NOT_FOUND";

  constructor(readonly binary: string) {
    super(`yt-dlp executable not found: ${binary}`);
    this.name = "YtDlpNotFoundError";
  }
}

export class YtDlpProcessError extends Error {
  readonly code = "YTDLP_PROCESS_FAILED";

  constructor(
    message: string,
    readonly exitCode?: number,
    readonly stderr?: string,
  ) {
    super(message);
    this.name = "YtDlpProcessError";
  }
}

export class InstaloaderNotFoundError extends Error {
  readonly code = "INSTALOADER_NOT_FOUND";

  constructor(readonly binary: string) {
    super(`instaloader executable not found: ${binary}`);
    this.name = "InstaloaderNotFoundError";
  }
}

export class InstaloaderAuthenticationError extends Error {
  readonly code = "INSTALOADER_AUTHENTICATION_FAILED";

  constructor(
    message: string,
    readonly exitCode?: number,
    readonly stderr?: string,
  ) {
    super(message);
    this.name = "InstaloaderAuthenticationError";
  }
}

export class InstaloaderProcessError extends Error {
  readonly code = "INSTALOADER_PROCESS_FAILED";

  constructor(
    message: string,
    readonly exitCode?: number,
    readonly stderr?: string,
  ) {
    super(message);
    this.name = "InstaloaderProcessError";
  }
}

export class InstaloaderOutputError extends Error {
  readonly code = "INSTALOADER_OUTPUT_INVALID";

  constructor(message: string) {
    super(message);
    this.name = "InstaloaderOutputError";
  }
}
