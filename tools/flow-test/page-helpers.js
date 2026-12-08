// Page-side helpers for tools/flow-test/run-chrome.py. Local test code, never published.
// Injected into every document by the driver. Defines window.__t and the stand-in for the folder picker:
// showDirectoryPicker answers from the origin private file system (OPFS), so no dialog is needed.
// The stand-in exists only in the test browser: the driver adds it with Page.addScriptToEvaluateOnNewDocument,
// and nothing under site/ contains it, so a normal visit cannot reach it.
(() => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const hex = (buf) => Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');

  function wrapFile(f) {
    return {
      kind: 'file',
      name: f.name,
      getFile: () => f.getFile(),
      async createWritable(o) {
        if (window.__t.delay) await sleep(window.__t.delay);
        return f.createWritable(o);
      },
    };
  }
  function wrapDir(d) {
    return {
      kind: 'directory',
      name: d.name,
      async getDirectoryHandle(n, o) { return wrapDir(await d.getDirectoryHandle(n, o)); },
      async getFileHandle(n, o) { return wrapFile(await d.getFileHandle(n, o)); },
      removeEntry: (n, o) => d.removeEntry(n, o),
      values: () => d.values(),
    };
  }

  const t = {
    delay: 0, inName: '', outName: '', picks: [],
    sleep,
    async root() { return navigator.storage.getDirectory(); },
    async until(fn, ms = 20000) {
      const end = performance.now() + ms;
      for (;;) {
        const v = await fn();
        if (v) return v;
        if (performance.now() > end) return null;
        await sleep(50);
      }
    },
    async seed(dest, base, files) {
      const root = await navigator.storage.getDirectory();
      const top = await root.getDirectoryHandle(dest, { create: true });
      for (const f of files) {
        const r = await fetch(base + f);
        if (!r.ok) throw new Error('seed ' + f + ' ' + r.status);
        const bytes = new Uint8Array(await r.arrayBuffer());
        const parts = f.split('/');
        const name = parts.pop();
        let d = top;
        for (const p of parts) d = await d.getDirectoryHandle(p, { create: true });
        const w = await (await d.getFileHandle(name, { create: true })).createWritable();
        await w.write(bytes);
        await w.close();
      }
      return files.length;
    },
    async makeDir(name) { await (await navigator.storage.getDirectory()).getDirectoryHandle(name, { create: true }); return true; },
    /** A file of `size` bytes, all with value `byte`, at `path` in an OPFS folder (a same-size file with other content). */
    async writeFill(dir, path, size, byte) {
      const root = await navigator.storage.getDirectory();
      let d = await root.getDirectoryHandle(dir, { create: true });
      const parts = path.split('/');
      const name = parts.pop();
      for (const p of parts) d = await d.getDirectoryHandle(p, { create: true });
      const w = await (await d.getFileHandle(name, { create: true })).createWritable();
      await w.write(new Uint8Array(size).fill(byte));
      await w.close();
    },
    async writeFile(dir, path, text) {
      const root = await navigator.storage.getDirectory();
      let d = await root.getDirectoryHandle(dir, { create: true });
      const parts = path.split('/');
      const name = parts.pop();
      for (const p of parts) d = await d.getDirectoryHandle(p, { create: true });
      const w = await (await d.getFileHandle(name, { create: true })).createWritable();
      await w.write(text);
      await w.close();
    },
    /** The verified-copy report in the root of an OPFS folder, as text (null when there is none). */
    async report(name) {
      const root = await navigator.storage.getDirectory();
      try {
        const f = await (await (await root.getDirectoryHandle(name)).getFileHandle('Zimsaved copy report.csv')).getFile();
        return await f.text();
      } catch (_) { return null; }
    },
    /** { "Chat/2026-11/file.jpg": "<sha256>:<size>" } for every media file under an OPFS folder (not the report). */
    async tree(name) {
      const root = await navigator.storage.getDirectory();
      const out = {};
      async function walk(h, prefix) {
        for await (const [n, e] of h.entries()) {
          if (e.kind === 'file') {
            if (prefix === '' && n === 'Zimsaved copy report.csv') continue;
            const f = await e.getFile();
            out[prefix + n] = hex(await crypto.subtle.digest('SHA-256', await f.arrayBuffer())) + ':' + f.size;
          } else await walk(e, prefix + n + '/');
        }
      }
      await walk(await root.getDirectoryHandle(name), '');
      return out;
    },
    /** File objects with webkitRelativePath, as <input webkitdirectory> would give them. */
    async filesFrom(dirName) {
      const root = await navigator.storage.getDirectory();
      const files = [];
      async function walk(h, prefix) {
        for await (const [n, e] of h.entries()) {
          if (e.kind === 'file') {
            const g = new File([await e.getFile()], n);
            Object.defineProperty(g, 'webkitRelativePath', { value: prefix + n });
            files.push(g);
          } else await walk(e, prefix + n + '/');
        }
      }
      await walk(await root.getDirectoryHandle(dirName), dirName + '/');
      return files;
    },
    async useInput(dirName) {
      const input = document.getElementById('folder-input');
      Object.defineProperty(input, 'files', { value: await t.filesFrom(dirName), configurable: true });
      input.dispatchEvent(new Event('change'));
      return true;
    },
    text(sel) { const e = document.querySelector(sel); return e ? e.textContent : null; },
    visible(sel) { const e = document.querySelector(sel); return !!e && !e.hidden && !e.closest('[hidden]'); },
    /** Elements whose box leaves the window sideways (from box edges, not scroll width). */
    overflow() {
      const w = document.documentElement.clientWidth;
      let n = 0;
      for (const e of document.querySelectorAll('body *')) {
        if (e.classList.contains('sr-only') || e.classList.contains('skip') || e.closest('[hidden]')) continue;
        const r = e.getBoundingClientRect();
        if (r.width === 0 && r.height === 0) continue;
        if (r.right > w + 0.5 || r.left < -0.5) n++;
      }
      return n;
    },
  };
  window.__t = t;

  if (!window.__noPicker) {
    window.showDirectoryPicker = async (opts) => {
      const mode = (opts && opts.mode) || 'read';
      t.picks.push(mode);
      const root = await navigator.storage.getDirectory();
      const name = mode === 'readwrite' ? t.outName : t.inName;
      return wrapDir(await root.getDirectoryHandle(name, { create: mode === 'readwrite' }));
    };
  } else {
    try { delete window.showDirectoryPicker; } catch (_) { /* keep going */ }
    if (window.showDirectoryPicker) window.showDirectoryPicker = undefined;
  }
})();
