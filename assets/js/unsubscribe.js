(function () {
  var alertBox = document.getElementById("formAlert");
  var form = document.getElementById("unsubForm");
  var confirm = document.getElementById("unsubConfirm");
  var intro = document.getElementById("unsubIntro");

  function show(message, kind) {
    if (!alertBox) return;
    alertBox.hidden = !message;
    alertBox.textContent = message || "";
    alertBox.className = "form-alert" + (kind ? " is-" + kind : "");
    alertBox.setAttribute("role", kind === "error" ? "alert" : "status");
  }

  function query() {
    try { return new URLSearchParams(location.search); } catch (error) { return new URLSearchParams(); }
  }

  async function postUnsub(payload) {
    var params = query();
    var email = payload.email || params.get("e") || "";
    var token = payload.token || params.get("t") || "";
    var path = "/api/unsubscribe?e=" + encodeURIComponent(email) + "&t=" + encodeURIComponent(token);
    return window.ASBS.apiFetch(path, { method: "POST", body: payload });
  }

  function done(message) {
    if (form) form.hidden = true;
    if (intro) intro.hidden = true;
    if (confirm) {
      confirm.hidden = false;
      confirm.textContent = "Done. You won't get more email from ASBS at this address.";
    }
    show("");
  }

  var params = query();
  var email = String(params.get("e") || "").trim();
  var token = String(params.get("t") || "").trim();
  if (email && token) {
    if (form) form.hidden = true;
    postUnsub({ email: email, token: token, confirm: true }).then(function () {
      done();
    }).catch(function (error) {
      if (confirm) confirm.hidden = true;
      if (form) form.hidden = false;
      show(error.message || "That unsubscribe link was not accepted.", "error");
    });
    return;
  }

  if (confirm) confirm.hidden = true;
  if (form) form.hidden = false;
  form.addEventListener("submit", async function (event) {
    event.preventDefault();
    var body = window.ASBS.formData(form);
    body.confirm = body.confirm === true;
    if (!body.email || body.confirm !== true) {
      show("Enter the email address and confirm to unsubscribe.", "error");
      return;
    }
    try {
      var result = await postUnsub(body);
      done(result.message);
    } catch (error) {
      show(error.message || "The unsubscribe request could not be saved.", "error");
    }
  });
})();
