/** A refused action. Its message is safe to show to the user (src/lib/forms.ts errorState). */
export class AuthorizationError extends Error {
  constructor(message = "You do not have permission to do this.") {
    super(message);
    this.name = "AuthorizationError";
  }
}
