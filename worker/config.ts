/** `wrangler types` narrows each var to its committed value, so strings are widened back here. */
export type Config = {
  readonly [Key in keyof Env]: Env[Key] extends string ? string : Env[Key];
};

export function isInvited(config: Config, userId: string): boolean {
  const invited = config.ALLOWED_EMAILS.split(",").map((email) => email.trim().toLowerCase());
  return userId !== "" && invited.includes(userId);
}
