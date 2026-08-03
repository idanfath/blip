export const downloadProviders = [
  "auto",
  "aria2c",
  "yt-dlp",
  "instaloader",
] as const;
export type DownloadProvider = (typeof downloadProviders)[number];

export const ytDlpMetadataFields = [
  "id",
  "title",
  "description",
  "uploader",
  "channel",
  "durationSeconds",
  "viewCount",
  "likeCount",
  "commentCount",
  "thumbnail",
  "webpageUrl",
  "uploadDate",
  "timestamp",
  "availability",
  "isLive",
  "tags",
  "categories",
  "formats",
  "comments",
] as const;

export type YtDlpMetadataField = (typeof ytDlpMetadataFields)[number];

export const defaultYtDlpMetadataFields: readonly YtDlpMetadataField[] = [
  "id",
  "title",
  "description",
  "uploader",
  "channel",
  "durationSeconds",
  "viewCount",
  "likeCount",
  "commentCount",
  "thumbnail",
  "webpageUrl",
  "uploadDate",
  "timestamp",
  "availability",
  "isLive",
  "tags",
  "categories",
];

export const instaloaderMetadataFields = [
  "shortcode",
  "mediaId",
  "caption",
  "title",
  "ownerUsername",
  "ownerId",
  "takenAt",
  "likeCount",
  "commentCount",
  "type",
  "isVideo",
  "mediaCount",
  "thumbnail",
  "videoUrl",
  "videoViewCount",
  "videoDuration",
  "hashtags",
  "mentions",
  "taggedUsers",
  "location",
  "media",
] as const;

export type InstaloaderMetadataField =
  (typeof instaloaderMetadataFields)[number];

export const defaultInstaloaderMetadataFields: readonly InstaloaderMetadataField[] = [
  "shortcode",
  "mediaId",
  "caption",
  "title",
  "ownerUsername",
  "ownerId",
  "takenAt",
  "likeCount",
  "commentCount",
  "type",
  "isVideo",
  "mediaCount",
  "thumbnail",
  "videoUrl",
  "videoViewCount",
  "videoDuration",
  "hashtags",
  "mentions",
  "taggedUsers",
  "location",
];

export type BaseDownloadRequest = {
  url: string;
  outputDir?: string;
};

export type Aria2cDownloadRequest = BaseDownloadRequest & {
  fileName?: string;
};

export type YtDlpMetadataOptions = {
  metadataFields?: readonly YtDlpMetadataField[];
  includeComments?: boolean;
  commentLimit?: number;
  cookiesFile?: string;
};

export type YtDlpDownloadRequest = BaseDownloadRequest &
  YtDlpMetadataOptions & {
    outputTemplate?: string;
    maxResolution?: number;
    writeMetadata?: boolean;
  };

export type YtDlpMetadataRequest = YtDlpMetadataOptions & BaseDownloadRequest;

export type InstaloaderMetadataOptions = {
  metadataFields?: readonly InstaloaderMetadataField[];
  username?: string;
  sessionFile?: string;
};

export type InstaloaderDownloadRequest = BaseDownloadRequest &
  InstaloaderMetadataOptions & {
    writeMetadata?: boolean;
  };

export type InstaloaderMetadataRequest =
  InstaloaderMetadataOptions & BaseDownloadRequest;

export type DownloadRequest =
  | (BaseDownloadRequest & {
      provider?: "auto";
    })
  | (Aria2cDownloadRequest & {
      provider: "aria2c";
    })
  | (YtDlpDownloadRequest & {
      provider: "yt-dlp";
    })
  | (InstaloaderDownloadRequest & {
      provider: "instaloader";
    });

export type Aria2cDownloadResult = {
  provider: "aria2c";
  outputDir: string;
  outputPath?: string;
  durationMs: number;
};

export type YtDlpComment = {
  id?: string;
  text?: string;
  author?: string;
  authorId?: string;
  timestamp?: number;
  likeCount?: number;
  parent?: string;
};

export type YtDlpFormat = {
  id?: string;
  extension?: string;
  resolution?: string;
  width?: number;
  height?: number;
  fps?: number;
  videoCodec?: string;
  audioCodec?: string;
  protocol?: string;
  fileSize?: number;
};

export type YtDlpMetadata = {
  id?: string;
  title?: string;
  description?: string;
  uploader?: string;
  channel?: string;
  durationSeconds?: number;
  viewCount?: number;
  likeCount?: number;
  commentCount?: number;
  thumbnail?: string;
  webpageUrl?: string;
  uploadDate?: string;
  timestamp?: number;
  availability?: string;
  isLive?: boolean;
  tags?: string[];
  categories?: string[];
  formats?: YtDlpFormat[];
  comments?: YtDlpComment[];
};

export type YtDlpMetadataResult = {
  provider: "yt-dlp";
  metadata: YtDlpMetadata;
  outputPath?: string;
  durationMs: number;
};

export type YtDlpDownloadResult = {
  provider: "yt-dlp";
  outputDir: string;
  outputPaths: string[];
  metadata?: YtDlpMetadata;
  metadataFileWritten?: boolean;
  durationMs: number;
};

export type InstaloaderMediaItem = {
  index: number;
  type?: string;
  isVideo?: boolean;
  thumbnail?: string;
  videoUrl?: string;
};

export type InstaloaderLocation = {
  id?: string;
  name?: string;
  slug?: string;
};

export type InstaloaderMetadata = {
  shortcode?: string;
  mediaId?: string;
  caption?: string;
  title?: string;
  ownerUsername?: string;
  ownerId?: string;
  takenAt?: number;
  likeCount?: number;
  commentCount?: number;
  type?: string;
  isVideo?: boolean;
  mediaCount?: number;
  thumbnail?: string;
  videoUrl?: string;
  videoViewCount?: number;
  videoDuration?: number;
  hashtags?: string[];
  mentions?: string[];
  taggedUsers?: string[];
  location?: InstaloaderLocation;
  media?: InstaloaderMediaItem[];
};

export type InstaloaderMetadataResult = {
  provider: "instaloader";
  metadata: InstaloaderMetadata;
  outputPath?: string;
  durationMs: number;
};

export type InstaloaderDownloadResult = {
  provider: "instaloader";
  outputDir: string;
  outputPaths: string[];
  metadata?: InstaloaderMetadata;
  metadataFileWritten?: boolean;
  durationMs: number;
};

export type DownloadResult =
  | Aria2cDownloadResult
  | YtDlpDownloadResult
  | InstaloaderDownloadResult;

export type Aria2cDiagnostic = {
  name: "aria2c";
  ok: boolean;
  configuredBinary: string;
  resolvedPath?: string;
  version?: string;
  error?: string;
};

export type YtDlpDiagnostic = {
  name: "yt-dlp";
  ok: boolean;
  configuredBinary: string;
  resolvedPath?: string;
  version?: string;
  error?: string;
  warnings: string[];
};

export type InstaloaderDiagnostic = {
  name: "instaloader";
  ok: boolean;
  configuredBinary: string;
  resolvedPath?: string;
  version?: string;
  error?: string;
  warnings: string[];
};
