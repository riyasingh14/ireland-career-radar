import type { DescriptionSample } from "./api";

export type MarketListing = { title: string; employer: string; location: string; role: string; url: string };
export type DescriptionDestination = "diagnostic" | "readiness";

/** Memory-only transfer. Never store descriptions in URLs or browser storage. */
export type DescriptionTransfer = {
  id: string;
  text: string;
  reference: DescriptionSample | null;
  referenceModified: boolean;
  marketListing?: MarketListing;
};
