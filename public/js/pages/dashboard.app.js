/* dashboard.html: "Get the app" in the corner of the banner. Not shown to people already in the phone app or the
   installed site. */
(function () {
  "use strict";
  var link = document.getElementById("getApp");
  if (link && window.PW && PW.install && !PW.install.installed()) link.hidden = false;
})();
