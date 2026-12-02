export type PageRecord = {
  path: string;
  status: number;
  redirects: { status: number; location: string }[];
  finalPath: string;
  title: string | null;
  description: string | null;
  canonical: string | null;
  robotsMeta: string | null;
  xRobotsTag: string | null;
  h1: string[];
  jsonLd: unknown[];
  internalLinks: string[];
  bodyText: string;
};

export type Difference = {
  path: string;
  field: string;
  allowed: boolean;
  before: unknown;
  after: unknown;
};

export function extractPageRecord(input: {
  path: string;
  baseOrigin: string;
  hops: { url: string; status: number; location: string | null }[];
  headers: Record<string, string>;
  html: string;
}): PageRecord;

export function normaliseString(input: {
  value: string;
  baseOrigin: string;
}): string;

export function diffSnapshots(input: {
  baseline: unknown;
  current: unknown;
  allowList: unknown;
}): { differences: Difference[]; failed: boolean };
