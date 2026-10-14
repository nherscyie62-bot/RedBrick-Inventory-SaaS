import { Readable } from "node:stream";
import { and, eq, inArray } from "drizzle-orm";
import { Router, type IRouter, type Request, type Response } from "express";
import {
  CompleteUploadParams, CompleteUploadResponse, GetStoredObjectParams,
  RequestUploadUrlBody, RequestUploadUrlResponse,
} from "@workspace/api-zod";
import { db, storageUploadsTable } from "@workspace/db";
import { REDBRICK_TENANT_ID } from "../lib/tenant";
import { ObjectNotFoundError, ObjectStorageService, ObjectStorageUnavailableError } from "../lib/objectStorage";

const router: IRouter = Router();
const objectStorage = new ObjectStorageService();
const maxUploadBytes = 10 * 1024 * 1024;
const allowedTypes = new Set(["application/pdf", "image/jpeg", "image/png", "image/webp"]);

router.post("/storage/uploads/request-url", async (req: Request, res: Response): Promise<void> => {
  const parsed = RequestUploadUrlBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: parsed.error.message }); return; }
  const { name, size, contentType } = parsed.data;
  if (size > maxUploadBytes || !allowedTypes.has(contentType)) {
    res.status(400).json({ error: "Upload a PDF or image no larger than 10 MB" }); return;
  }
  try {
    const { uploadURL, objectPath } = await objectStorage.createUploadTicket({
      sizeBytes: size,
      contentType,
    });
    const [upload] = await db.insert(storageUploadsTable).values({
      tenantId: REDBRICK_TENANT_ID, objectPath, fileName: name.slice(0, 255),
      contentType, sizeBytes: size, status: "pending",
      uploadedByProfileId: res.locals.profileId as string,
    }).returning({ id: storageUploadsTable.id });
    res.json(RequestUploadUrlResponse.parse({ uploadId: upload.id, uploadURL, objectPath }));
  } catch (error) {
    req.log.error({ err: error }, "Failed to request a private evidence upload");
    res.status(500).json({ error: "Could not create an upload URL" });
  }
});

router.post("/storage/uploads/:uploadId/complete", async (req, res): Promise<void> => {
  const params = CompleteUploadParams.safeParse(req.params);
  if (!params.success) { res.status(400).json({ error: params.error.message }); return; }
  const [upload] = await db.select().from(storageUploadsTable).where(and(
    eq(storageUploadsTable.id, params.data.uploadId),
    eq(storageUploadsTable.tenantId, REDBRICK_TENANT_ID),
    eq(storageUploadsTable.uploadedByProfileId, res.locals.profileId as string),
  )).limit(1);
  if (!upload) { res.status(404).json({ error: "Upload not found" }); return; }
  if (upload.status === "ready" || upload.status === "used") {
    res.json(CompleteUploadResponse.parse({
      id: upload.id, objectPath: upload.objectPath, fileName: upload.fileName,
      contentType: upload.contentType, sizeBytes: upload.sizeBytes,
    }));
    return;
  }
  try {
    const metadata = await objectStorage.getObjectMetadata(upload.objectPath);
    const actualSize = metadata.sizeBytes;
    const actualType = metadata.contentType;
    if (actualSize !== upload.sizeBytes || actualSize > maxUploadBytes || actualType !== upload.contentType) {
      res.status(400).json({ error: "The uploaded file does not match its verified metadata" }); return;
    }
    const [ready] = await db.update(storageUploadsTable).set({ status: "ready" }).where(and(
      eq(storageUploadsTable.id, upload.id), eq(storageUploadsTable.status, "pending"),
    )).returning();
    if (!ready) { res.status(409).json({ error: "Upload is no longer available" }); return; }
    res.json(CompleteUploadResponse.parse({
      id: ready.id, objectPath: ready.objectPath, fileName: ready.fileName,
      contentType: ready.contentType, sizeBytes: ready.sizeBytes,
    }));
  } catch (error) {
    if (error instanceof ObjectNotFoundError) {
      res.status(409).json({ error: "The file has not finished uploading" }); return;
    }
    if (error instanceof ObjectStorageUnavailableError) {
      res.status(503).json({ error: error.message }); return;
    }
    req.log.error({ err: error }, "Failed to verify private evidence upload");
    res.status(500).json({ error: "Could not verify uploaded file" });
  }
});

router.get("/storage/objects/*objectPath", async (req, res): Promise<void> => {
  const raw = req.params.objectPath;
  const params = GetStoredObjectParams.safeParse({
    objectPath: Array.isArray(raw) ? raw.join("/") : raw,
  });
  if (!params.success) { res.status(400).json({ error: params.error.message }); return; }
  const objectPath = `/objects/${params.data.objectPath}`;
  const [upload] = await db.select().from(storageUploadsTable).where(and(
    eq(storageUploadsTable.objectPath, objectPath),
    eq(storageUploadsTable.tenantId, REDBRICK_TENANT_ID),
    inArray(storageUploadsTable.status, ["ready", "used"]),
  )).limit(1);
  if (!upload) { res.status(404).json({ error: "Object not found" }); return; }
  try {
    const response = await objectStorage.downloadObject(objectPath);
    response.headers.forEach((value, key) => res.setHeader(key, value));
    const safeName = upload.fileName.replace(/[\r\n"]/g, "_");
    res.setHeader("Content-Disposition", `inline; filename*=UTF-8''${encodeURIComponent(safeName)}`);
    if (response.body) {
      Readable.fromWeb(response.body as ReadableStream<Uint8Array>).pipe(res);
    } else res.end();
  } catch (error) {
    if (error instanceof ObjectNotFoundError) { res.status(404).json({ error: "Object not found" }); return; }
    if (error instanceof ObjectStorageUnavailableError) {
      res.status(503).json({ error: error.message }); return;
    }
    req.log.error({ err: error }, "Failed to serve private evidence document");
    res.status(500).json({ error: "Could not serve file" });
  }
});

export default router;
