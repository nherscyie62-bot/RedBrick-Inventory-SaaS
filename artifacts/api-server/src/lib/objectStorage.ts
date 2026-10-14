import { randomUUID } from "node:crypto";
import { Readable } from "node:stream";
import { BlobNotFoundError, get as getVercelBlob, head as headVercelBlob, issueSignedToken, presignUrl } from "@vercel/blob";
import { type File, Storage } from "@google-cloud/storage";

const SIDECAR_ENDPOINT = "http://127.0.0.1:1106";
const VERCEL_BLOB_OBJECT_PREFIX = "/objects/vercel-blob/uploads/";
const VERCEL_BLOB_OBJECT_PATH = /^\/objects\/vercel-blob\/uploads\/[0-9a-f-]{36}$/;

export const objectStorageClient = new Storage({
  credentials: {
    audience: "replit",
    subject_token_type: "access_token",
    token_url: `${SIDECAR_ENDPOINT}/token`,
    type: "external_account",
    credential_source: {
      url: `${SIDECAR_ENDPOINT}/credential`,
      format: { type: "json", subject_token_field_name: "access_token" },
    },
    universe_domain: "googleapis.com",
  },
  projectId: "",
});

export class ObjectNotFoundError extends Error {}
export class ObjectStorageUnavailableError extends Error {}

export class ObjectStorageService {
  async createUploadTicket(input: { sizeBytes: number; contentType: string }): Promise<{ uploadURL: string; objectPath: string }> {
    if (this.useVercelBlobForUploads()) {
      this.assertVercelBlobCredentials();
      const objectPath = `${VERCEL_BLOB_OBJECT_PREFIX}${randomUUID()}`;
      const pathname = objectPath.slice("/objects/".length);
      const validUntil = Date.now() + 15 * 60 * 1000;
      const signedToken = await issueSignedToken({
        pathname,
        operations: ["put"],
        validUntil,
        allowedContentTypes: [input.contentType],
        maximumSizeInBytes: input.sizeBytes,
      });
      const { presignedUrl } = await presignUrl(signedToken, {
        operation: "put",
        pathname,
        access: "private",
        validUntil,
        allowedContentTypes: [input.contentType],
        maximumSizeInBytes: input.sizeBytes,
        addRandomSuffix: false,
        allowOverwrite: false,
      });
      return { uploadURL: presignedUrl, objectPath };
    }

    const uploadURL = await this.getObjectEntityUploadURL();
    return { uploadURL, objectPath: this.normalizeObjectEntityPath(uploadURL) };
  }

  async getObjectEntityUploadURL(): Promise<string> {
    const fullPath = `${this.privateDir()}/uploads/${randomUUID()}`;
    const { bucketName, objectName } = parseObjectPath(fullPath);
    const response = await fetch(`${SIDECAR_ENDPOINT}/object-storage/signed-object-url`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        bucket_name: bucketName,
        object_name: objectName,
        method: "PUT",
        expires_at: new Date(Date.now() + 900_000).toISOString(),
      }),
      signal: AbortSignal.timeout(30_000),
    });
    if (!response.ok) throw new Error(`Failed to sign upload URL: ${response.status}`);
    const { signed_url: signedUrl } = await response.json() as { signed_url: string };
    return signedUrl;
  }

  normalizeObjectEntityPath(rawPath: string): string {
    const url = new URL(rawPath);
    let privateDir = this.privateDir();
    if (!privateDir.endsWith("/")) privateDir += "/";
    const objectPath = decodeURIComponent(url.pathname);
    if (!objectPath.startsWith(privateDir)) throw new Error("Upload URL is outside private object storage");
    return `/objects/${objectPath.slice(privateDir.length)}`;
  }

  async getObjectEntityFile(objectPath: string): Promise<File> {
    if (!objectPath.startsWith("/objects/uploads/")) throw new ObjectNotFoundError();
    this.assertReplitStorageAvailable();
    const { bucketName, objectName } = parseObjectPath(`${this.privateDir()}/${objectPath.slice("/objects/".length)}`);
    const file = objectStorageClient.bucket(bucketName).file(objectName);
    const [exists] = await file.exists();
    if (!exists) throw new ObjectNotFoundError();
    return file;
  }

  async getObjectMetadata(objectPath: string): Promise<{ sizeBytes: number; contentType: string }> {
    if (objectPath.startsWith("/objects/vercel-blob/")) {
      const pathname = this.vercelBlobPathname(objectPath);
      this.assertVercelBlobCredentials();
      try {
        const metadata = await headVercelBlob(pathname);
        return { sizeBytes: metadata.size, contentType: metadata.contentType };
      } catch (error) {
        if (error instanceof BlobNotFoundError) throw new ObjectNotFoundError();
        throw error;
      }
    }

    if (this.useVercelBlobForUploads()) {
      throw new ObjectStorageUnavailableError("This evidence file is still in Replit App Storage and must be migrated to Vercel Blob before it can be verified on Vercel.");
    }
    const file = await this.getObjectEntityFile(objectPath);
    const [metadata] = await file.getMetadata();
    return { sizeBytes: Number(metadata.size ?? 0), contentType: String(metadata.contentType ?? "") };
  }

  async downloadObject(objectPath: string): Promise<Response> {
    if (objectPath.startsWith("/objects/vercel-blob/")) {
      const pathname = this.vercelBlobPathname(objectPath);
      this.assertVercelBlobCredentials();
      let blob;
      try {
        blob = await getVercelBlob(pathname, { access: "private" });
      } catch (error) {
        if (error instanceof BlobNotFoundError) throw new ObjectNotFoundError();
        throw error;
      }
      if (!blob || blob.statusCode !== 200) throw new ObjectNotFoundError();
      const headers = new Headers({
        "Content-Type": blob.blob.contentType,
        "Content-Length": String(blob.blob.size),
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      });
      return new Response(blob.stream, { headers });
    }

    if (this.useVercelBlobForUploads()) {
      throw new ObjectStorageUnavailableError("This evidence file is still in Replit App Storage and must be migrated to Vercel Blob before it can be downloaded on Vercel.");
    }
    const file = await this.getObjectEntityFile(objectPath);
    const [metadata] = await file.getMetadata();
    const webStream = Readable.toWeb(file.createReadStream()) as ReadableStream;
    const headers = new Headers({
      "Content-Type": String(metadata.contentType ?? "application/octet-stream"),
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    });
    if (metadata.size) headers.set("Content-Length", String(metadata.size));
    return new Response(webStream, { headers });
  }

  private privateDir(): string {
    const dir = process.env.PRIVATE_OBJECT_DIR;
    if (!dir) throw new Error("Private object storage is not configured");
    return dir.replace(/\/+$/, "");
  }

  private useVercelBlobForUploads(): boolean {
    const configuredProvider = process.env.OBJECT_STORAGE_PROVIDER;
    if (configuredProvider === "vercel-blob") return true;
    if (configuredProvider === "replit") return false;
    if (configuredProvider !== undefined) {
      throw new ObjectStorageUnavailableError("OBJECT_STORAGE_PROVIDER must be either 'vercel-blob' or 'replit'.");
    }
    if (process.env.VERCEL === "1") return true;
    if (process.env.PRIVATE_OBJECT_DIR) return false;
    throw new ObjectStorageUnavailableError("Configure Vercel Blob or Replit App Storage before accepting uploads.");
  }

  private assertReplitStorageAvailable(): void {
    if (!process.env.PRIVATE_OBJECT_DIR) {
      throw new ObjectStorageUnavailableError("Replit App Storage is not available in this deployment.");
    }
  }

  private assertVercelBlobCredentials(): void {
    const hasOidc = !!process.env.VERCEL_OIDC_TOKEN && !!process.env.BLOB_STORE_ID;
    if (!hasOidc && !process.env.BLOB_READ_WRITE_TOKEN) {
      throw new ObjectStorageUnavailableError("Connect a private Vercel Blob store to this project before using uploads.");
    }
  }

  private vercelBlobPathname(objectPath: string): string {
    if (!VERCEL_BLOB_OBJECT_PATH.test(objectPath)) throw new ObjectNotFoundError();
    return objectPath.slice("/objects/".length);
  }
}

function parseObjectPath(path: string): { bucketName: string; objectName: string } {
  const parts = path.replace(/^\/+/, "").split("/");
  if (parts.length < 2) throw new Error("Invalid object path");
  return { bucketName: parts[0], objectName: parts.slice(1).join("/") };
}
