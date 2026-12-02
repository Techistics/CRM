ALTER TABLE "forms"
  ADD COLUMN "assignment_mode" text NOT NULL DEFAULT 'office';

ALTER TABLE "leads"
  ADD COLUMN "form_id" uuid REFERENCES "forms"("id") ON DELETE SET NULL;
