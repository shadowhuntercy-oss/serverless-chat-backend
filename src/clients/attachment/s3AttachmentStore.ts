import {
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

/** Presigned URL and its lifetime in seconds. */
export interface PresignedUrl {
  url: string;
  expiresIn: number;
}

export interface AttachmentStorePort {
  /**
   * A URL the client can PUT to. `Content-Type` is fixed to
   * `application/octet-stream` because the (optionally encrypted) bytes are an
   * opaque container, not the original image type.
   */
  createUploadUrl(input: {
    key: string;
    size: number;
    mimeType: string;
  }): Promise<PresignedUrl & { headers: Record<string, string> }>;
  createDownloadUrl(key: string): Promise<PresignedUrl>;
}

const DEFAULT_EXPIRES_IN = 15 * 60;
const UPLOAD_CONTENT_TYPE = "application/octet-stream";

function resolveBucket(): string | undefined {
  return (
    process.env.ATTACHMENTS_BUCKET ||
    process.env.ARTIFACTS_BUCKET ||
    process.env.S3_BUCKET_NAME ||
    process.env.S3_BUCKET ||
    undefined
  );
}

/**
 * S3-backed attachment storage. Returns null when no bucket is configured so
 * local development and tests can run without AWS credentials.
 */
export function createS3AttachmentStore(): AttachmentStorePort | null {
  const bucket = resolveBucket();
  if (!bucket) return null;

  const region =
    process.env.S3_BUCKET_REGION ||
    process.env.AWS_REGION ||
    process.env.REGION ||
    "ap-southeast-2";
  const endpoint = process.env.S3_ENDPOINT || undefined;

  const client = new S3Client({
    region,
    ...(endpoint ? { endpoint } : {}),
  });

  return {
    async createUploadUrl(input) {
      const command = new PutObjectCommand({
        Bucket: bucket,
        Key: input.key,
        ContentType: UPLOAD_CONTENT_TYPE,
      });
      const url = await getSignedUrl(client as never, command as never, {
        expiresIn: DEFAULT_EXPIRES_IN,
      });
      return {
        url,
        expiresIn: DEFAULT_EXPIRES_IN,
        headers: { "Content-Type": UPLOAD_CONTENT_TYPE },
      };
    },

    async createDownloadUrl(key) {
      const command = new GetObjectCommand({
        Bucket: bucket,
        Key: key,
        ResponseContentType: UPLOAD_CONTENT_TYPE,
      });
      const url = await getSignedUrl(client as never, command as never, {
        expiresIn: DEFAULT_EXPIRES_IN,
      });
      return { url, expiresIn: DEFAULT_EXPIRES_IN };
    },
  };
}