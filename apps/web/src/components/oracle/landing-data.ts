/**
 * Example decisions the landing page walks through. The copy is illustrative
 * and labelled as an example on the page; the futures are computed live from
 * the slider value, not hard-coded.
 */

export type SpecialistId =
  | "STRATEGIST"
  | "SKEPTIC"
  | "RED_TEAM"
  | "RESEARCHER"
  | "ADVOCATE"
  | "SIMULATOR";

export const SPECIALISTS: { id: SpecialistId; name: string; role: string }[] = [
  { id: "STRATEGIST", name: "Strategist", role: "Maps the decision space" },
  { id: "SKEPTIC", name: "Skeptic", role: "Tests assumptions" },
  { id: "RED_TEAM", name: "Red Team", role: "Finds failure modes" },
  { id: "RESEARCHER", name: "Researcher", role: "Examines evidence" },
  { id: "ADVOCATE", name: "Advocate", role: "Builds the strongest case" },
  { id: "SIMULATOR", name: "Simulator", role: "Explores alternative futures" },
];

export interface DebateLine {
  agent: "ADVOCATE" | "SKEPTIC";
  text: string;
}

export interface ExampleDecision {
  id: string;
  question: string;
  takes: Record<SpecialistId, string>;
  debate: [DebateLine, DebateLine, DebateLine];
  verdict: { ruling: string; reason: string; confidence: number; conditions: string[] };
  futures: {
    outcome: string;
    slider: { label: string; min: number; max: number; step: number; initial: number };
    formatInput: (v: number) => string;
    formatOutcome: (v: number) => string;
    /** Multipliers applied to the slider value for each branch. */
    factors: { better: number; expected: number; worse: number };
    /** Fixed vertical range so moving the slider visibly moves the lines. */
    range: [number, number];
    /** 13 points: today plus twelve months. */
    path: (v: number) => number[];
  };
}

const MONTHS = Array.from({ length: 13 }, (_, m) => m);

const signed = (n: number, body: string) => (n === 0 ? body : `${n < 0 ? "−" : "+"}${body}`);
const kDollars = (n: number) => {
  const k = Math.round(n / 1000);
  return signed(k, `$${Math.abs(k)}k`);
};

export const DECISIONS: ExampleDecision[] = [
  {
    id: "pricing",
    question: "Should we raise prices by 20%?",
    takes: {
      STRATEGIST: "Raise prices for new customers first. It tests the change without risking the base you already have.",
      SKEPTIC: "You're assuming customers stay for the product. Some of them may only be staying for the price.",
      RED_TEAM: "A competitor holds their price, emails your customer list, and your three largest accounts leave in one month.",
      RESEARCHER: "Your own cancellation notes are the best evidence here. Count how many already mention price.",
      ADVOCATE: "At 20% more, you could lose one customer in six and still earn the same revenue.",
      SIMULATOR: "Everything turns on one number: how many customers leave. The rest barely moves the result.",
    },
    debate: [
      { agent: "ADVOCATE", text: "We can lose one customer in six and still break even. The risk is smaller than it feels." },
      { agent: "SKEPTIC", text: "Only if the ones who leave are average. What if they're your biggest accounts?" },
      { agent: "ADVOCATE", text: "Then hold the price for the top accounts for a year, and raise it for everyone else." },
    ],
    verdict: {
      ruling: "Raise prices, in two steps.",
      reason: "The case for more revenue held up. The case for doing it all at once did not.",
      confidence: 74,
      conditions: ["Start with new customers", "Hold the largest accounts for 12 months"],
    },
    futures: {
      outcome: "Monthly revenue after a year, against today",
      slider: { label: "Customers who leave", min: 0, max: 30, step: 1, initial: 10 },
      formatInput: (v) => `${v}%`,
      formatOutcome: (v) => signed(Math.round(v), `${Math.abs(Math.round(v))}%`),
      factors: { better: 0.5, expected: 1, worse: 1.7 },
      range: [-45, 25],
      path: (v) =>
        MONTHS.map((m) => {
          if (m === 0) return 0;
          const stay = 1 - (v / 100) * Math.min(1, m / 8);
          const price = 1 + 0.2 * Math.min(1, m / 2);
          return (price * stay - 1) * 100;
        }),
    },
  },
  {
    id: "market",
    question: "Should we launch in Kenya this year?",
    takes: {
      STRATEGIST: "Launch in Nairobi with one local partner. A national launch costs more and teaches you the same thing.",
      SKEPTIC: "Demand at home doesn't prove demand there. Nobody in Kenya has paid you yet.",
      RED_TEAM: "Payments go live late, launch spend is already gone, and the home team is stretched across both markets.",
      RESEARCHER: "Before anything else, confirm licensing and how your customers expect to pay.",
      ADVOCATE: "The product is already built. Each new market costs less to enter than the one before.",
      SIMULATOR: "Sign-ups per month decide this. Below a certain pace, the launch never pays for itself in year one.",
    },
    debate: [
      { agent: "ADVOCATE", text: "The product is ready and the partner is willing. Waiting a year hands someone else the head start." },
      { agent: "SKEPTIC", text: "A willing partner isn't a paying customer. You'd be spending on a guess." },
      { agent: "ADVOCATE", text: "Then sell before we launch. Twenty prepaid customers, or we don't go." },
    ],
    verdict: {
      ruling: "Run a pilot before you launch.",
      reason: "The opportunity is credible, but the demand is still an assumption you can test cheaply.",
      confidence: 61,
      conditions: ["Twenty prepaid customers first", "Payments tested end to end"],
    },
    futures: {
      outcome: "Cash position after a year",
      slider: { label: "New customers a month", min: 10, max: 100, step: 5, initial: 50 },
      formatInput: (v) => `${v}`,
      formatOutcome: kDollars,
      factors: { better: 1.4, expected: 1, worse: 0.55 },
      range: [-115000, 235000],
      path: (v) => {
        let cash = -60000; // set-up cost
        let customers = 0;
        return MONTHS.map((m) => {
          if (m > 0) {
            customers += v;
            cash += customers * 30 - 4000; // margin per customer, fixed monthly cost
          }
          return cash;
        });
      },
    },
  },
  {
    id: "career",
    question: "Should I quit to work on my startup?",
    takes: {
      STRATEGIST: "There's a middle path. Negotiate four days a week and use the fifth to find paying customers.",
      SKEPTIC: "You say time is the constraint. Is it, or is it that nobody has agreed to pay yet?",
      RED_TEAM: "Savings run out in month nine, just as a big customer asks for three more months to decide.",
      RESEARCHER: "Write down what you spend each month. Your runway is the one fact here you can know exactly.",
      ADVOCATE: "Evenings have taken it this far. Full days would tell you in months what evenings take years to show.",
      SIMULATOR: "Your runway depends on how soon the startup pays you, far more than on how much you've saved.",
    },
    debate: [
      { agent: "ADVOCATE", text: "Nine months of savings is enough time to learn whether this works." },
      { agent: "SKEPTIC", text: "It's enough if income starts on time. Every plan assumes income starts on time." },
      { agent: "ADVOCATE", text: "So set the date now. No paying customers by month four, and I look for work." },
    ],
    verdict: {
      ruling: "Not yet. Earn the first income first.",
      reason: "The plan survives most objections except one: it has no income to point to today.",
      confidence: 68,
      conditions: ["Three paying customers before you resign", "A stop date agreed in advance"],
    },
    futures: {
      outcome: "Savings left after a year",
      slider: { label: "Startup income a month", min: 0, max: 4000, step: 100, initial: 1800 },
      formatInput: (v) => `$${v.toLocaleString("en-US")}`,
      formatOutcome: kDollars,
      factors: { better: 1.4, expected: 1, worse: 0.5 },
      range: [-12000, 50000],
      path: (v) => {
        let savings = 18000;
        return MONTHS.map((m) => {
          if (m > 0) savings += v * Math.min(1, m / 6) - 2000; // income ramps over six months
          return savings;
        });
      },
    },
  },
];
