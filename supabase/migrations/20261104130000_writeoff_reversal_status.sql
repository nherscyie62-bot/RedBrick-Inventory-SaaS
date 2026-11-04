-- Align older installations with the existing write-off reversal workflow.
-- The migration runner applies this file atomically; no business rows change.
ALTER TABLE "writeoffs" DROP CONSTRAINT IF EXISTS "writeoffs_valid_status";
--> statement-breakpoint
ALTER TABLE "writeoffs" ADD CONSTRAINT "writeoffs_valid_status"
  CHECK ("status" IN ('pending_approval', 'posted', 'rejected', 'reversed'));
