/**
 * Whether this account's plan has AI, for code outside React (lib/entitlement.ts keeps it). The server decides
 * for real; this only saves a request that would be refused. False until the plan is known.
 */
let locked = false;
export const AI_LOCKED_TEXT = 'AI comes with a paid plan. You can add this by hand, or see Pricing.';
export const aiLocked = () => locked;
export function setAiLocked(value: boolean): void {
  locked = value;
}
/** Tells the app credits may have changed. */
export const CREDITS_EVENT = 'juggle:credits';
export const creditsChanged = () => {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(CREDITS_EVENT));
};
