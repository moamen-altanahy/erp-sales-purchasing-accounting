/**
 * The demo's limits, in one place so the session service and the invoice write path agree.
 *
 * A demo is a normal company row flagged is_demo: every table in this system is already scoped by
 * company id, so a demo row can never appear in a real company's books and a real row can never
 * appear in a demo. What a demo needs beyond that is a life span and a cap on how much it can write.
 */
export const DEMO_HOURS = 3;
export const MAX_INVOICES_PER_DEMO = 12;
export const DEMO_WRITE_CAP_MESSAGE =
    `This demo is capped at ${MAX_INVOICES_PER_DEMO} invoices. Press Reset demo to start a fresh one.`;

/** A baseline no visitor can reach, held while the seed writes the month it is about to count. */
export const SEEDING = 1_000_000;
