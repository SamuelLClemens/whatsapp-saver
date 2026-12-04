// Pick test. Shows counts, times and presence flags only. Never shows or sends names or content.
const out = document.getElementById("out");
const show = (lines) => { out.textContent = lines.join("\n"); };

function summary(method, allowed, count, ms, hasDb, hasPlist, dbSize) {
  return [
    "Method: " + method,
    "Pick allowed: " + allowed,
    "Files listed: " + count,
    "Time to list: " + ms + " ms",
    "Manifest.db present: " + hasDb,
    "Manifest.plist present: " + hasPlist,
    "Manifest.db size: " + dbSize + " bytes",
  ];
}

document.getElementById("legacy").addEventListener("change", (ev) => {
  const t0 = performance.now();
  const files = Array.from(ev.target.files);
  const db = files.find((f) => f.webkitRelativePath.split("/").length === 2 && f.name === "Manifest.db");
  const pl = files.find((f) => f.webkitRelativePath.split("/").length === 2 && f.name === "Manifest.plist");
  const ms = Math.round(performance.now() - t0);
  show(summary("input webkitdirectory", files.length > 0 ? "yes" : "no files returned (empty or blocked)",
    files.length, ms, !!db, !!pl, db ? db.size : "n/a"));
});

async function walk(dir, tally, top) {
  for await (const entry of dir.values()) {
    if (entry.kind === "file") {
      tally.count += 1;
      if (top && entry.name === "Manifest.db") tally.db = await entry.getFile();
      if (top && entry.name === "Manifest.plist") tally.plist = true;
    } else {
      await walk(entry, tally, false);
    }
  }
}

document.getElementById("modern").addEventListener("click", async () => {
  if (!("showDirectoryPicker" in window)) {
    show(["showDirectoryPicker is not available in this browser."]);
    return;
  }
  let dir;
  try {
    dir = await window.showDirectoryPicker();
  } catch (e) {
    show(["Pick allowed: no", "Error name: " + e.name]);
    return;
  }
  const tally = { count: 0, db: null, plist: false };
  const t0 = performance.now();
  try {
    await walk(dir, tally, true);
  } catch (e) {
    show(["Pick allowed: yes, but listing failed", "Error name: " + e.name]);
    return;
  }
  const ms = Math.round(performance.now() - t0);
  show(summary("showDirectoryPicker", "yes", tally.count, ms, !!tally.db, tally.plist, tally.db ? tally.db.size : "n/a"));
});
