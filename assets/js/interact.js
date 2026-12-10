(function () {
  var reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  function initMotion() {
    if (reduceMotion || !("IntersectionObserver" in window)) return;
    var nodes = document.querySelectorAll("[data-reveal]");
    if (!nodes.length) return;
    document.documentElement.classList.add("motion");
    var observer = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        entry.target.classList.add("is-in");
        observer.unobserve(entry.target);
      });
    }, { threshold: 0.16 });
    nodes.forEach(function (node) { observer.observe(node); });
  }

  function initPicker(root) {
    var choices = Array.prototype.slice.call(root.querySelectorAll("[data-choice]"));
    var panels = Array.prototype.slice.call(root.querySelectorAll("[data-panel]"));
    var status = root.querySelector("[data-picker-status]");
    if (!choices.length || !panels.length) return;
    root.classList.add("is-ready");

    function select(name, focus) {
      choices.forEach(function (choice) {
        var on = choice.getAttribute("data-choice") === name;
        choice.setAttribute("aria-checked", on ? "true" : "false");
        choice.tabIndex = on ? 0 : -1;
        if (on && focus) choice.focus();
      });
      var summary = "";
      panels.forEach(function (panel) {
        var on = panel.getAttribute("data-panel") === name;
        panel.classList.toggle("is-active", on);
        panel.hidden = !on;
        if (on) summary = panel.innerText.replace(/\s+/g, " ").trim();
      });
      if (status) status.textContent = summary;
    }

    choices.forEach(function (choice, index) {
      choice.addEventListener("click", function () {
        select(choice.getAttribute("data-choice"), false);
      });
      choice.addEventListener("keydown", function (event) {
        var next = index;
        if (event.key === "ArrowRight" || event.key === "ArrowDown") next = (index + 1) % choices.length;
        else if (event.key === "ArrowLeft" || event.key === "ArrowUp") next = (index - 1 + choices.length) % choices.length;
        else if (event.key === "Home") next = 0;
        else if (event.key === "End") next = choices.length - 1;
        else return;
        event.preventDefault();
        select(choices[next].getAttribute("data-choice"), true);
      });
    });

    var current = choices.filter(function (choice) { return choice.getAttribute("aria-checked") === "true"; })[0];
    select((current || choices[0]).getAttribute("data-choice"), false);
  }

  function initRoadmap(root) {
    var tabs = Array.prototype.slice.call(root.querySelectorAll('[role="tab"]'));
    var panels = Array.prototype.slice.call(root.querySelectorAll('[role="tabpanel"]'));
    if (!tabs.length || tabs.length !== panels.length) return;

    function select(index, focus) {
      tabs.forEach(function (tab, i) {
        var on = i === index;
        tab.setAttribute("aria-selected", on ? "true" : "false");
        tab.tabIndex = on ? 0 : -1;
        if (on && focus) tab.focus();
      });
      panels.forEach(function (panel, i) {
        var on = i === index;
        panel.hidden = !on;
        panel.tabIndex = on ? 0 : -1;
      });
    }

    tabs.forEach(function (tab, index) {
      tab.addEventListener("click", function () { select(index, false); });
      tab.addEventListener("keydown", function (event) {
        var next = index;
        if (event.key === "ArrowRight" || event.key === "ArrowDown") next = (index + 1) % tabs.length;
        else if (event.key === "ArrowLeft" || event.key === "ArrowUp") next = (index - 1 + tabs.length) % tabs.length;
        else if (event.key === "Home") next = 0;
        else if (event.key === "End") next = tabs.length - 1;
        else return;
        event.preventDefault();
        select(next, true);
      });
    });

    var selected = tabs.findIndex(function (tab) { return tab.getAttribute("aria-selected") === "true"; });
    select(selected < 0 ? 0 : selected, false);

    var line = root.querySelector(".roadmap-line");
    if (!line) return;
    if (reduceMotion || !("IntersectionObserver" in window)) {
      line.classList.add("is-drawn");
      return;
    }
    document.documentElement.classList.add("motion");
    var observer = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        line.classList.add("is-drawn");
        observer.disconnect();
      });
    }, { threshold: 0.35 });
    observer.observe(root);
  }

  function initSelfCheck(form) {
    var button = form.querySelector("[data-self-check-run]");
    var result = form.querySelector("[data-self-check-result]");
    if (!button || !result) return;
    var items = [
      ["registrations", "Registrations"],
      ["narrative", "Capability narrative"],
      ["capacity", "Capacity"],
      ["paperwork", "Paperwork"],
      ["bonding", "Insurance and bonding"]
    ];
    function show() {
      var missing = [];
      var unanswered = false;
      items.forEach(function (item) {
        var chosen = form.querySelector('input[name="' + item[0] + '"]:checked');
        if (!chosen) unanswered = true;
        else if (chosen.value === "no") missing.push(item[1]);
      });
      result.hidden = false;
      result.replaceChildren();
      var note = document.createElement("p");
      note.textContent = "This is a self-check, not advice. Nothing was stored and nothing was sent.";
      result.appendChild(note);
      if (unanswered) {
        var ask = document.createElement("p");
        ask.textContent = "Answer each question to see the areas to work on.";
        result.appendChild(ask);
      } else if (!missing.length) {
        var clear = document.createElement("p");
        clear.textContent = "On these five items, you answered yes. This is still not a review of a specific notice.";
        result.appendChild(clear);
      } else {
        var lead = document.createElement("p");
        lead.textContent = "Areas to work on, from the items already described on this site:";
        var list = document.createElement("ul");
        missing.forEach(function (label) {
          var li = document.createElement("li");
          li.textContent = label;
          list.appendChild(li);
        });
        result.appendChild(lead);
        result.appendChild(list);
      }
      result.focus();
    }
    form.addEventListener("submit", function (event) { event.preventDefault(); });
    button.addEventListener("click", show);
  }

  function init() {
    document.querySelectorAll("[data-picker]").forEach(initPicker);
    document.querySelectorAll("[data-roadmap]").forEach(initRoadmap);
    document.querySelectorAll("[data-self-check]").forEach(initSelfCheck);
    initMotion();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
