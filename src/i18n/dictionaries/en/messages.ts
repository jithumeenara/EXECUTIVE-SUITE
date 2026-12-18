// Bell alerts (also forwarded to Telegram as their title and a link), in each person's language.
// Short: the title is one line; the body says what to do. Never phone numbers.
export const messages = {
  // TGB-04: the card the executive gets when the driver is at the pickup point.
  pickup: {
    title: "Your car is here",
    point: "Pickup point: {place}",
    driver: "Driver: {name} (phone on the trip page)",
    noDriver: "Driver: not entered",
    vehicle: "Vehicle: {number}",
    noVehicle: "Vehicle: not entered",
    leaving: "Leaving {time} for {place}",
  },
  station: {
    title: "No answer: {executive} at {place}?",
    body: "{what} was expected at {place} at {time}. Nobody has said whether {executive} arrived. Check with the team and mark it on the trip.",
    train: "The train",
    flight: "The flight",
  },
  // Telegram: the button under a forwarded alert.
  telegram: { open: "Open in app" },
  // A programme in the next 48 hours changed (src/server/schedule-alerts.ts).
  schedule: {
    title: "Schedule change: {title}",
    added: "New programme: {slot}.",
    movedOff: "Moved off this schedule ({slot}).",
    moved: "Moved {change}.",
    cancelled: "Cancelled: {slot}. Reason: {reason}",
    removed: "Removed from the schedule: {slot}.",
    postponed: "Postponed: {slot}. Reason: {reason}",
    fromDraft: "Added to the schedule: {slot}.",
    back: "Back on the schedule: {slot}.",
    fromTo: "from {from} to {to}",
    venue: "venue {from} → {to}",
    noVenue: "no venue",
    goneVenue: "a removed venue",
  },
  late: {
    title: "May be late: {title}",
    body: "Expected to start about {expected}, {late} after the official {start}{why}. Official times stay as they are: tell the organisers if needed.",
    because: " because “{cause}” is running over, or the travel or a tea break takes longer",
    travel: " (the travel or a tea break takes longer than the time between programmes)",
  },
  unmarked: {
    title: "Not marked: {title}",
    body: "{executive}: it was due to start at {start}{late}, and nobody has marked it started, held or cancelled. Check with the team on the ground and record what happened.",
    late: " (expected about {time} after the earlier delay)",
  },
  task: { title: "Task due at {time}", body: "{title}. Open your tasks to mark it done." },
  // A wedding, birthday or function the executive did not attend: a task for the Primary PA.
  missed: {
    task: { WEDDING: "Send wedding wishes: {title}", BIRTHDAY: "Send birthday wishes: {title}", FUNCTION: "Send wishes: {title}" },
    detail: "{executive} did not attend “{title}” on {day} ({why}). Call, send a card or letter with wishes, or plan a visit. Mark this task done when it is done.",
    why: { cancelled: "cancelled", postponed: "postponed", notMarked: "not marked as attended" },
    title: "New task: send wishes",
    body: "{executive} did not attend “{title}”. The task is due {due}.",
  },
  leave: {
    title: "Leave by {time} for “{title}”",
    body: "{executive}: “{title}” starts at {start}.",
    bodyAt: "{executive}: “{title}” starts at {start} at {venue}.",
    planned: " Planned departure {planned}; leaving by {time} keeps the buffer.",
    short: " The plan does not leave enough time: check the travel.",
  },
  approval: {
    change: "Change to approve: {title}",
    changeBody: "{name} asks to move it {change}. Reason: {reason}",
    cancel: "Cancellation to approve: {title}",
    cancelBody: "{name} asks to cancel it ({slot}). Reason: {reason}",
    changeApproved: "Approved: change of {title}",
    cancelApproved: "Approved: cancellation of {title}",
    changeRejected: "Not approved: change of {title}",
    cancelRejected: "Not approved: cancellation of {title}",
    approvedBody: "{name} approved it.",
    rejectedBody: "{name} rejected it.",
    note: " Note: {note}",
  },
  security: {
    locked: "Sign-in locked after wrong passwords",
    lockedBody: "{count} wrong passwords were entered for your account (last from {ip}). Sign-in was locked until {until}. If this was not you, change your password and tell your administrator.",
    newDevice: "New sign-in to your account",
    newDeviceBody: "{device}, from {ip}, on {when}. If this was not you, change your password now and tell your administrator.",
    unknownAddress: "an unknown address",
    telegramLinked: "Telegram linked",
    telegramLinkedBody: "If this was not you, unlink it in Settings and change your password.",
    telegramRequest: "Confirm Telegram link",
    telegramRequestBody: "Your phone number was shared with the bot. Confirm with your password in Settings → Telegram. If this was not you, tell your administrator.",
  },
  lend: {
    title: "You approve for {executive}",
    body: "{name} handed you the approvals for {executive} from {from} to {until}: schedule changes and money. Open “Changes to approve”.",
  },
  speed: {
    title: "Fast trip: {speed} km/h average",
    body: "{executive}: {km} km in {time} (limit {limit} km/h). Please check with the driver.",
  },
};
