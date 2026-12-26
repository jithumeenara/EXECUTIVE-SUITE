-- Three more alerts: "journey" (tickets and the vehicle there), "journeyNow" (leaving soon, a new time) and
-- "landedYet" ("Landed?"), all part of update 7 (owner, 26 Dec 2026). The Global Admin chooses who gets
-- them. Only the list of names allowed changes, nothing that is stored. Safe to run twice.
ALTER TABLE "alert_recipients" DROP CONSTRAINT IF EXISTS "alert_recipients_alert_check";
ALTER TABLE "alert_recipients" ADD CONSTRAINT "alert_recipients_alert_check"
  CHECK ("alert" IN ('fileStuck', 'fileStill', 'lastDate', 'fundUsed', 'yearEnd', 'workDone', 'weekly', 'onTheWay', 'leftYet', 'arrivedYet', 'overYet', 'taskDone', 'daySheet', 'paperEnds', 'runningLate', 'journey', 'journeyNow', 'landedYet'));
