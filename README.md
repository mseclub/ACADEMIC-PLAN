# MSE Study Plan (stand-alone)

The interactive Study Plan from the MSE Digital Hub, as its own one-page site.

- `index.html` - the page
- `plan-data.js` - courses, prerequisites and electives (edit here)
- `config.js` - course Telegram groups
- `planner.js` - the planner itself (normally no need to edit)
- `styles.css`, `fx.js` - look and moving background (same as the main site)
- `MSE-official-roadmap.pdf` - the file the "Download PDF" button gives on the official roadmap

All files sit in one folder on purpose: keep them together, with no sub-folders.
No server code or database is needed (GitHub Pages works too): upload the folder to any web host (InfinityFree works) and open index.html.
Each student's plan and finished courses are saved in their own browser.
