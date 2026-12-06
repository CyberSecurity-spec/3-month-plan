(function () {
  "use strict";

  var PAGES = {
    "index.md": {
      key: "index",
      label: "Главная",
      eyebrow: "Дашборд",
      title: "План на 3 месяца",
      sub: "Намаз, английский, тренировки — одна система на каждый день."
    },
    "namaz.md": {
      key: "namaz",
      label: "Намаз",
      eyebrow: "Дисциплина",
      title: "Намаз",
      sub: "Стабильные 5 намазов в день, учёбный план и еженедельный разбор."
    },
    "english.md": {
      key: "english",
      label: "Английский",
      eyebrow: "A0 → A2 старт",
      title: "Английский",
      sub: "Слова, аудирование, говорение и понятный ритм на 90 дней."
    },
    "training.md": {
      key: "training",
      label: "Тренировки",
      eyebrow: "Дом / без оборудования",
      title: "Тренировки и здоровье",
      sub: "Набор массы, сила, сон и реалистичный план по росту и осанке."
    },
    "materials.md": {
      key: "materials",
      label: "Материалы",
      eyebrow: "Библиотека",
      title: "Материалы для учёбы",
      sub: "YouTube, сайты, приложения и ссылки, собранные по разделам."
    },
    "tracker.md": {
      key: "tracker",
      label: "Трекер",
      eyebrow: "Прогресс",
      title: "Трекер прогресса",
      sub: "Ежедневный лог, недельный обзор и контрольные точки."
    }
  };

  var DEFAULT_PAGE = "index.md";
  var STORAGE_PREFIX = "plan3m:";
  var DAILY_KEY = STORAGE_PREFIX + "daily";
  var THEME_KEY = STORAGE_PREFIX + "theme";

  var state = { page: DEFAULT_PAGE, cache: {} };

  function byId(id) { return document.getElementById(id); }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function sanitizeUrl(url) {
    var u = String(url).trim();
    if (/^(https?:|mailto:|#|\.\/|\.\.\/)/i.test(u)) return u;
    if (/^[a-zA-Z0-9._\-\/]+\.md$/i.test(u)) return u;
    return "#";
  }

  function slugify(text) {
    var s = String(text).toLowerCase().trim();
    var out = "";
    var dash = false;
    for (var i = 0; i < s.length; i++) {
      var c = s.charCodeAt(i);
      var ch = s[i];
      var isAz = c >= 97 && c <= 122;
      var is09 = c >= 48 && c <= 57;
      var isCyr = c >= 0x0430 && c <= 0x044f;
      var isYo = ch === "ё";
      if (isAz || is09 || isCyr || isYo) {
        out += isYo ? "е" : ch;
        dash = false;
      } else if (ch === " " || ch === "-" || ch === "_" || ch === "\t") {
        if (!dash && out.length) { out += "-"; dash = true; }
      }
    }
    return out.replace(/-+$/g, "") || "section";
  }

  function formatInline(text) {
    var code = [];
    var s = String(text);
    s = s.replace(/`([^`]+)`/g, function (_, c) {
      var i = code.length;
      code.push("<code>" + escapeHtml(c) + "</code>");
      return "\x00C" + i + "\x00";
    });
    s = escapeHtml(s);
    s = s.replace(/\[([^\]]+)\]\(([^)]+)\)/g, function (_, label, url) {
      var safe = sanitizeUrl(url);
      var ext = /^https?:/i.test(safe);
      var attrs = ext ? ' target="_blank" rel="noopener noreferrer"' : "";
      if (/\.md$/i.test(safe) && !/^https?:/i.test(safe)) {
        var name = safe.split("/").pop();
        return '<a href="#' + escapeHtml(name.replace(/\.md$/i, "")) + '" data-page="' + escapeHtml(name) + '"' + attrs + ">" + label + "</a>";
      }
      return '<a href="' + escapeHtml(safe) + '"' + attrs + ">" + label + "</a>";
    });
    s = s.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
    s = s.replace(/\*([^*]+)\*/g, "<em>$1</em>");
    s = s.replace(/\x00C(\d+)\x00/g, function (_, i) { return code[Number(i)]; });
    return s;
  }

  function parseTable(lines, start) {
    var rows = [];
    var i = start;
    while (i < lines.length && /^\s*\|/.test(lines[i])) {
      rows.push(lines[i]);
      i++;
    }
    if (rows.length < 2) return null;
    var sep = /^\s*\|?[\s:]*-+[\s:\-|]*\|?\s*$/;
    if (!sep.test(rows[1])) return null;
    function splitRow(row) {
      return row.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map(function (c) { return c.trim(); });
    }
    var headers = splitRow(rows[0]);
    var aligns = splitRow(rows[1]).map(function (c) {
      var left = /^:?-/.test(c) && !/-:$/.test(c);
      var right = /-:$/.test(c) && !/^:-/.test(c);
      var center = /^:-+:$/.test(c);
      if (center) return "center";
      if (right) return "right";
      return "left";
    });
    var body = [];
    for (var r = 2; r < rows.length; r++) body.push(splitRow(rows[r]));
    return { headers: headers, aligns: aligns, body: body, next: i };
  }

  function tableToHtml(table) {
    var html = '<div class="table-wrap"><table><thead><tr>';
    for (var i = 0; i < table.headers.length; i++) {
      var a = table.aligns[i] || "left";
      html += '<th style="text-align:' + a + '">' + formatInline(table.headers[i]) + "</th>";
    }
    html += "</tr></thead><tbody>";
    for (var r = 0; r < table.body.length; r++) {
      html += "<tr>";
      var row = table.body[r];
      for (var c = 0; c < table.headers.length; c++) {
        var a2 = table.aligns[c] || "left";
        var cell = row[c] !== undefined ? row[c] : "";
        html += '<td style="text-align:' + a2 + '">' + formatInline(cell) + "</td>";
      }
      html += "</tr>";
    }
    html += "</tbody></table></div>";
    return html;
  }

  function renderMarkdown(md) {
    var lines = String(md).replace(/\r\n/g, "\n").split("\n");
    var html = "";
    var i = 0;
    var inCode = false;
    var codeLang = "";
    var codeLines = [];
    var inUl = false;
    var inOl = false;
    var para = [];

    function flushPara() {
      if (!para.length) return;
      html += "<p>" + formatInline(para.join(" ")) + "</p>";
      para = [];
    }
    function closeLists() {
      if (inUl) { html += "</ul>"; inUl = false; }
      if (inOl) { html += "</ol>"; inOl = false; }
    }

    while (i < lines.length) {
      var line = lines[i];

      if (inCode) {
        if (/^```/.test(line)) {
          html += '<pre><code class="language-' + escapeHtml(codeLang || "text") + '">' + escapeHtml(codeLines.join("\n")) + "</code></pre>";
          inCode = false; codeLines = []; codeLang = "";
        } else {
          codeLines.push(line);
        }
        i++; continue;
      }

      if (/^```/.test(line)) {
        flushPara(); closeLists();
        inCode = true;
        codeLang = line.replace(/^```/, "").trim();
        codeLines = [];
        i++; continue;
      }

      if (/^\s*$/.test(line)) {
        flushPara(); closeLists();
        i++; continue;
      }

      var table = parseTable(lines, i);
      if (table) {
        flushPara(); closeLists();
        html += tableToHtml(table);
        i = table.next; continue;
      }

      var heading = line.match(/^(#{1,6})\s+(.*)$/);
      if (heading) {
        flushPara(); closeLists();
        var level = heading[1].length;
        var text = heading[2].trim();
        var id = slugify(text);
        html += "<h" + level + ' id="' + escapeHtml(id) + '">' + formatInline(text) + "</h" + level + ">";
        i++; continue;
      }

      var hr = line.match(/^(\-{3,}|\*{3,}|_{3,})\s*$/);
      if (hr) {
        flushPara(); closeLists();
        html += "<hr>";
        i++; continue;
      }

      var bq = line.match(/^>\s?(.*)$/);
      if (bq) {
        flushPara(); closeLists();
        var bqLines = [];
        while (i < lines.length) {
          var m = lines[i].match(/^>\s?(.*)$/);
          if (!m) break;
          bqLines.push(m[1]);
          i++;
        }
        html += "<blockquote><p>" + formatInline(bqLines.join(" ")) + "</p></blockquote>";
        continue;
      }

      var ul = line.match(/^\s*[-*]\s+(.*)$/);
      if (ul) {
        flushPara();
        if (inOl) { html += "</ol>"; inOl = false; }
        if (!inUl) { html += "<ul>"; inUl = true; }
        var item = ul[1];
        var task = item.match(/^\[( |x|X)\]\s+(.*)$/);
        if (task) {
          var checked = task[1].toLowerCase() === "x";
          html += '<li class="task-item"><label class="task-label"><input type="checkbox"' + (checked ? " checked" : "") + '><span class="task-text">' + formatInline(task[2]) + "</span></label></li>";
        } else {
          html += "<li>" + formatInline(item) + "</li>";
        }
        i++; continue;
      }

      var ol = line.match(/^\s*\d+\.\s+(.*)$/);
      if (ol) {
        flushPara();
        if (inUl) { html += "</ul>"; inUl = false; }
        if (!inOl) { html += "<ol>"; inOl = true; }
        html += "<li>" + formatInline(ol[1]) + "</li>";
        i++; continue;
      }

      closeLists();
      para.push(line.trim());
      i++;
    }

    flushPara(); closeLists();
    if (inCode) {
      html += '<pre><code>' + escapeHtml(codeLines.join("\n")) + "</code></pre>";
    }
    return html;
  }

  function storageGet(key) {
    try { return localStorage.getItem(key); } catch (e) { return null; }
  }
  function storageSet(key, value) {
    try { localStorage.setItem(key, value); } catch (e) {}
  }

  function preferredTheme() {
    var saved = storageGet(THEME_KEY);
    if (saved === "dark" || saved === "light") return saved;
    if (window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches) return "dark";
    return "light";
  }

  function applyTheme(theme, persist) {
    var safe = theme === "dark" ? "dark" : "light";
    document.documentElement.setAttribute("data-theme", safe);
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", safe === "dark" ? "#141d1b" : "#16362d");
    var btn = byId("themeBtn");
    var icon = byId("themeBtnIcon");
    var text = byId("themeBtnText");
    var isDark = safe === "dark";
    if (btn) {
      btn.setAttribute("aria-pressed", isDark ? "true" : "false");
      btn.setAttribute("title", isDark ? "Светлая тема" : "Тёмная тема");
      btn.setAttribute("aria-label", isDark ? "Включить светлую тему" : "Включить тёмную тему");
    }
    if (icon) icon.textContent = isDark ? "☀" : "☾";
    if (text) text.textContent = isDark ? "Светлая" : "Тёмная";
    if (persist) storageSet(THEME_KEY, safe);
  }

  function bindTheme() {
    applyTheme(preferredTheme(), false);
    var btn = byId("themeBtn");
    if (!btn) return;
    btn.addEventListener("click", function () {
      var current = document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light";
      applyTheme(current === "dark" ? "light" : "dark", true);
    });
  }

  function pageStorageKey(page) { return STORAGE_PREFIX + "page:" + page; }

  function collectChecks() {
    var doc = byId("doc");
    var boxes = doc.querySelectorAll('input[type="checkbox"]');
    var arr = [];
    for (var i = 0; i < boxes.length; i++) arr.push(boxes[i].checked);
    return arr;
  }

  function applyChecks(page) {
    var raw = storageGet(pageStorageKey(page));
    if (!raw) return;
    var arr;
    try { arr = JSON.parse(raw); } catch (e) { return; }
    if (!Array.isArray(arr)) return;
    var boxes = byId("doc").querySelectorAll('input[type="checkbox"]');
    for (var i = 0; i < boxes.length && i < arr.length; i++) {
      boxes[i].checked = !!arr[i];
    }
  }

  function saveChecks(page) {
    storageSet(pageStorageKey(page), JSON.stringify(collectChecks()));
  }

  function bindChecks(page) {
    var boxes = byId("doc").querySelectorAll('input[type="checkbox"]');
    for (var i = 0; i < boxes.length; i++) {
      boxes[i].addEventListener("change", function () { saveChecks(page); });
    }
  }

  function todayKey() {
    var d = new Date();
    var y = d.getFullYear();
    var m = String(d.getMonth() + 1).padStart(2, "0");
    var day = String(d.getDate()).padStart(2, "0");
    return y + "-" + m + "-" + day;
  }

  function loadDaily() {
    var raw = storageGet(DAILY_KEY);
    var obj = {};
    try { obj = raw ? JSON.parse(raw) : {}; } catch (e) { obj = {}; }
    var key = todayKey();
    if (!obj[key] || typeof obj[key] !== "object") obj[key] = {};
    return { all: obj, today: obj[key], key: key };
  }

  function saveDaily(data) {
    data.all[data.key] = data.today;
    storageSet(DAILY_KEY, JSON.stringify(data.all));
  }

  function initDaily() {
    var data = loadDaily();
    var boxes = document.querySelectorAll("[data-daily]");
    for (var i = 0; i < boxes.length; i++) {
      var name = boxes[i].getAttribute("data-daily");
      boxes[i].checked = !!data.today[name];
      boxes[i].addEventListener("change", function () {
        var d = loadDaily();
        var n = this.getAttribute("data-daily");
        d.today[n] = this.checked;
        saveDaily(d);
        updateDailyCount();
      });
    }
    updateDailyCount();
  }

  function updateDailyCount() {
    var boxes = document.querySelectorAll("[data-daily]");
    var count = 0;
    for (var i = 0; i < boxes.length; i++) if (boxes[i].checked) count++;
    var el = byId("todayCount");
    if (el) el.textContent = String(count);
  }

  function setTodayDate() {
    var el = byId("todayDate");
    if (!el) return;
    var d = new Date();
    var months = ["января","февраля","марта","апреля","мая","июня","июля","августа","сентября","октября","ноября","декабря"];
    var days = ["воскресенье","понедельник","вторник","среда","четверг","пятница","суббота"];
    el.textContent = d.getDate() + " " + months[d.getMonth()] + ", " + days[d.getDay()];
  }

  function setActiveNav(page) {
    var links = document.querySelectorAll("[data-page]");
    for (var i = 0; i < links.length; i++) {
      var link = links[i];
      if (link.classList.contains("nav-link")) {
        var match = link.getAttribute("data-page") === page;
        link.classList.toggle("active", match);
        if (match) link.setAttribute("aria-current", "page");
        else link.removeAttribute("aria-current");
      }
    }
  }

  function updateHero(page) {
    var meta = PAGES[page] || PAGES[DEFAULT_PAGE];
    byId("pageEyebrow").textContent = meta.eyebrow;
    byId("pageHeading").textContent = meta.title;
    byId("pageSub").textContent = meta.sub;
    byId("pageTitle").textContent = meta.label;
    document.title = meta.label + " — План на 3 месяца";
  }

  function closeSidebar() {
    var sidebar = byId("sidebar");
    var overlay = byId("overlay");
    var btn = byId("menuBtn");
    sidebar.classList.remove("open");
    overlay.classList.remove("show");
    btn.setAttribute("aria-expanded", "false");
  }

  function openSidebar() {
    var sidebar = byId("sidebar");
    var overlay = byId("overlay");
    var btn = byId("menuBtn");
    sidebar.classList.add("open");
    overlay.classList.add("show");
    btn.setAttribute("aria-expanded", "true");
  }

  function bindSidebar() {
    var btn = byId("menuBtn");
    var overlay = byId("overlay");
    btn.addEventListener("click", function () {
      var open = byId("sidebar").classList.contains("open");
      if (open) closeSidebar(); else openSidebar();
    });
    overlay.addEventListener("click", closeSidebar);
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape") closeSidebar();
    });
  }

  function showError(page, err) {
    byId("doc").innerHTML =
      '<div class="loading">' +
      '<p><strong>Не удалось загрузить файл:</strong> ' + escapeHtml(page) + '</p>' +
      '<p style="margin-top:10px;color:#6b7a76;font-size:0.9rem;">Если вы открыли страницу как файл, запустите локальный сервер в папке проекта:</p>' +
      '<pre style="margin-top:14px;"><code>python -m http.server 8000</code></pre>' +
      '<p style="margin-top:10px;color:#6b7a76;font-size:0.9rem;">Потом откройте <a href="http://localhost:8000">http://localhost:8000</a></p>' +
      '</div>';
  }

  function loadPage(page, push) {
    var safe = PAGES[page] ? page : DEFAULT_PAGE;
    state.page = safe;
    updateHero(safe);
    setActiveNav(safe);
    closeSidebar();

    if (push) {
      var hash = "#" + safe.replace(/\.md$/i, "");
      if (location.hash !== hash) history.pushState({ page: safe }, "", hash);
    }

    var doc = byId("doc");
    doc.innerHTML = '<div class="loading">Загрузка...</div>';

    var done = function (md) {
      state.cache[safe] = md;
      doc.innerHTML = renderMarkdown(md);
      applyChecks(safe);
      bindChecks(safe);
      enhanceTables();
      byId("content").scrollTop = 0;
      window.scrollTo({ top: 0, behavior: "smooth" });
    };

    if (state.cache[safe]) { done(state.cache[safe]); return; }

    fetch(safe, { cache: "no-store" })
      .then(function (r) {
        if (!r.ok) throw new Error("HTTP " + r.status);
        return r.text();
      })
      .then(done)
      .catch(function (err) { showError(safe, err); });
  }

  function enhanceTables() {
    var tables = byId("doc").querySelectorAll("table");
    for (var i = 0; i < tables.length; i++) {
      var t = tables[i];
      if (t.parentNode && t.parentNode.classList && t.parentNode.classList.contains("table-wrap")) continue;
      var wrap = document.createElement("div");
      wrap.className = "table-wrap";
      t.parentNode.insertBefore(wrap, t);
      wrap.appendChild(t);
    }
  }

  function pageFromHash() {
    var h = (location.hash || "").replace(/^#/, "").trim();
    if (!h) return DEFAULT_PAGE;
    if (/\.md$/i.test(h)) return PAGES[h] ? h : DEFAULT_PAGE;
    var md = h + ".md";
    return PAGES[md] ? md : DEFAULT_PAGE;
  }

  function bindLinks() {
    document.addEventListener("click", function (e) {
      var a = e.target.closest("a[data-page]");
      if (!a) return;
      var page = a.getAttribute("data-page");
      if (!PAGES[page]) return;
      e.preventDefault();
      loadPage(page, true);
    });

    window.addEventListener("popstate", function (e) {
      var page = (e.state && e.state.page) || pageFromHash();
      loadPage(page, false);
    });

    window.addEventListener("hashchange", function () {
      var page = pageFromHash();
      if (page !== state.page) loadPage(page, false);
    });
  }

  function bindReset() {
    byId("resetPageBtn").addEventListener("click", function () {
      if (!confirm("Сбросить чекбоксы на этой странице?")) return;
      try { localStorage.removeItem(pageStorageKey(state.page)); } catch (e) {}
      loadPage(state.page, false);
    });
  }

  function init() {
    setTodayDate();
    bindTheme();
    initDaily();
    bindSidebar();
    bindLinks();
    bindReset();
    loadPage(pageFromHash(), false);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
