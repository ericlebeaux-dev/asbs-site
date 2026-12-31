(function () {
  var form = document.getElementById("bidReviewForm");
  if (!form) return;
  var startedAt = Date.now();
  var alertBox = document.getElementById("formAlert");
  var thanks = document.getElementById("paidThanks");
  var intro = document.getElementById("bidReviewIntro");

  function show(message, kind) {
    if (!alertBox) return;
    alertBox.hidden = !message;
    alertBox.textContent = message || "";
    alertBox.className = "form-alert" + (kind ? " is-" + kind : "");
    alertBox.setAttribute("role", kind === "error" ? "alert" : "status");
  }

  function params() {
    try { return new URLSearchParams(location.search); } catch (error) { return new URLSearchParams(); }
  }

  if (thanks) thanks.hidden = true;
  if (params().get("paid") === "1") {
    form.hidden = true;
    if (intro) intro.hidden = true;
    if (thanks) thanks.hidden = false;
    show("Payment received. Your 3 business day clock starts once we have your payment and packet.", "ok");
    return;
  }

  function attribution(body) {
    var query = params();
    var src = String(query.get("src") || "").trim().slice(0, 80);
    if (src) body.src = src;
    var attr = window.ASBS && window.ASBS.attribution ? window.ASBS.attribution() : {};
    if (attr.source) body.utmSource = attr.source;
    if (attr.medium) body.utmMedium = attr.medium;
    if (attr.campaign) body.utmCampaign = attr.campaign;
    var term = String(query.get("utm_term") || "").trim().slice(0, 40);
    var content = String(query.get("utm_content") || "").trim().slice(0, 40);
    if (term) body.utmTerm = term;
    if (content) body.utmContent = content;
  }

  form.addEventListener("submit", async function (event) {
    event.preventDefault();
    var body = window.ASBS.formData(form);
    body.consent = body.consent === true;
    body.formStartedAt = startedAt;
    attribution(body);
    if (!String(body.name || "").trim() || !String(body.company || "").trim() || !String(body.email || "").trim() || !String(body.solicitation || "").trim() || !String(body.agency || "").trim() || !String(body.reviewRequest || "").trim() || body.consent !== true) {
      show("Enter your name, company, email, solicitation, agency, what you want reviewed, and consent.", "error");
      return;
    }
    var button = document.getElementById("submitBidReview");
    if (button) button.disabled = true;
    try {
      var result = await window.ASBS.apiFetch("/api/bid-review", { method: "POST", body: body });
      form.hidden = true;
      var payUrl = result.payUrl || (window.ASBS_PUBLIC_CONFIG && window.ASBS_PUBLIC_CONFIG.bidReviewPayUrl) || "";
      if (payUrl && /^https:\/\//i.test(payUrl)) {
        show("Your request was saved. Opening the secure payment page.", "ok");
        location.assign(payUrl);
        return;
      }
      show(result.message || "We'll email you a secure payment link.", "ok");
    } catch (error) {
      show((error.message || "The request was not saved.") + " The form is still here. Call (281) 925-7980 if you need another way to reach ASBS.", "error");
      if (button) button.disabled = false;
    }
  });
})();
