export const downloadProviders = [
  "auto",
  "aria2c",
  "yt-dlp",
  "instaloader",
  "tikwm",
  "btch",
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

export const defaultInstaloaderMetadataFields: readonly InstaloaderMetadataField[] =
  [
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

export type MediaItemRange = {
  start: number;
  end: number;
};

export type MediaItemSelectionOptions = {
  itemSelection?: readonly MediaItemRange[];
  itemExclusion?: readonly MediaItemRange[];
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
  MediaItemSelectionOptions &
  InstaloaderMetadataOptions & {
    writeMetadata?: boolean;
  };

export type InstaloaderMetadataRequest = InstaloaderMetadataOptions &
  BaseDownloadRequest;

export const tikwmVideoQualities = ["hd", "standard", "watermarked"] as const;
export type TikwmVideoQuality = (typeof tikwmVideoQualities)[number];

export type TikwmDownloadRequest = BaseDownloadRequest &
  MediaItemSelectionOptions & {
    videoQuality?: TikwmVideoQuality;
    writeMetadata?: boolean;
    downloadMusic?: boolean;
    musicOnly?: boolean;
  };

export type TikwmMetadataRequest = BaseDownloadRequest;

export const btchPlatforms = ["xiaohongshu", "threads", "spotify"] as const;
export type BtchPlatform = (typeof btchPlatforms)[number];

export type BtchDownloadRequest = BaseDownloadRequest &
  MediaItemSelectionOptions & {
    writeMetadata?: boolean;
  };

export type BtchMetadataRequest = BaseDownloadRequest;

export type DownloadRequest =
  | (BaseDownloadRequest &
      MediaItemSelectionOptions & {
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
    })
  | (TikwmDownloadRequest & {
      provider: "tikwm";
    })
  | (BtchDownloadRequest & {
      provider: "btch";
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

export type TikwmAuthor = {
  id?: string;
  username?: string;
  nickname?: string;
  avatar?: string;
};

export type TikwmVideo = {
  standardUrl?: string;
  watermarkedUrl?: string;
  hdUrl?: string;
  standardSize?: number;
  watermarkedSize?: number;
  hdSize?: number;
};

export type TikwmImage = {
  index: number;
  url: string;
};

export type TikwmMusic = {
  id?: string;
  title?: string;
  author?: string;
  album?: string;
  durationSeconds?: number;
  original?: boolean;
  cover?: string;
  url: string;
};

export type TikwmEngagement = {
  views?: number;
  likes?: number;
  comments?: number;
  shares?: number;
  downloads?: number;
  collects?: number;
};

type TikwmMetadataBase = {
  platform: "tiktok";
  postId: string;
  isStory: boolean;
  caption?: string;
  contentDescription?: string[];
  region?: string;
  durationSeconds?: number;
  createdAt?: number;
  cover?: string;
  dynamicCover?: string;
  originalCover?: string;
  author?: TikwmAuthor;
  music?: TikwmMusic;
  engagement?: TikwmEngagement;
};

export type TikwmMetadata = TikwmMetadataBase &
  (
    | {
        mediaType: "video";
        images: [];
        video: TikwmVideo;
      }
    | {
        mediaType: "carousel";
        images: TikwmImage[];
        video?: never;
      }
  );

export type TikwmMetadataResult = {
  provider: "tikwm";
  metadata: TikwmMetadata;
  outputPath?: string;
  durationMs: number;
};

export type TikwmDownloadResult = {
  provider: "tikwm";
  outputDir: string;
  outputPaths: string[];
  metadata?: TikwmMetadata;
  metadataFileWritten?: boolean;
  durationMs: number;
};

export type BtchXiaohongshuAuthor = {
  id?: string;
  nickname?: string;
  avatar?: string;
  profileUrl?: string;
};

export type BtchXiaohongshuEngagement = {
  likes?: number;
  comments?: number;
  collects?: number;
  shares?: number;
};

export type BtchXiaohongshuDownload = {
  quality?: string;
  url: string;
};

export type BtchXiaohongshuMetadata = {
  platform: "xiaohongshu";
  noteId?: string;
  author?: BtchXiaohongshuAuthor;
  title?: string;
  description?: string;
  keywords?: string;
  duration?: string;
  engagement?: BtchXiaohongshuEngagement;
  images: string[];
  downloads: BtchXiaohongshuDownload[];
};

export type BtchThreadsMediaItem = {
  type: "image" | "video";
  url: string;
  thumbnail?: string;
};

export type BtchThreadsMetadata = {
  platform: "threads";
  type: "image" | "video";
  image?: string;
  video?: string;
  downloadUrl?: string;
  media: BtchThreadsMediaItem[];
};

export type BtchSpotifyFormat = {
  url: string;
  fileSize?: string | number;
  quality?: string;
  audioCodec?: string;
  extension?: string;
  protocol?: string;
};

export type BtchSpotifyMetadata = {
  platform: "spotify";
  title?: string;
  thumbnail?: string;
  durationSeconds?: number;
  formats: BtchSpotifyFormat[];
};

export type BtchMetadata =
  | BtchXiaohongshuMetadata
  | BtchThreadsMetadata
  | BtchSpotifyMetadata;

export type BtchMetadataResult = {
  provider: "btch";
  platform: BtchPlatform;
  metadata: BtchMetadata;
  outputPath?: string;
  durationMs: number;
};

export type BtchDownloadResult = {
  provider: "btch";
  platform: BtchPlatform;
  outputDir: string;
  outputPaths: string[];
  metadata?: BtchMetadata;
  metadataFileWritten?: boolean;
  durationMs: number;
};

export type DownloadResult =
  | Aria2cDownloadResult
  | YtDlpDownloadResult
  | InstaloaderDownloadResult
  | TikwmDownloadResult
  | BtchDownloadResult;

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
