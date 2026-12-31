/* Public site settings only. Do not put API secrets, refresh tokens, or private keys here. */
(function () {
  var host = (typeof location !== "undefined" && location.hostname) || "";
  var onProductionDomain =
    host === "www.americanstandardbusinesssolutions.com" ||
    host === "americanstandardbusinesssolutions.com";
  // GitHub Pages serves the HTML on the production domain but cannot run /api.
  // Form and API calls from the live domain go to the Cloudflare Pages Functions
  // host. The custom domain stays on GitHub Pages until a later DNS change.
  // The public site does not book consultation slots.
  var apiBase = onProductionDomain ? "https://asbs-site.pages.dev" : "";
  window.ASBS_PUBLIC_CONFIG = {
    apiBase: apiBase,
    gaMeasurementId: "",
    phoneDisplay: "(281) 925-7980",
    phoneTel: "+12819257980",
    email: "info@americanstandardbusinesssolutions.com",
    timezone: "America/Chicago",
    onProductionDomain: onProductionDomain,
    bidReviewPayUrl: "https://buy.stripe.com/8x2bJ3bYI8ZfbjygnZafS07"
  };
})();
