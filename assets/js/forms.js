(function () {
  function relabelRepeats(form) {
    form.querySelectorAll("[data-repeat]").forEach(function (set) {
      var key = set.getAttribute("data-repeat");
      var title = set.getAttribute("data-label") || "Row";
      var max = Number(set.getAttribute("data-max") || "8");
      var items = set.querySelectorAll("[data-rows] > [data-row]");
      items.forEach(function (row, index) {
        var heading = row.querySelector("[data-row-label]");
        if (heading) heading.textContent = title + " " + (index + 1);
        var remove = row.querySelector("[data-remove]");
        if (remove) remove.setAttribute("aria-label", "Remove " + title + " " + (index + 1));
        row.querySelectorAll('input[type="radio"]').forEach(function (radio) {
          radio.name = key + "-" + radio.getAttribute("data-field") + "-" + index;
        });
      });
      var add = set.querySelector("[data-add]");
      if (add) add.disabled = items.length >= max;
    });
  }

  function bindRepeats(form) {
    if (form.dataset.repeatsBound === "true") {
      relabelRepeats(form);
      return;
    }
    form.dataset.repeatsBound = "true";
    form.querySelectorAll("[data-repeat]").forEach(function (set) {
      var rows = set.querySelector("[data-rows]");
      var template = set.querySelector("template");
      var add = set.querySelector("[data-add]");
      var status = set.querySelector("[data-repeat-status]");
      var title = set.getAttribute("data-label") || "Row";
      var max = Number(set.getAttribute("data-max") || "8");
      if (add) {
        add.addEventListener("click", function () {
          if (!template || !rows) return;
          if (rows.querySelectorAll("[data-row]").length >= max) return;
          rows.appendChild(template.content.firstElementChild.cloneNode(true));
          relabelRepeats(form);
          var row = rows.lastElementChild;
          var focusable = row && row.querySelector("input, select, textarea");
          if (focusable) focusable.focus();
          if (status) status.textContent = title + " " + rows.querySelectorAll("[data-row]").length + " added.";
        });
      }
      if (rows) {
        rows.addEventListener("click", function (event) {
          var button = event.target.closest("[data-remove]");
          if (!button || !rows.contains(button)) return;
          var row = button.closest("[data-row]");
          if (row) row.remove();
          relabelRepeats(form);
          if (status) status.textContent = title + " removed.";
          if (add) add.focus();
        });
      }
    });
    relabelRepeats(form);
  }

  function rowFilled(row) {
    var filled = false;
    row.querySelectorAll("[data-field]").forEach(function (field) {
      if (field.type === "radio") return;
      if (String(field.value || "").trim()) filled = true;
    });
    return filled;
  }

  function collectRepeats(form) {
    var sets = {};
    form.querySelectorAll("[data-repeat]").forEach(function (set) {
      var key = set.getAttribute("data-repeat");
      var rows = [];
      set.querySelectorAll("[data-rows] > [data-row]").forEach(function (row) {
        if (!rowFilled(row)) return;
        var item = {};
        row.querySelectorAll("[data-field]").forEach(function (field) {
          var name = field.getAttribute("data-field");
          if (field.type === "radio") {
            if (field.checked) item[name] = field.value;
            return;
          }
          var value = String(field.value || "").trim();
          if (value) item[name] = value;
        });
        if (key === "references" && !item.permission) item.permission = "";
        rows.push(item);
      });
      sets[key] = rows;
    });
    return sets;
  }

  function fillRepeats(form, repeats) {
    if (!repeats) return;
    Object.keys(repeats).forEach(function (key) {
      var set = form.querySelector('[data-repeat="' + key + '"]');
      if (!set) return;
      var rows = set.querySelector("[data-rows]");
      var template = set.querySelector("template");
      if (!rows || !template) return;
      rows.replaceChildren();
      var items = repeats[key] || [];
      if (!items.length) rows.appendChild(template.content.firstElementChild.cloneNode(true));
      items.forEach(function (item) {
        var row = template.content.firstElementChild.cloneNode(true);
        rows.appendChild(row);
        row.querySelectorAll("[data-field]").forEach(function (field) {
          var name = field.getAttribute("data-field");
          var value = item[name] == null ? "" : String(item[name]);
          if (field.type === "radio") field.checked = field.value === value;
          else field.value = value;
        });
      });
    });
    relabelRepeats(form);
  }

  function repeatErrors(form) {
    var errors = [];
    form.querySelectorAll("[data-rows] > [data-row]").forEach(function (row) {
      row.querySelectorAll("[data-link]").forEach(function (field) {
        var value = String(field.value || "").trim();
        if (!value) return;
        if (!/^https?:\/\//i.test(value)) {
          errors.push("Links must start with https://.");
          field.setAttribute("aria-invalid", "true");
        } else {
          field.removeAttribute("aria-invalid");
        }
      });
    });
    form.querySelectorAll('[data-repeat="references"] [data-rows] > [data-row]').forEach(function (row, index) {
      if (!rowFilled(row)) return;
      var chosen = "";
      row.querySelectorAll('[data-field="permission"]').forEach(function (field) {
        if (field.checked) chosen = field.value;
      });
      if (chosen !== "yes" && chosen !== "no") errors.push("Choose permission to contact for reference " + (index + 1) + ".");
    });
    return errors;
  }

  function watchIntake() {
    var form = document.getElementById("intakeForm");
    if (!form) return;
    var formStartedAt = Date.now();
    var started = false;
    var turnstileToken = "";
    var turnstileRequired = false;
    mountTurnstile(document.getElementById("turnstileSlot"), function (token) { turnstileToken = token; }, function (required) { turnstileRequired = required; });
    if (window.ASBS && window.ASBS.track) window.ASBS.track("intake_view", { id: "intake" });
    prefillInterest(form);

    function submissionId() {
      var key = "asbs.intake.submissionId";
      try {
        var existing = sessionStorage.getItem(key);
        if (existing) return existing;
        var created = (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : fallbackUuid();
        sessionStorage.setItem(key, created);
        return created;
      } catch (error) {
        return fallbackUuid();
      }
    }

    function fallbackUuid() {
      return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, function (ch) {
        var rand = Math.random() * 16 | 0;
        var value = ch === "x" ? rand : (rand & 0x3 | 0x8);
        return value.toString(16);
      });
    }

    function setAlert(message, kind) {
      var alert = document.getElementById("formAlert");
      if (!alert) return;
      alert.hidden = !message;
      alert.textContent = message || "";
      alert.className = "form-alert" + (kind ? " is-" + kind : "");
      alert.setAttribute("role", kind === "error" ? "alert" : "status");
    }

    function markInvalid(el, invalid) {
      if (!el) return;
      if (invalid) el.setAttribute("aria-invalid", "true");
      else el.removeAttribute("aria-invalid");
    }

    function validate() {
      var errors = [];
      var first = null;
      function need(name, label, check) {
        var el = form.querySelector('[name="' + name + '"]');
        var bad = check ? !check(el) : !el || !String(el.value || "").trim();
        markInvalid(el, bad);
        if (bad) {
          errors.push(label);
          if (!first) first = el;
        }
      }
      need("name", "Enter your name.");
      need("organization", "Enter the business name.");
      need("email", "Enter an email address.", function (el) { return el && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(el.value.trim()); });
      need("serviceInterest", "Choose what you want to talk about.", function (el) { return el && el.value; });
      var phone = form.querySelector('[name="phone"]');
      var phoneDigits = phone ? phone.value.replace(/\D/g, "") : "";
      var phoneBad = phoneDigits.length > 0 && phoneDigits.length < 10;
      markInvalid(phone, phoneBad);
      if (phoneBad) {
        errors.push("Enter a phone number with at least 10 digits, or leave it blank.");
        if (!first) first = phone;
      }
      var based = form.querySelector('[name="based"]');
      var basedValue = based ? based.value.trim() : "";
      var basedBad = basedValue.length > 0 && !/,\s*\S+/.test(basedValue);
      markInvalid(based, basedBad);
      if (basedBad) {
        errors.push("Enter a city and state, such as Dallas, TX, or leave location blank.");
        if (!first) first = based;
      }
      var consent = form.querySelector('[name="consent"]');
      var consentBad = !consent || !consent.checked;
      markInvalid(consent, consentBad);
      if (consentBad) {
        errors.push("Consent is required before ASBS can save this request.");
        if (!first) first = consent;
      }
      if (errors.length) {
        setAlert(errors.join(" "), "error");
        if (window.ASBS && window.ASBS.track) window.ASBS.track("intake_submit_error", { id: "intake", errorClass: "validation" });
        if (first && first.focus) first.focus();
        return false;
      }
      setAlert("");
      return true;
    }

    form.addEventListener("input", function () {
      if (started) return;
      started = true;
      if (window.ASBS && window.ASBS.track) window.ASBS.track("intake_start", { id: "intake" });
    });

    function errorClass(error) {
      if (!error || !error.status) return "network";
      if (error.status === 429) return "rate";
      if (error.status >= 500) return "server";
      if (error.status >= 400) return "validation";
      return "unknown";
    }

    form.addEventListener("submit", async function (event) {
      event.preventDefault();
      if (!validate()) return;
      var body = window.ASBS.formData(form);
      var based = String(body.based || "").trim();
      var comma = based.lastIndexOf(",");
      if (comma > 0) {
        body.businessCity = based.slice(0, comma).trim();
        body.businessState = based.slice(comma + 1).trim();
      }
      body.consent = body.consent === true;
      attachAttribution(body);
      body.formStartedAt = formStartedAt;
      body.clientSubmissionId = submissionId();
      if (turnstileRequired && !turnstileToken) {
        setAlert("Please confirm you are a person, then submit again. Nothing was saved.", "error");
        if (window.ASBS && window.ASBS.track) window.ASBS.track("intake_submit_error", { id: "intake", errorClass: "validation" });
        return;
      }
      if (turnstileToken) body.turnstileToken = turnstileToken;
      var button = document.getElementById("submitIntake");
      if (button) button.disabled = true;
      try {
        var result = await window.ASBS.submitForm("/api/intake", body, function () {
          setAlert("Connecting securely, this can take up to a minute…", "pending");
        });
        if (!result || !result.leadId) throw new Error("The request was not saved.");
        setAlert("");
        form.hidden = true;
        var confirm = document.getElementById("intakeConfirm");
        var ref = document.getElementById("confirmRef");
        if (ref) ref.textContent = result.leadId;
        var mailNote = document.getElementById("confirmMail");
        if (mailNote) mailNote.hidden = !(result.email && result.email.sent === true);
        confirm.hidden = false;
        confirm.focus();
        if (window.ASBS && window.ASBS.track) {
          window.ASBS.track("intake_submit_success", { id: "intake", outcome: result.replay ? "replay" : "accepted" });
        }
      } catch (error) {
        setAlert((error.message || "The request was not saved.") + " Nothing was marked received. The form is still here so you can try again, or call (281) 925-7980.", "error");
        if (window.ASBS && window.ASBS.track) window.ASBS.track("intake_submit_error", { id: "intake", errorClass: errorClass(error) });
        if (button) button.disabled = false;
      }
    });
  }

  function watchVendor() {
    var form = document.getElementById("vendorForm");
    if (!form) return;
    var formStartedAt = Date.now();
    var turnstileToken = "";
    var turnstileRequired = false;
    mountTurnstile(document.getElementById("turnstileSlot"), function (token) { turnstileToken = token; }, function (required) { turnstileRequired = required; });
    bindRepeats(form);
    form.addEventListener("submit", async function (event) {
      event.preventDefault();
      if (!form.reportValidity()) return;
      var alert = document.getElementById("formAlert");
      var repeats = repeatErrors(form);
      if (repeats.length) {
        window.ASBS.showMessage(alert, repeats.join(" "), "error");
        return;
      }
      window.ASBS.showMessage(alert, "");
      var body = window.ASBS.formData(form);
      var rows = collectRepeats(form);
      Object.keys(rows).forEach(function (key) {
        if (rows[key].length) body[key] = rows[key];
      });
      body.consent = body.consent === true;
      var file = form.querySelector("[name=documentFile]").files[0];
      if (file) {
        if (file.size > 4 * 1024 * 1024) {
          window.ASBS.showMessage(alert, "Attachments must be 4 MB or less.", "error");
          return;
        }
        if (["application/pdf", "image/png", "image/jpeg"].indexOf(file.type) === -1) {
          window.ASBS.showMessage(alert, "Upload a PDF, PNG, or JPEG.", "error");
          return;
        }
        body.document = await readFile(file);
      }
      delete body.documentFile;
      body.formStartedAt = formStartedAt;
      if (turnstileRequired && !turnstileToken) {
        if (alert) {
          alert.hidden = false;
          alert.textContent = "Please confirm you are a person, then submit again.";
          alert.className = "form-alert is-error";
        }
        return;
      }
      if (turnstileToken) body.turnstileToken = turnstileToken;
      var button = form.querySelector("[type=submit]");
      button.disabled = true;
      try {
        var result = await window.ASBS.submitForm("/api/vendors", body, function () {
          if (!alert) return;
          alert.hidden = false;
          alert.textContent = "Connecting securely, this can take up to a minute…";
          alert.className = "form-alert is-pending";
          alert.setAttribute("aria-live", "polite");
        });
        form.reset();
        window.ASBS.showMessage(alert, result.message, "ok");
      } catch (error) {
        window.ASBS.showMessage(alert, (error.message || "The registration was not saved.") + " The form is still here. Call (281) 925-7980 or email info@americanstandardbusinesssolutions.com.", "error");
      } finally {
        button.disabled = false;
      }
    });
  }

  function watchContact() {
    var form = document.getElementById("contactForm");
    if (!form) return;
    form.addEventListener("submit", async function (event) {
      event.preventDefault();
      if (!form.reportValidity()) return;
      var alert = document.getElementById("formAlert");
      var body = window.ASBS.formData(form);
      body.consent = body.consent === true;
      attachAttribution(body);
      var phone = form.querySelector('[name="phone"]');
      var phoneDigits = phone ? String(phone.value || "").replace(/\D/g, "") : "";
      if (phoneDigits.length > 0 && phoneDigits.length < 10) {
        window.ASBS.showMessage(alert, "Enter a phone number with at least 10 digits, or leave it blank.", "error");
        if (phone) phone.focus();
        return;
      }
      var button = form.querySelector("[type=submit]");
      button.disabled = true;
      try {
        var result = await window.ASBS.apiFetch("/api/inquiries", { method: "POST", body: body });
        form.reset();
        window.ASBS.showMessage(alert, result.message, "ok");
      } catch (error) {
        window.ASBS.showMessage(alert, (error.message || "The message was not saved.") + " You can also call (281) 925-7980 or email info@americanstandardbusinesssolutions.com.", "error");
      } finally {
        button.disabled = false;
      }
    });
  }

  function readFile(file) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onerror = function () { reject(new Error("The file could not be read.")); };
      reader.onload = function () {
        var value = String(reader.result || "");
        var marker = value.indexOf(",");
        resolve({ filename: file.name, mimeType: file.type, dataBase64: marker >= 0 ? value.slice(marker + 1) : value });
      };
      reader.readAsDataURL(file);
    });
  }

  function watchQuote() {
    var form = document.getElementById("quoteForm");
    if (!form) return;
    form.addEventListener("submit", async function (event) {
      event.preventDefault();
      if (!form.reportValidity()) return;
      var alert = document.getElementById("quoteAlert");
      window.ASBS.showMessage(alert, "");
      var body = window.ASBS.formData(form);
      body.consent = body.consent === true;
      var button = form.querySelector("[type=submit]");
      button.disabled = true;
      try {
        var result = await window.ASBS.apiFetch("/api/quotes", { method: "POST", body: body });
        form.reset();
        window.ASBS.showMessage(alert, result.message, "ok");
      } catch (error) {
        if (!error.status || error.status === 404) {
          button.disabled = false;
          form.submit();
          return;
        }
        window.ASBS.showMessage(alert, error.message || "The quote request was not saved.", "error");
      } finally {
        button.disabled = false;
      }
    });
  }

  function mountTurnstile(slot, setToken, setRequired) {
    if (!slot) return;
    function render(key) {
      if (!key || !window.turnstile || slot.dataset.ready === "yes") return;
      slot.hidden = false;
      slot.dataset.ready = "yes";
      setRequired(true);
      window.turnstile.render(slot, {
        sitekey: key,
        callback: function (token) { setToken(token || ""); },
        "expired-callback": function () { setToken(""); },
        "error-callback": function () { setToken(""); }
      });
    }
    function useKey(key) {
      if (!key) return;
      if (window.turnstile) {
        render(key);
        return;
      }
      var existing = document.querySelector("script[data-turnstile]");
      if (!existing) {
        var script = document.createElement("script");
        script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
        script.async = true;
        script.defer = true;
        script.setAttribute("data-turnstile", "true");
        script.onload = function () { render(key); };
        document.head.appendChild(script);
      } else {
        existing.addEventListener("load", function () { render(key); });
      }
    }
    function arm(key) {
      if (!key) return;
      setRequired(true);
      var form = slot.closest("form") || slot.parentElement;
      if (!form || form.dataset.turnstileArmed === "yes") return;
      form.dataset.turnstileArmed = "yes";
      function start() { useKey(key); }
      form.addEventListener("focusin", start);
      form.addEventListener("input", start);
    }
    document.addEventListener("asbs:health", function (event) {
      var turnstile = event.detail && event.detail.turnstile;
      if (turnstile && turnstile.enabled && turnstile.siteKey) arm(turnstile.siteKey);
    });
    if (window.ASBS && window.ASBS.turnstileSiteKey) arm(window.ASBS.turnstileSiteKey);
  }

  var TOPIC_ALIASES = {"growth":"operations","growth-and-expansion":"operations","readiness":"supply-chain","business-readiness":"supply-chain","operational-readiness":"supply-chain","government":"contracting-readiness","government-opportunities":"contracting-readiness","government-contracting":"contracting-readiness","commercial":"procurement-consulting","commercial-opportunities":"procurement-consulting","pursue":"contracting-readiness","pursue-or-pass":"contracting-readiness","janitorial":"operations","supplies":"operations","facility-support":"operations","facilities-support":"operations","free-consultation":"operations","veteran":"contracting-readiness","veteran-owned":"contracting-readiness","veterans":"contracting-readiness","nonprofit":"nonprofit-funding","nonprofits":"nonprofit-funding","nonprofit-funding-readiness":"nonprofit-funding","bid-readiness-assessment":"contracting-readiness","quick-bid-review":"contracting-readiness","sam-registration-prep":"contracting-readiness","registration-bundle":"contracting-readiness","certification-support":"contracting-readiness","contractor-launch":"contracting-readiness","monitor":"contracting-readiness","starter-bid":"contracting-readiness","full-capture":"contracting-readiness"};

  TOPIC_ALIASES["contractor-" + "starter"] = "operations";
  TOPIC_ALIASES["registration-" + "accelerator"] = "contracting-readiness";
  TOPIC_ALIASES["growth-" + "partner"] = "operations";

  function resolveTopic(requested, options) {
    var value = String(requested || "").trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    if (!value) return "";
    var allowed = {};
    options.forEach(function (option) { allowed[option] = true; });
    if (allowed[value]) return value;
    var alias = TOPIC_ALIASES[value];
    if (alias && allowed[alias]) return alias;
    return "";
  }

  function attachAttribution(body) {
    var attr = window.ASBS && window.ASBS.attribution ? window.ASBS.attribution() : {};
    if (attr.source) body.utmSource = attr.source;
    if (attr.medium) body.utmMedium = attr.medium;
    if (attr.campaign) body.utmCampaign = attr.campaign;
    if (attr.landingPage) body.landingPage = attr.landingPage;
  }

  function prefillInterest(form) {
    var params;
    try { params = new URLSearchParams(location.search); } catch (error) { return; }
    var requested = String(params.get("topic") || params.get("serviceInterest") || "");
    var select = form.querySelector('[name="serviceInterest"]');
    if (!select) return;
    var options = Array.prototype.map.call(select.options, function (option) { return option.value; }).filter(Boolean);
    var resolved = resolveTopic(requested, options);
    if (!resolved) return;
    select.value = resolved;
  }

  document.addEventListener("DOMContentLoaded", function () {
    watchIntake();
    watchVendor();
    watchContact();
    watchQuote();
    document.addEventListener("asbs:offline", function () {
      var alert = document.getElementById("formAlert");
      if (alert && !document.getElementById("bookingForm")) {
        window.ASBS.showMessage(alert, "The form could not reach ASBS. Call (281) 925-7980.", "error");
      }
    });
  });
})();
