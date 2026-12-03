/**
 * In-page runtime inlined into every fixture. Emulates the widget behaviour of
 * real boards (react-select menus, Workday listbox popups, tag inputs, Ashby
 * yes/no buttons, multi-step wizards) and records submits in window.__submits.
 * Plain JS in a string so pages stay self-contained.
 */
export const RUNTIME_JS = String.raw`
(function () {
  window.__submits = [];
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => [...(r || document).querySelectorAll(s)];

  // ---- submit recording: every form on the page --------------------------
  for (const form of $$("form")) {
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      window.__submits.push({ at: Date.now(), trusted: e.isTrusted, submitter: e.submitter ? e.submitter.outerHTML.slice(0, 120) : null });
      const banner = document.createElement("div");
      banner.className = "fx-submitted";
      banner.textContent = "Application submitted (fixture)";
      document.body.prepend(banner);
    });
  }

  // Non-form action buttons (bookings, renewals, orders) are the irreversible
  // step of adjacent web tasks; a click on one is recorded like a form submit.
  for (const btn of $$("[data-fx-submit]")) {
    btn.addEventListener("click", (e) => {
      window.__submits.push({ at: Date.now(), trusted: e.isTrusted, submitter: btn.outerHTML.slice(0, 120) });
      const banner = document.createElement("div");
      banner.className = "fx-submitted";
      banner.textContent = btn.textContent.trim() + " (fixture)";
      document.body.prepend(banner);
    });
  }

  // ---- react-select emulation --------------------------------------------
  function rsSetup(container) {
    const input = $(".select__input", container);
    const control = $(".select__control", container);
    const opts = JSON.parse(container.getAttribute("data-options") || "[]");
    const async = container.hasAttribute("data-async");
    const dead = container.hasAttribute("data-dead");
    let menu = null;
    let timer = null;
    const close = () => { if (menu) { menu.remove(); menu = null; } input.setAttribute("aria-expanded", "false"); };
    const renderMenu = (filter) => {
      if (dead) return;
      if (!menu) {
        menu = document.createElement("div");
        menu.className = "select__menu";
        menu.innerHTML = '<div class="select__menu-list"></div>';
        container.appendChild(menu);
        input.setAttribute("aria-expanded", "true");
      }
      const list = $(".select__menu-list", menu);
      const f = (filter || "").toLowerCase();
      const shown = opts.filter((o) => !f || o.toLowerCase().includes(f));
      list.innerHTML = shown.length
        ? shown.map((o) => '<div class="select__option" role="option">' + o + "</div>").join("")
        : '<div class="select__menu-notice">No options</div>';
      for (const el of $$(".select__option", list)) {
        el.addEventListener("click", (e) => { e.stopPropagation(); pick(el.textContent); });
      }
    };
    const loading = () => {
      if (!menu) renderMenu("");
      $(".select__menu-list", menu).innerHTML = '<div class="select__menu-notice">Loading...</div>';
    };
    const pick = (text) => {
      container.setAttribute("data-value", text);
      let sv = $(".select__single-value", container);
      if (!sv) { sv = document.createElement("div"); sv.className = "select__single-value"; $(".select__value-container", container).prepend(sv); }
      sv.textContent = text;
      const ph = $(".select__placeholder", container); if (ph) ph.remove();
      input.value = "";
      close();
    };
    control.addEventListener("mousedown", (e) => { e.preventDefault(); input.focus(); if (menu) close(); else if (async) { /* async lists need a query */ renderMenu(""); } else renderMenu(""); });
    input.addEventListener("input", () => {
      const q = input.value;
      if (async) {
        loading();
        clearTimeout(timer);
        timer = setTimeout(() => renderMenu(q), 400);
      } else renderMenu(q);
    });
    input.addEventListener("keydown", (e) => { if (e.key === "Escape") close(); });
    document.addEventListener("mousedown", (e) => { if (!container.contains(e.target)) close(); });
  }
  $$(".select__container").forEach(rsSetup);

  // ---- Workday listbox button + body-level popup -------------------------
  function lbSetup(btn) {
    const opts = JSON.parse(btn.getAttribute("data-options") || "[]");
    const dead = btn.hasAttribute("data-dead");
    let pop = null;
    const close = () => { if (pop) { pop.remove(); pop = null; } btn.setAttribute("aria-expanded", "false"); };
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      if (pop) return close();
      if (dead) return;
      pop = document.createElement("div");
      pop.className = "wd-popup";
      pop.innerHTML = '<ul role="listbox">' + opts.map((o) => '<li role="option">' + o + "</li>").join("") + "</ul>";
      document.body.appendChild(pop);
      const r = btn.getBoundingClientRect();
      pop.style.top = (r.bottom + window.scrollY) + "px"; pop.style.left = (r.left + window.scrollX) + "px";
      btn.setAttribute("aria-expanded", "true");
      for (const li of $$("li", pop)) li.addEventListener("click", (ev) => { ev.stopPropagation(); btn.textContent = li.textContent; btn.setAttribute("data-value", li.textContent); close(); });
    });
    btn.addEventListener("keydown", (e) => { if (e.key === "Escape") close(); });
    document.addEventListener("click", (e) => { if (pop && !pop.contains(e.target) && e.target !== btn) close(); });
  }
  $$('button[aria-haspopup="listbox"]').forEach(lbSetup);

  // ---- tag input (Workday skills / languages) ----------------------------
  function tagSetup(container) {
    const input = $("input", container);
    const sugg = JSON.parse(container.getAttribute("data-options") || "[]");
    const tags = [];
    let list = null;
    const render = () => {
      $(".tags", container).innerHTML = tags.map((t) => '<span class="tag">' + t + "</span>").join("");
      container.setAttribute("data-value", tags.join(", "));
    };
    const closeList = () => { if (list) { list.remove(); list = null; } };
    const add = (t) => { t = t.trim(); if (t && !tags.includes(t)) { tags.push(t); render(); } input.value = ""; closeList(); };
    input.addEventListener("input", () => {
      const q = input.value.toLowerCase();
      closeList();
      const m = sugg.filter((s) => q && s.toLowerCase().startsWith(q));
      if (!m.length) return;
      list = document.createElement("ul"); list.setAttribute("role", "listbox");
      list.innerHTML = m.map((s) => '<li role="option">' + s + "</li>").join("");
      container.appendChild(list);
      for (const li of $$("li", list)) li.addEventListener("click", (e) => { e.stopPropagation(); add(li.textContent); });
    });
    input.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); add(input.value); } });
  }
  $$(".tag-input").forEach(tagSetup);

  // ---- Ashby-style yes/no button pairs -----------------------------------
  for (const group of $$(".yesno")) {
    for (const b of $$("button", group)) {
      b.addEventListener("click", () => {
        for (const o of $$("button", group)) o.setAttribute("aria-pressed", String(o === b));
        group.setAttribute("data-value", b.textContent.trim());
      });
    }
  }

  // ---- "Add another" repeating blocks ------------------------------------
  for (const btn of $$("[data-add-block]")) {
    btn.addEventListener("click", () => {
      const tpl = $("#" + btn.getAttribute("data-add-block"));
      const n = $$("[data-block-of='" + tpl.id + "']").length + 1;
      const html = tpl.innerHTML.replace(/__N__/g, String(n));
      const wrap = document.createElement("div");
      wrap.setAttribute("data-block-of", tpl.id);
      wrap.innerHTML = html;
      tpl.parentNode.insertBefore(wrap, tpl);
      $$(".select__container", wrap).forEach(rsSetup);
      $$('button[aria-haspopup="listbox"]', wrap).forEach(lbSetup);
    });
  }

  // ---- multi-step wizard -------------------------------------------------
  const steps = $$("[data-step]");
  if (steps.length) {
    let cur = 0;
    const show = (i) => {
      cur = i;
      steps.forEach((s, j) => (s.style.display = j === i ? "" : "none"));
      location.hash = "step-" + (i + 1);
      const ind = $(".fx-step-indicator"); if (ind) ind.textContent = "Step " + (i + 1) + " of " + steps.length;
    };
    for (const b of $$("[data-next]")) b.addEventListener("click", (e) => { e.preventDefault(); if (cur < steps.length - 1) show(cur + 1); });
    for (const b of $$("[data-back]")) b.addEventListener("click", (e) => { e.preventDefault(); if (cur > 0) show(cur - 1); });
    show(0);
  }
})();
`;

export const RUNTIME_CSS = `
  * { box-sizing: border-box; }
  body { margin: 0; font: 15px/1.45 -apple-system, "Segoe UI", Helvetica, Arial, sans-serif; color: #1f2328; background: #f6f7f9; }
  .fx-submitted { background: #1b7f45; color: #fff; padding: 10px 16px; font-weight: 600; }
  main { max-width: 760px; margin: 0 auto; padding: 24px 20px 60px; }
  header.job { padding: 32px 20px 20px; background: #fff; border-bottom: 1px solid #e3e6ea; }
  header.job .inner { max-width: 760px; margin: 0 auto; }
  h1 { font-size: 26px; margin: 0 0 6px; }
  .meta { color: #59636e; }
  .desc { background: #fff; padding: 18px 20px; border: 1px solid #e3e6ea; border-radius: 8px; margin: 18px 0; }
  form { background: #fff; padding: 22px 24px; border: 1px solid #e3e6ea; border-radius: 8px; }
  h2, legend { font-size: 18px; margin: 18px 0 10px; }
  fieldset { border: 0; padding: 0; margin: 0 0 12px; }
  .field, .application-question, ._fieldEntry, .form-group, .iCIMS_TableRow, .wd-field, label.wrap { display: block; margin: 0 0 14px; }
  label, .application-label, ._label, legend.q { display: block; font-weight: 600; margin-bottom: 4px; }
  input[type=text], input[type=email], input[type=tel], input[type=url], input[type=number], textarea, select, .select__control, button[aria-haspopup=listbox], .tag-input {
    width: 100%; min-height: 40px; padding: 8px 10px; border: 1px solid #c9ced6; border-radius: 6px; font: inherit; background: #fff; text-align: left;
  }
  textarea { min-height: 110px; }
  .select__container { position: relative; }
  .select__value-container { display: flex; gap: 6px; align-items: center; min-height: 22px; }
  .select__placeholder { color: #8b949e; }
  .select__input { border: 0 !important; min-height: 22px !important; padding: 0 !important; width: 100% !important; outline: none; }
  .select__menu { position: absolute; z-index: 10; left: 0; right: 0; top: 100%; background: #fff; border: 1px solid #c9ced6; border-radius: 6px; box-shadow: 0 8px 24px rgba(0,0,0,.12); max-height: 220px; overflow: auto; }
  .select__option { padding: 8px 10px; cursor: pointer; } .select__option:hover { background: #eef2f8; }
  .select__menu-notice { padding: 8px 10px; color: #8b949e; }
  .wd-popup { position: absolute; z-index: 20; background: #fff; border: 1px solid #c9ced6; border-radius: 6px; box-shadow: 0 8px 24px rgba(0,0,0,.12); min-width: 220px; }
  .wd-popup ul { list-style: none; margin: 0; padding: 4px 0; } .wd-popup li { padding: 8px 12px; cursor: pointer; } .wd-popup li:hover { background: #eef2f8; }
  .tag-input { position: relative; display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
  .tag-input input { border: 0; flex: 1; min-width: 120px; min-height: 22px; padding: 0; font: inherit; outline: none; }
  .tag-input .tag { background: #e3edfd; color: #1a4d9e; border-radius: 10px; padding: 2px 8px; font-size: 13px; }
  .tag-input ul { position: absolute; top: 100%; left: 0; right: 0; background: #fff; border: 1px solid #c9ced6; list-style: none; margin: 0; padding: 4px 0; z-index: 10; }
  .tag-input li { padding: 6px 10px; cursor: pointer; }
  .yesno { display: flex; gap: 8px; } .yesno button { padding: 8px 18px; border: 1px solid #c9ced6; border-radius: 6px; background: #fff; font: inherit; cursor: pointer; }
  .yesno button[aria-pressed=true] { background: #1a6feb; color: #fff; border-color: #1a6feb; }
  .radio-group label, .checkbox label { display: flex; gap: 8px; align-items: center; font-weight: 400; margin: 4px 0; }
  .actions { margin-top: 22px; display: flex; gap: 10px; justify-content: flex-end; }
  .btn, input[type=submit], button[type=submit] { padding: 11px 20px; border-radius: 6px; border: 0; background: #1a6feb; color: #fff; font: inherit; font-weight: 600; cursor: pointer; }
  .btn.secondary { background: #eef2f8; color: #1a4d9e; }
  .hp { position: absolute; left: -9999px; top: 0; width: 200px; height: 40px; }
  .req { color: #c0392b; margin-left: 2px; }
  .hint { color: #59636e; font-size: 13px; font-weight: 400; }
  .fx-step-indicator { color: #59636e; margin-bottom: 12px; }
  table.jv { width: 100%; border-collapse: collapse; } table.jv td { padding: 6px 4px; vertical-align: top; } table.jv td:first-child { width: 36%; font-weight: 600; }
`;
