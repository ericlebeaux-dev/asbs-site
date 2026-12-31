(function () {
  var TOPICS = [
    {
      id: "services",
      label: "Consulting Services",
      keywords: ["consulting", "service", "services", "sam", "cmbl", "proposal", "federal", "govcon", "contracting", "readiness", "capability"],
      html:
        "<p>ASBS helps small businesses prepare for federal, state, and local government contracting. That work includes SAM.gov and Texas CMBL guidance, capability positioning, and proposal support.</p>" +
        "<p>ASBS does not guarantee a contract, an award, or a certification. Paid work starts only after a written agreement.</p>" +
        "<p><a href=\"services.html\">Read the services page</a></p>"
    },
    {
      id: "consult",
      label: "Free Initial Consultation",
      keywords: ["free", "consultation", "consult", "book", "booking", "intake", "appointment", "meeting"],
      html:
        "<p>The first consultation is free. There is no obligation to continue. The consultation is free. The bid packet review is $149.</p>" +
        "<p>Request it on the intake page. Office hours are Monday to Friday, 9:00 a.m. to 5:00 p.m. CT.</p>" +
        "<p>Sending a request does not hire ASBS or reserve a time. A person confirms any conversation. This site does not promise a reply time.</p>" +
        "<p><a class=\"button\" href=\"intake.html\" data-track=\"consult_cta\">Request a free consultation</a></p>"
    },
    {
      id: "serve",
      label: "Who We Serve",
      keywords: ["who", "serve", "veteran", "texas", "nationwide", "small business", "clients"],
      html:
        "<p>ASBS is a Texas Veteran-Owned Business (Texas Veterans Commission verified), based in Texas. We work with small businesses in Texas and nationwide that are pursuing public-sector contracts.</p>" +
        "<p>The service area includes Greater Houston, San Antonio, Austin, and DFW, and surrounding areas.</p>" +
        "<p><a href=\"about.html\">Read about ASBS</a></p>"
    },
    {
      id: "contact",
      label: "Contact & Office Hours",
      keywords: ["contact", "phone", "email", "hours", "call", "office", "reach"],
      html:
        "<p>Call <a href=\"tel:+12819257980\">(281) 925-7980</a> or email <a href=\"mailto:info@americanstandardbusinesssolutions.com\">info@americanstandardbusinesssolutions.com</a>.</p>" +
        "<p>Office hours are Monday to Friday, 9:00 a.m. to 5:00 p.m. CT.</p>" +
        "<p><a href=\"intake.html\">Request a free consultation</a></p>"
    },
    {
      id: "custom",
      label: "Ask a Custom Question",
      keywords: ["question", "ask", "custom", "other", "help"],
      html:
        "<p>Type a short question in the box, or send it on the intake page. This guide uses set answers. It does not send a message and it does not promise a reply time.</p>" +
        "<p><a class=\"button\" href=\"intake.html\" data-track=\"consult_cta\">Ask on the intake page</a></p>"
    }
  ];

  function topicById(id) {
    for (var i = 0; i < TOPICS.length; i += 1) {
      if (TOPICS[i].id === id) return TOPICS[i];
    }
    return TOPICS[TOPICS.length - 1];
  }

  function matchTopic(text) {
    var query = String(text || "").toLowerCase();
    if (!query.trim()) return topicById("custom");
    var best = null;
    var bestScore = 0;
    for (var i = 0; i < TOPICS.length; i += 1) {
      var score = 0;
      var words = TOPICS[i].keywords;
      for (var j = 0; j < words.length; j += 1) {
        if (query.indexOf(words[j]) !== -1) score += 1;
      }
      if (score > bestScore) {
        bestScore = score;
        best = TOPICS[i];
      }
    }
    return bestScore > 0 ? best : topicById("custom");
  }

  function icon() {
    return (
      "<svg class=\"asbs-guide-icon\" viewBox=\"0 0 24 24\" width=\"20\" height=\"20\" aria-hidden=\"true\" focusable=\"false\">" +
      "<path fill=\"currentColor\" d=\"M4 4h16a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H9l-5 4v-4H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zm1 3v2h14V7H5zm0 4v2h10v-2H5z\"/>" +
      "</svg>"
    );
  }

  function mount() {
    if (document.getElementById("asbsGuide")) return;
    if (!document.querySelector(".site-footer")) return;

    var root = document.createElement("div");
    root.id = "asbsGuide";
    root.className = "asbs-guide";
    root.innerHTML =
      "<button type=\"button\" class=\"asbs-guide-toggle\" aria-expanded=\"false\" aria-controls=\"asbsGuidePanel\">" +
      icon() +
      "<span>Questions?</span>" +
      "</button>" +
      "<div id=\"asbsGuidePanel\" class=\"asbs-guide-panel\" hidden role=\"dialog\" aria-modal=\"false\" aria-labelledby=\"asbsGuideTitle\">" +
      "<div class=\"asbs-guide-head\">" +
      "<h2 id=\"asbsGuideTitle\">Need help?</h2>" +
      "<button type=\"button\" class=\"asbs-guide-close\" aria-label=\"Close help\">Close</button>" +
      "</div>" +
      "<p class=\"asbs-guide-lead\">Pick a topic, or type a short question. These are set answers from ASBS.</p>" +
      "<div class=\"asbs-guide-topics\" role=\"group\" aria-label=\"Help topics\"></div>" +
      "<label class=\"asbs-guide-ask\">Ask a short question" +
      "<input type=\"text\" id=\"asbsGuideQuery\" maxlength=\"120\" autocomplete=\"off\">" +
      "</label>" +
      "<div class=\"asbs-guide-answer\" id=\"asbsGuideAnswer\" aria-live=\"polite\"></div>" +
      "</div>";

    document.body.appendChild(root);

    var toggle = root.querySelector(".asbs-guide-toggle");
    var panel = root.querySelector("#asbsGuidePanel");
    var closeBtn = root.querySelector(".asbs-guide-close");
    var topics = root.querySelector(".asbs-guide-topics");
    var answer = root.querySelector("#asbsGuideAnswer");
    var query = root.querySelector("#asbsGuideQuery");

    TOPICS.forEach(function (topic) {
      var button = document.createElement("button");
      button.type = "button";
      button.className = "asbs-guide-topic";
      button.setAttribute("data-topic", topic.id);
      button.textContent = topic.label;
      topics.appendChild(button);
    });

    function showTopic(topic) {
      answer.innerHTML = topic.html;
      var buttons = topics.querySelectorAll(".asbs-guide-topic");
      for (var i = 0; i < buttons.length; i += 1) {
        buttons[i].setAttribute("aria-pressed", buttons[i].getAttribute("data-topic") === topic.id ? "true" : "false");
      }
    }

    function openPanel() {
      panel.hidden = false;
      toggle.setAttribute("aria-expanded", "true");
      if (!answer.innerHTML) showTopic(topicById("consult"));
      closeBtn.focus();
    }

    function closePanel() {
      panel.hidden = true;
      toggle.setAttribute("aria-expanded", "false");
      toggle.focus();
    }

    toggle.addEventListener("click", function () {
      if (panel.hidden) openPanel();
      else closePanel();
    });
    closeBtn.addEventListener("click", closePanel);
    topics.addEventListener("click", function (event) {
      var button = event.target.closest("[data-topic]");
      if (!button) return;
      showTopic(topicById(button.getAttribute("data-topic")));
    });
    query.addEventListener("keydown", function (event) {
      if (event.key !== "Enter") return;
      event.preventDefault();
      showTopic(matchTopic(query.value));
    });
    query.addEventListener("change", function () {
      showTopic(matchTopic(query.value));
    });
    document.addEventListener("keydown", function (event) {
      if (event.key === "Escape" && !panel.hidden) closePanel();
    });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mount);
  else mount();
})();
