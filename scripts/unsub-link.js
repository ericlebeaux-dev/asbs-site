#!/usr/bin/env node
import { signedUnsubUrl } from "../server/unsubscribe.js";

const email = process.argv[2];
if (!email) {
  console.error("Usage: node scripts/unsub-link.js <email>");
  process.exit(2);
}

try {
  const url = signedUnsubUrl(email, process.env.UNSUB_SECRET, process.env.UNSUB_BASE_URL || "https://asbs-site.pages.dev");
  console.log(url);
} catch (error) {
  console.error(error.message || "The unsubscribe link could not be created.");
  process.exit(1);
}
