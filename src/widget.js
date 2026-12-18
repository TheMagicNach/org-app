// widget.js — віджет для головного і заблокованого екрана.
// Середній і великий: три колонки — події на тиждень, справи, покупки.
// Parameter віджета (необов'язково): shopping, todo, note, events — тоді показує один список.
module.exports.run = async (core) => {
  const d = await core.load()
  const fam = config.widgetFamily || "medium"
  const isLock = fam.startsWith("accessory")
  const TITLES = Object.assign({}, core.LISTS, { events: "📅 Події" })

  let mode = (args.widgetParameter || "").trim().toLowerCase()
  if (!mode) mode = isLock ? d.settings.lock : "all"
  if (mode !== "all" && !TITLES[mode]) mode = "shopping"
  if (fam === "small" && mode === "all") mode = "todo"

  const now = new Date()
  const todayStr = now.toDateString()
  const tomorrow = new Date(now.getTime() + 86400000).toDateString()

  // Події на 7 днів уперед: [{when, title, today}]
  async function events(n) {
    const start = new Date(now)
    start.setHours(0, 0, 0, 0)
    let ev = await core.eventsBetween(start, new Date(start.getTime() + 8 * 86400000))
    ev = ev.filter(e => e.endDate > now || (e.isAllDay && e.endDate.toDateString() === todayStr))
    return ev.slice(0, n).map(e => {
      const ds = e.startDate < now ? todayStr : e.startDate.toDateString()
      const day = ds === todayStr ? "Сьог" : ds === tomorrow ? "Завт" : cap(core.fmt(e.startDate < now ? now : e.startDate, "EE"))
      const time = e.isAllDay ? "" : (e.startDate < now ? "зараз" : core.fmt(e.startDate, "HH:mm"))
      return { when: time ? day + " " + time : day, title: e.title, today: ds === todayStr }
    })
  }

  function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1) }

  function items(key, n) {
    let list = d[key].filter(i => !i.done)
    if (key === "todo") {
      const next = i => {
        const t = core.parseLocal(i.remind)
        if (!t || !/T\d/.test(i.remind)) return Infinity
        if (!i.repeat || i.repeat === "none") return t.getTime()
        const x = new Date(); x.setHours(t.getHours(), t.getMinutes(), 0, 0)
        return x < now ? x.getTime() + 86400000 : x.getTime()
      }
      list = list.slice().sort((a, b) => next(a) - next(b))
    }
    return list.slice(0, n).map(i => {
      const t = i.remind && /T\d/.test(i.remind) ? core.parseLocal(i.remind) : null
      return { title: (t ? core.fmt(t, "HH:mm") + " " : "") + i.text }
    })
  }

  async function rows(key, n) {
    return key === "events" ? await events(n) : items(key, n)
  }

  function count(key) {
    return d[key] ? d[key].filter(i => !i.done).length : 0
  }

  const w = new ListWidget()
  w.url = "scriptable:///run/Org?mode=lists" + (mode === "all" ? "" : "&list=" + mode)
  w.refreshAfterDate = new Date(Date.now() + 10 * 60000)

  const fg = Color.dynamic(new Color("#111111"), new Color("#f2f2f7"))
  const dim = Color.dynamic(new Color("#8e8e93"), new Color("#8e8e93"))
  const accent = new Color("#5b5bf6")
  const ACCENTS = { events: new Color("#ff9500"), todo: new Color("#34c759"), shopping: new Color("#5b5bf6"), note: new Color("#af52de") }

  // ---------- Заблокований екран ----------
  if (isLock) {
    const key = mode === "all" ? "todo" : mode
    const l = await rows(key, fam === "accessoryRectangular" ? 3 : 3)
    const icon = TITLES[key].split(" ")[0]
    if (fam === "accessoryInline") {
      w.addText(icon + " " + (l.map(r => r.title).join(", ") || "порожньо"))
    } else if (fam === "accessoryCircular") {
      const t1 = w.addText(icon)
      t1.centerAlignText()
      const t2 = w.addText(String(key === "events" ? (await events(99)).length : count(key)))
      t2.font = Font.boldSystemFont(18)
      t2.centerAlignText()
    } else {
      const h = w.addText(TITLES[key])
      h.font = Font.boldSystemFont(13)
      if (!l.length) w.addText("порожньо").font = Font.systemFont(13)
      for (const r of l.slice(0, 2)) {
        const t = w.addText((r.when ? r.when + " " : "• ") + r.title)
        t.font = Font.systemFont(13)
        t.lineLimit = 1
      }
    }
    Script.setWidget(w)
    if (config.runsInApp) await w.presentSmall()
    return
  }

  // ---------- Головний екран ----------
  w.backgroundColor = Color.dynamic(new Color("#ffffff"), new Color("#1c1c1e"))
  const big = fam === "large" || fam === "extraLarge"

  function column(parent, key, list, width, max) {
    const col = parent.addStack()
    col.layoutVertically()
    col.size = new Size(width, 0)

    const head = col.addStack()
    head.centerAlignContent()
    const ic = head.addText(TITLES[key].split(" ")[0])
    ic.font = Font.systemFont(12)
    head.addSpacer(3)
    const name = head.addText(TITLES[key].split(" ").slice(1).join(" "))
    name.font = Font.boldSystemFont(12)
    name.textColor = ACCENTS[key] || accent
    name.lineLimit = 1
    head.addSpacer()
    const n = key === "events" ? list.length : count(key)
    if (n) {
      const c = head.addText(String(n))
      c.font = Font.boldSystemFont(11)
      c.textColor = dim
    }
    col.addSpacer(6)

    if (!list.length) {
      const e = col.addText(key === "events" ? "Вільний тиждень" : "Порожньо")
      e.font = Font.systemFont(12)
      e.textColor = dim
    }
    for (const r of list.slice(0, max)) {
      if (r.when !== undefined) {
        const t1 = col.addText(r.when)
        t1.font = Font.semiboldSystemFont(10)
        t1.textColor = r.today ? (ACCENTS.events) : dim
        t1.lineLimit = 1
        const t2 = col.addText(r.title)
        t2.font = Font.systemFont(12)
        t2.textColor = fg
        t2.lineLimit = 1
        col.addSpacer(4)
      } else {
        const t = col.addText("• " + r.title)
        t.font = Font.systemFont(12)
        t.textColor = fg
        t.lineLimit = big ? 2 : 1
        col.addSpacer(3)
      }
    }
    col.addSpacer()
  }

  if (mode === "all") {
    w.setPadding(12, 12, 12, 12)
    const row = w.addStack()
    row.layoutHorizontally()
    row.topAlignContent()
    const width = fam === "extraLarge" ? 220 : 98
    const maxEv = big ? 7 : 3
    const maxIt = big ? 12 : 5
    column(row, "events", await rows("events", maxEv), width, maxEv)
    row.addSpacer(8)
    column(row, "todo", await rows("todo", maxIt), width, maxIt)
    row.addSpacer(8)
    column(row, "shopping", await rows("shopping", maxIt), width, maxIt)
  } else {
    w.setPadding(14, 14, 14, 14)
    const max = big ? 12 : (fam === "small" ? 5 : 5)
    column(w, mode, await rows(mode, max), fam === "small" ? 130 : 300, max)
  }

  Script.setWidget(w)
  if (config.runsInApp) await w.presentMedium()
}
