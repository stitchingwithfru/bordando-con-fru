declare module "@/scripts/website-data/website-data.mjs" {
  export type WebsiteDataValidationReport = {
    result: "PASS" | "FAIL";
    validatedAt: string;
    contract: "WebsiteData@phase1";
    counts: Record<string, number | null>;
    errors: Array<Record<string, unknown>>;
    warnings: Array<Record<string, unknown>>;
    checksum: string | null;
  };

  export function canonicalizeJson(value: unknown): string;
  export function sha256Hex(value: string): string;
  export function analyzeWebsiteData(
    candidate: unknown,
    options?: { now?: () => Date },
  ): {
    data: import("@/lib/phase1-data").WebsiteData | null;
    canonicalJson: string | null;
    report: WebsiteDataValidationReport;
  };
}
