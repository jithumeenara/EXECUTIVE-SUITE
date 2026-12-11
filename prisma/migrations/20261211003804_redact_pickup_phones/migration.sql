-- "Your car is here" cards used to copy the driver's phone into the notification text in plain
-- text. Phones are sealed at rest, so the copies are removed; the notifications page now reads the
-- phone from the trip when it is shown.
UPDATE "notifications"
SET "body" = regexp_replace("body", '(Driver: [^,\n]*), [^\n]*', '\1 (phone on the trip page)')
WHERE "kind" = 'pickup.driver_arrived' AND "body" ~ 'Driver: [^,\n]*, ';
