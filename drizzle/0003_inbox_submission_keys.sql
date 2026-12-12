ALTER TABLE "book_orders" ADD COLUMN "submission_key" uuid;--> statement-breakpoint
ALTER TABLE "contact_enquiries" ADD COLUMN "submission_key" uuid;--> statement-breakpoint
CREATE UNIQUE INDEX "book_orders_submission_key" ON "book_orders" USING btree ("submission_key");--> statement-breakpoint
CREATE UNIQUE INDEX "contact_enquiries_submission_key" ON "contact_enquiries" USING btree ("submission_key");