// Runs first inside the one-file apps (CRM, Manuscript, Studio builder) in the demo artifact:
// links to /apps go back to the demo's own screens, and server calls get stand-in answers.
(function () {
  var go = function (href) { parent.postMessage({ demoGo: href }, "*"); };
  addEventListener("click", function (e) {
    var a = e.target.closest && e.target.closest("a[href]");
    if (!a) return;
    var href = a.getAttribute("href");
    if (href.indexOf("/apps") === 0) { e.preventDefault(); e.stopPropagation(); go(href); }
  }, true);
  var realFetch = window.fetch;
  var answer = function (body, status) { return Promise.resolve(new Response(JSON.stringify(body), { status: status || 200, headers: { "content-type": "application/json" } })); };
  window.fetch = function (url, opts) {
    if (String(url).indexOf("/apps/") !== 0) return realFetch.apply(this, arguments);
    var body = {};
    try { body = JSON.parse(opts.body); } catch (e) {}
    if (String(url).indexOf("/apps/manuscript/api") === 0) {
      if (body.action === "logout") { go("/apps/login"); }
      return answer({ ok: true, sessions: [] });
    }
    return answer({ error: "This is a demo, so that isn't connected." }, 400);
  };
})();
