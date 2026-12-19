/* dashboard.html: page script (moved out of the HTML so the site can forbid inline scripts). */
(function () {
  var now = new Date();
  var label = document.getElementById('todayLabel');
  if (label) label.textContent = now.toLocaleString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' });
  var tips = ["Look over your spending once a week. Small leaks are easier to fix before the month ends.", "Set goals you can keep. A smaller monthly saving you hit beats a big one you skip.", "Give flexible categories a fixed amount, like an envelope of cash, and stop when it runs out.", "Move your savings out on payday, before the month has a chance to spend it."];
  var week = Math.floor((now - new Date(now.getFullYear(), 0, 1)) / 6048e5);
  document.getElementById('tipText').textContent = 'Tip: ' + tips[week % tips.length];
})();
