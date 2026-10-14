---
name: Vercel evidence storage
description: Storage-provider split and migration constraint for uploaded exception evidence.
---

For RedBrick's Vercel deployment, new evidence uploads use a private Vercel Blob store; Replit development continues using Replit App Storage. Keep provider-specific object paths and do not silently fall back between stores.

**Why:** The user chose Vercel Blob for Vercel while keeping the app in development. Existing Replit uploads are stored separately and are not accessible to Vercel's serverless runtime.

**How to apply:** When changing upload/download flows or preparing Vercel deployment, preserve old Replit objects and plan an explicit migration for historical uploads. Verify migrated files before changing their stored paths or deleting the originals.
