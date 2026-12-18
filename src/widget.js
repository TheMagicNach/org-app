// widget.js — віджет для головного і заблокованого екрана.
// Parameter віджета: shopping, todo, note, events. Порожньо = все разом.
module.exports.run = async (core) => {
  const d = await core.load()
  const fam = config.widgetFamily || "medium"
  const isLock = fam.startsWith("accessory")
  const TITLES = Object.assign({}, core.LISTS, { events: "📅 Події" })

  let mode = (args.widgetParameter || "").trim().toLowerCase()
  if (!mode) mode = isLock ? d.settings.lock : "all"
  if (mode !== "all" && !TITLES[mode]) mode = "shopping"

  async function events(n) {
    const now = new Date()
    let ev = await core.eventsBetween(now, new Date(now.getTime() + 7 * 86400000))
    ev = ev.filter(e => e.endDate > now)
    return ev.slice(0, n).map(e => {
      const today = e.startDate.toDateString() === now.toDateString()
      const p = e.isAllDay ? (today ? "'сьогодні'" : "EEE") : (today ? "HH:mm" : "EEE HH:mm")
      return core.fmt(e.startDate, p) + " " + e.title
    })
  }

  function items(key, n) {
    return d[key].filter(i => !i.done).slice(0, n).map(i => i.text)
  }

  async function linesFor(key, n) {
    return key === "events" ? await events(n) : items(key, n)
  }

  const w = new ListWidget()
  const listKey = mode === "all" ? "" : "&list=" + mode
  w.url = "scriptable:///run/Org?mode=lists" + listKey
  const fg = Color.dynamic(Color.black(), Color.white())
  const dim = Color.dynamic(new Color("#666666"), new Color("#aaaaaa"))

  function txt(s, size, bold, color) {
    const t = w.addText(s)
    t.font = bold ? Font.boldSystemFont(size) : Font.systemFont(size)
    if (!isLock) t.textColor = color || fg
    t.lineLimit = 1
    return t
  }

  const single = mode === "all" ? "todo" : mode

  if (fam === "accessoryInline") {
    const l = await linesFor(single, 3)
    w.addText(TITLES[single].split(" ")[0] + " " + (l.join(", ") || "порожньо"))

  } else if (fam === "accessoryCircular") {
    const l = await linesFor(single, 99)
    const t1 = w.addText(TITLES[single].split(" ")[0])
    t1.centerAlignText()
    const t2 = w.addText(String(l.length))
    t2.font = Font.boldSystemFont(18)
    t2.centerAlignText()

  } else if (fam === "accessoryRectangular") {
    txt(TITLES[single], 13, true)
    const l = await linesFor(single, 2)
    if (!l.length) txt("порожньо", 13, false)
    for (const s of l) txt("• " + s, 13, false)

  } else {
    w.backgroundColor = Color.dynamic(Color.white(), new Color("#1c1c1e"))
    w.setPadding(12, 14, 12, 14)
    const big = fam === "large" || fam === "extraLarge"

    if (fam === "small" && mode === "all") mode = "todo"

    if (mode === "all") {
      for (const key of ["events", "todo", "shopping"]) {
        const l = await linesFor(key, big ? 4 : 3)
        txt(TITLES[key], 12, true, dim)
        if (big) {
          for (const s of l) txt("• " + s, 14, false)
          if (!l.length) txt("—", 14, false)
          w.addSpacer(6)
        } else {
          txt(l.join(" · ") || "—", 13, false)
          w.addSpacer(4)
        }
      }
    } else {
      const n = big ? 12 : (fam === "small" ? 4 : 5)
      txt(TITLES[mode], 13, true, dim)
      w.addSpacer(4)
      const l = await linesFor(mode, n)
      if (!l.length) txt("порожньо", 14, false)
      for (const s of l) txt("• " + s, 14, false)
    }
    w.addSpacer()
  }

  w.refreshAfterDate = new Date(Date.now() + 10 * 60000)
  Script.setWidget(w)
  if (config.runsInApp) await w.presentMedium()
}
