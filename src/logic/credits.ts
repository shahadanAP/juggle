/**
 * Plans, AI credits and what they earn. One place for the prices: the server charges from it, the Pricing
 * page shows it, and a test keeps every plan at TARGET_MARGIN of its price or more in profit.
 *
 * One credit stands for US$0.005 of Gemini at the 2027 prices (gemini-3.6-flash US$1.50 in / US$7.50 out
 * per million tokens; 3.1 flash live). Each use costs what a generous example of it costs, rounded up.
 */
export type PaidPlan = 'starter' | 'plus' | 'max';
export type Plan = 'free' | PaidPlan;
/** 'dev' is a developer account: everything, and nothing is charged. */
export type Access = Plan | 'dev';

export const USD_PER_CREDIT = 0.005;
/** Kept on the careful side, so a weaker dollar doesn't eat the margin. */
export const CAD_PER_USD = 1.42;
/** Stripe in Canada: 2.9% + CA$0.30, and 0.7% for subscriptions. */
const STRIPE_RATE = 0.036;
const STRIPE_FIXED = 0.3;
/** A paying student's share of the database, hosting and email, CA$ a month. */
export const OVERHEAD_CAD = 0.25;

/**
 * `everyone: true` opens the AI and the paid screens to free accounts and the demo, for presenting. Set it
 * to false to turn the plans back on. Use stays bounded: an account spends at most Max's credits a month,
 * and the demo is limited by IP. An object so tests can switch it.
 */
export const OPEN = { everyone: true };

/** Of the price, kept as profit even when every credit is used. */
export const TARGET_MARGIN = 0.4;

/** Voice costs about ten messages a call, so the smallest plan leaves it out and keeps its credits for the rest. */
export const PLANS: Record<PaidPlan, { name: string; price: number; credits: number; voice: boolean }> = {
  starter: { name: 'Starter', price: 5, credits: 315, voice: false },
  plus: { name: 'Plus', price: 10, credits: 715, voice: true },
  max: { name: 'Max', price: 15, credits: 1110, voice: true },
};
export const PAID_PLANS = Object.keys(PLANS) as PaidPlan[];
export const planName = (p: Access): string => (p === 'free' ? 'Free' : p === 'dev' ? 'Developer' : PLANS[p].name);

export type AiUse = 'chat' | 'voice' | 'syllabus' | 'lessons' | 'posting' | 'roster' | 'email' | 'draft' | 'explain';
/** A voice call lasts this long at most, paid when it starts: only the server's pass can end it. */
export const VOICE_MINUTES = 2;
export const hasVoice = (p: Access): boolean => p === 'dev' || (p !== 'free' && PLANS[p].voice);

/** `usd` is the estimated cost of one generous use (see the note above). */
export const AI_USES: Record<AiUse, { label: string; credits: number; usd: number }> = {
  chat: { label: 'A message to Jot', credits: 5, usd: 0.021 },
  voice: { label: `A voice call with Jot (up to ${VOICE_MINUTES} minutes)`, credits: 45, usd: 0.22 },
  syllabus: { label: 'Reading a course outline', credits: 6, usd: 0.029 },
  lessons: { label: 'Study notes for up to 6 lectures', credits: 3, usd: 0.011 },
  posting: { label: 'Reading a job posting', credits: 4, usd: 0.02 },
  roster: { label: 'Reading a work roster', credits: 2, usd: 0.006 },
  email: { label: 'Reading an email', credits: 1, usd: 0.0035 },
  draft: { label: 'Writing a draft message', credits: 1, usd: 0.0023 },
  explain: { label: 'Explaining a plan change', credits: 1, usd: 0.002 },
};

const cents = (n: number) => Math.round(n * 100) / 100;

/** One subscriber's month, CA$, when they use `used` (0 to 1) of their credits. */
export function monthlyProfit(plan: PaidPlan, used = 1): { price: number; stripe: number; ai: number; overhead: number; profit: number; margin: number } {
  const { price, credits } = PLANS[plan];
  const stripe = price * STRIPE_RATE + STRIPE_FIXED;
  const ai = credits * used * USD_PER_CREDIT * CAD_PER_USD;
  const profit = price - stripe - ai - OVERHEAD_CAD;
  return { price, stripe: cents(stripe), ai: cents(ai), overhead: OVERHEAD_CAD, profit: cents(profit), margin: profit / price };
}

/** What the signed-in student may use right now (GET /api/integrations/plan). */
export interface PlanStatus {
  plan: Access;
  /** Credits this month; null = not counted (developer). */
  credits: number | null;
  used: number;
  /** The day the credits start again, YYYY-MM-DD. Null without a paid plan. */
  renewsOn: string | null;
  /** True for a developer account, also while it looks at the app as another plan. */
  dev: boolean;
}
