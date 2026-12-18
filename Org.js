// Org — єдиний скрипт на айфоні. Весь код тягнеться з GitHub автоматично.
// Встав цей код у Scriptable один раз і назви скрипт: Org
const REPO = "https://raw.githubusercontent.com/TheMagicNach/org-app/main/src/"
const FILES = ["core.js", "lists.js", "widget.js", "add.js"]
const fm = FileManager.local()
const dir = fm.joinPath(fm.documentsDirectory(), "org-app")
if (!fm.isDirectory(dir)) fm.createDirectory(dir, true)
const stamp = fm.joinPath(dir, "synced.txt")
const have = FILES.every(f => fm.fileExists(fm.joinPath(dir, f)))
const last = fm.fileExists(stamp) ? +fm.readString(stamp) : 0
const maxAge = (config.runsInWidget ? 30 : 1) * 60000

if (!have || Date.now() - last > maxAge) {
  try {
    const got = await Promise.all(FILES.map(async f => {
      const r = new Request(REPO + f + "?t=" + Date.now())
      r.timeoutInterval = 8
      const s = await r.loadString()
      if (r.response.statusCode !== 200) throw new Error(f + " " + r.response.statusCode)
      return s
    }))
    FILES.forEach((f, i) => fm.writeString(fm.joinPath(dir, f), got[i]))
    fm.writeString(stamp, String(Date.now()))
  } catch (e) {
    if (!have) throw new Error("Не вдалось завантажити код з GitHub: " + e.message)
  }
}

const mod = f => importModule(fm.joinPath(dir, f))
const core = mod("core.js")
const mode = (args.queryParameters || {}).mode

if (config.runsInWidget || mode === "widget") {
  await mod("widget.js").run(core)
} else if (args.shortcutParameter || mode === "add" || !config.runsInApp) {
  await mod("add.js").run(core, args.shortcutParameter)
} else {
  await mod("lists.js").run(core)
}
Script.complete()
