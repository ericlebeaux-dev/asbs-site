export const TOPIC_ALIASES = {
  growth: "operations",
  "growth-and-expansion": "operations",
  readiness: "supply-chain",
  "business-readiness": "supply-chain",
  "operational-readiness": "supply-chain",
  government: "contracting-readiness",
  "government-opportunities": "contracting-readiness",
  "government-contracting": "contracting-readiness",
  commercial: "procurement-consulting",
  "commercial-opportunities": "procurement-consulting",
  pursue: "contracting-readiness",
  "pursue-or-pass": "contracting-readiness",
  janitorial: "operations",
  supplies: "operations",
  "facility-support": "operations",
  "facilities-support": "operations",
  "free-consultation": "operations",
  veteran: "contracting-readiness",
  "veteran-owned": "contracting-readiness",
  veterans: "contracting-readiness",
  nonprofit: "nonprofit-funding",
  nonprofits: "nonprofit-funding",
  "nonprofit-funding-readiness": "nonprofit-funding",
  "bid-readiness-assessment": "contracting-readiness",
  "quick-bid-review": "contracting-readiness",
  "sam-registration-prep": "contracting-readiness",
  "registration-bundle": "contracting-readiness",
  "certification-support": "contracting-readiness",
  "contractor-launch": "contracting-readiness",
  monitor: "contracting-readiness",
  "starter-bid": "contracting-readiness",
  "full-capture": "contracting-readiness",
  "contractor-starter": "operations",
  "registration-accelerator": "contracting-readiness",
  "growth-partner": "operations",
};

export function normalizeTopic(value) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

export function resolveTopic(requested, options) {
  const allowed = new Set(options || []);
  const value = normalizeTopic(requested);
  if (!value) return "";
  if (allowed.has(value)) return value;
  const alias = TOPIC_ALIASES[value];
  if (alias && allowed.has(alias)) return alias;
  return "";
}
