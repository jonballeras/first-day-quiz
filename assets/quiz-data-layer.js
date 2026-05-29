/**
 * Analytics / ESP adapter (mocked for prototype).
 * Production: swap implementation for Klaviyo + Meta CAPI clients.
 */
(function (global) {
  function nowIso() {
    return new Date().toISOString();
  }

  function shortTime(iso) {
    var d = new Date(iso);
    return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
  }

  var EVENT_META = {
    "trackEvent:quiz_answered":   { icon: "✉", color: "#60a5fa", label: "Answer Captured" },
    "trackEvent:quiz_completed":  { icon: "✅", color: "#34d399", label: "Quiz Completed" },
    "trackEvent:quiz_started_over": { icon: "↻", color: "#fbbf24", label: "Quiz Restarted" },
    "captureEmail":               { icon: "✉", color: "#a78bfa", label: "Email Captured" },
    "updateProfile":              { icon: "💾", color: "#38bdf8", label: "Profile Updated" },
    "assignToFlow":               { icon: "📨", color: "#f472b6", label: "Flow Assigned" }
  };

  function getEventMeta(type) {
    if (EVENT_META[type]) return EVENT_META[type];
    if (type.indexOf("assignToFlow:") === 0) return EVENT_META["assignToFlow"];
    if (type.indexOf("trackEvent:") === 0) {
      var sub = type.split(":")[1];
      var key = "trackEvent:" + sub;
      if (EVENT_META[key]) return EVENT_META[key];
      return { icon: "📊", color: "#94a3b8", label: sub.replace(/_/g, " ") };
    }
    return { icon: "•", color: "#94a3b8", label: type };
  }

  function DataLayer(panelEl, options) {
    this.logs = [];
    this.panelEl = panelEl;
    this.sessionId = options.sessionId;
    this.debug = options.debug !== false;
    this.counts = { answers: 0, emails: 0, profiles: 0, flows: 0, completes: 0, restarts: 0 };

    if (this.panelEl) {
      this._statsEl = document.createElement("div");
      this._statsEl.className = "fdq-pipeline-stats";
      this.panelEl.parentNode.insertBefore(this._statsEl, this.panelEl);
      this._renderStats();
    }
  }

  DataLayer.prototype._renderStats = function () {
    if (!this._statsEl) return;
    var c = this.counts;
    this._statsEl.innerHTML =
      '<div class="fdq-pipeline-stat" style="--stat-color:#60a5fa">' +
        '<span class="fdq-pipeline-stat__val">' + c.answers + '</span>' +
        '<span class="fdq-pipeline-stat__lbl">Answers</span>' +
      '</div>' +
      '<div class="fdq-pipeline-stat" style="--stat-color:#a78bfa">' +
        '<span class="fdq-pipeline-stat__val">' + c.emails + '</span>' +
        '<span class="fdq-pipeline-stat__lbl">Emails</span>' +
      '</div>' +
      '<div class="fdq-pipeline-stat" style="--stat-color:#34d399">' +
        '<span class="fdq-pipeline-stat__val">' + c.completes + '</span>' +
        '<span class="fdq-pipeline-stat__lbl">Completes</span>' +
      '</div>' +
      '<div class="fdq-pipeline-stat" style="--stat-color:#f472b6">' +
        '<span class="fdq-pipeline-stat__val">' + c.flows + '</span>' +
        '<span class="fdq-pipeline-stat__lbl">Flows</span>' +
      '</div>';
  };

  DataLayer.prototype._updateCounts = function (type) {
    if (type === "trackEvent:quiz_answered") this.counts.answers++;
    else if (type === "captureEmail") this.counts.emails++;
    else if (type === "trackEvent:quiz_completed") this.counts.completes++;
    else if (type === "trackEvent:quiz_started_over") this.counts.restarts++;
    else if (type === "updateProfile") this.counts.profiles++;
    else if (type.indexOf("assignToFlow:") === 0) this.counts.flows++;
    this._renderStats();
  };

  DataLayer.prototype._log = function (type, payload) {
    var item = { at: nowIso(), type: type, payload: payload };
    this.logs.push(item);

    this._updateCounts(type);

    if (this.panelEl) {
      var meta = getEventMeta(type);
      var line = document.createElement("div");
      line.className = "fdq-pipeline-log";
      line.style.borderLeftColor = meta.color;

      var detail = type;
      if (type === "trackEvent:quiz_answered" && payload.questionId) {
        detail = payload.questionId + " → " + JSON.stringify(payload.selected);
      } else if (type === "captureEmail" && payload.email) {
        detail = payload.email + (payload.acceptsMarketing ? " (opted in)" : " (no opt-in)");
      } else if (type.indexOf("assignToFlow:") === 0) {
        detail = type.split(":")[1] + " → " + (payload.archetype || "");
      } else if (type === "trackEvent:quiz_completed" && payload.archetype) {
        detail = "Archetype: " + payload.archetype;
      } else if (type === "updateProfile") {
        detail = "mode=" + (payload.quiz_mode || "?") + ", score synced";
      }

      line.innerHTML =
        '<div class="fdq-pipeline-log__head">' +
          '<span class="fdq-pipeline-log__badge" style="background:' + meta.color + '">' +
            meta.icon + " " + meta.label +
          '</span>' +
          '<span class="fdq-pipeline-log__time">' + shortTime(item.at) + '</span>' +
        '</div>' +
        '<div class="fdq-pipeline-log__detail">' + detail + '</div>' +
        '<details class="fdq-pipeline-log__raw"><summary>Raw payload</summary>' +
          '<pre>' + JSON.stringify(payload, null, 2) + '</pre>' +
        '</details>';

      this.panelEl.prepend(line);
    }

    if (this.debug && global.console && console.log) {
      console.log("[FDQ DataLayer]", type, payload);
    }
  };

  DataLayer.prototype.captureEmail = function (payload) {
    this._log("captureEmail", payload);
  };

  DataLayer.prototype.updateProfile = function (payload) {
    this._log("updateProfile", payload);
  };

  DataLayer.prototype.trackEvent = function (eventName, payload) {
    this._log("trackEvent:" + eventName, payload);
  };

  DataLayer.prototype.assignToFlow = function (flowName, payload) {
    this._log("assignToFlow:" + flowName, payload);
  };

  global.FDQ = global.FDQ || {};
  global.FDQ.DataLayer = DataLayer;
})(window);
