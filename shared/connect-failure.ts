/** Why a Google sign-in did not finish, as Settings receives it in the address. */
export type ConnectFailure =
  | "not-configured"
  | "state"
  /** Google sends the same answer whether the person or Google itself refused. */
  | "not-granted"
  | "blocked"
  | "google"
  | "missing-scopes"
  | "no-refresh-token"
  | "removed";
