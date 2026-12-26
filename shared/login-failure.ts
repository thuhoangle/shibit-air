/** Why signing in to the app did not finish, as the first screen receives it in the address. */
export const LOGIN_FAILURES = ["not-ready", "unfinished", "not-invited"] as const;
export type LoginFailure = (typeof LOGIN_FAILURES)[number];
