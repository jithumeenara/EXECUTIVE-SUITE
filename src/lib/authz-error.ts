/** Thrown by authorize() when the caller may not do this. */
export class AuthorizationError extends Error {
  constructor(public readonly say: "notAllowed" | "sessionEnded" = "notAllowed") {
    super(say === "sessionEnded" ? "Your session has ended." : "You may not do this.");
    this.name = "AuthorizationError";
  }
}
