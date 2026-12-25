-- A tenth alert, "taskDone": told when something on To do is ticked done (DECISIONS 42). The list of
-- alerts whose recipients may be saved gets the new name; no row is changed. Safe to run twice.
ALTER TABLE "alert_recipients" DROP CONSTRAINT IF EXISTS "alert_recipients_alert_check";
ALTER TABLE "alert_recipients" ADD CONSTRAINT "alert_recipients_alert_check"
  CHECK ("alert" IN ('fileStuck', 'fileStill', 'lastDate', 'fundUsed', 'yearEnd', 'workDone', 'weekly', 'onTheWay', 'leftYet', 'taskDone'));
