import type { Prisma } from "../../generated/prisma/client";

type SequenceClient = Pick<Prisma.TransactionClient, "numberSequence">;

// Atomically reserves the next value of a named counter. The compound-unique
// upsert with an increment runs as a single INSERT ... ON CONFLICT DO UPDATE,
// so concurrent callers never receive the same value.
const nextSequenceValue = async (
  client: SequenceClient,
  scope: string,
  key: string,
  period: string,
): Promise<number> => {
  const sequence = await client.numberSequence.upsert({
    where: { scope_key_period: { scope, key, period } },
    create: { scope, key, period, lastValue: 1 },
    update: { lastValue: { increment: 1 } },
    select: { lastValue: true },
  });
  return sequence.lastValue;
};

// Reserves count values at once and returns the first one; the reserved
// values are first .. first + count - 1. Used for bulk bills.
const reserveSequenceValues = async (
  client: SequenceClient,
  scope: string,
  key: string,
  period: string,
  count: number,
): Promise<number> => {
  const sequence = await client.numberSequence.upsert({
    where: { scope_key_period: { scope, key, period } },
    create: { scope, key, period, lastValue: count },
    update: { lastValue: { increment: count } },
    select: { lastValue: true },
  });
  return sequence.lastValue - count + 1;
};

// Formats numbers such as "MUGDA-26-0001" (prefix, two-digit year, serial).
const formatSequenceNumber = (prefix: string, year: number, value: number): string =>
  `${prefix}-${String(year % 100).padStart(2, "0")}-${String(value).padStart(4, "0")}`;

export type { SequenceClient };
export { formatSequenceNumber, nextSequenceValue, reserveSequenceValues };
