// widget.js — віджет для головного і заблокованого екрана.
// Середній і великий: три колонки — події на тиждень, справи, покупки.
// Parameter віджета (необов'язково): shopping, todo, note, events — тоді показує один список.
module.exports.run = async (core) => {
  const d = await core.load()
  try { await core.syncMorning(d) } catch (e) {}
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
    const list = d[key].filter(i => !i.done)
    return list.slice(0, n).map(i => {
      const t = i.remind && /T\d/.test(i.remind) ? core.parseLocal(i.remind) : null
      const cl = key === "shopping" ? d.categories : key === "todo" ? d.todoCategories : null
      const c = cl && i.cat ? cl.find(x => x.id === i.cat) : null
      return { title: (t ? core.fmt(t, "HH:mm") + " " : "") + i.text, color: c ? c.color : null, remind: !!i.remind }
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

  // ---------- Головний екран: три картки ----------
  const big = fam === "large" || fam === "extraLarge"
  const dark = Color.dynamic(new Color("#ffffff"), new Color("#000000"))
  w.backgroundColor = Color.dynamic(new Color("#ffffff"), new Color("#1c1c1e"))

  // Приблизний розмір віджета за шириною екрана
  const sw = Math.min(Device.screenSize().width, Device.screenSize().height)
  const W = fam === "small" ? sw * 0.42 : sw - 2 * Math.round(sw * 0.068)
  const H = fam === "small" ? W : (big ? W * 1.05 : W * 0.47)
  const PAD = 10, GAP = 7

  // Напівпрозорі кольори: так картки видно і в звичайному, і в тонованому (сірому) режимі iOS.
  const HEX = { events: "#ff9500", todo: "#34c759", shopping: "#5b5bf6", note: "#af52de" }

  function card(parent, key, list, width, height, max) {
    const c = parent.addStack()
    c.layoutVertically()
    c.size = new Size(width, height)
    c.setPadding(8, 9, 8, 9)
    c.cornerRadius = 14
    c.backgroundColor = new Color(HEX[key], 0.16)
    c.borderWidth = 1
    c.borderColor = new Color(HEX[key], 0.5)

    // Системні іконки айфона замість емодзі: у сірому (тонованому) режимі вони лишаються чіткими
    const head = c.addStack()
    head.centerAlignContent()
    const SYM = { shopping: "cart.fill", todo: "checkmark.circle.fill", events: "calendar", note: "note.text" }
    try {
      const sym = SFSymbol.named(SYM[key])
      sym.applySemiboldWeight()
      const im = head.addImage(sym.image)
      im.imageSize = new Size(13, 13)
      im.tintColor = ACCENTS[key] || accent
    } catch (e) {
      head.addText(TITLES[key].split(" ")[0]).font = Font.systemFont(12)
    }
    head.addSpacer(4)
    const name = head.addText(TITLES[key].split(" ").slice(1).join(" "))
    name.font = Font.heavySystemFont ? Font.heavySystemFont(12) : Font.boldSystemFont(12)
    name.textColor = ACCENTS[key] || accent
    name.lineLimit = 1
    name.minimumScaleFactor = 0.8
    head.addSpacer()
    const n = key === "events" ? list.length : count(key)
    if (n) {
      const badge = head.addStack()
      badge.setPadding(1, 5, 1, 5)
      badge.cornerRadius = 7
      badge.backgroundColor = new Color(HEX[key], 0.22)
      const bt = badge.addText(String(n))
      bt.font = Font.boldSystemFont(10)
      bt.textColor = ACCENTS[key] || accent
    }
    c.addSpacer(6)

    if (!list.length) {
      c.addSpacer()
      const e = c.addText(key === "events" ? "Вільно" : key === "shopping" ? "Нічого купувати" : "Все зроблено ✓")
      e.font = Font.semiboldSystemFont(12)
      e.textColor = ACCENTS[key] || accent
      e.centerAlignText()
      c.addSpacer()
      return
    }
    const shown = list.slice(0, max)
    shown.forEach((r, i) => {
      if (r.when !== undefined) {
        const t1 = c.addText(r.when)
        t1.font = Font.boldSystemFont(11)
        t1.textColor = ACCENTS.events
        t1.lineLimit = 1
        const t2 = c.addText(r.title)
        t2.font = Font.semiboldSystemFont(13)
        t2.textColor = fg
        t2.lineLimit = 1
        if (i < shown.length - 1) c.addSpacer(4)
      } else {
        const row = c.addStack()
        row.centerAlignContent()
        const dot = row.addText(key === "note" ? "—" : "●")
        dot.font = Font.boldSystemFont(9)
        dot.textColor = r.color ? new Color(r.color) : (ACCENTS[key] || accent)
        row.addSpacer(5)
        const t = row.addText(r.title)
        t.font = Font.semiboldSystemFont(13)
        t.textColor = fg
        t.lineLimit = 1
        if (r.remind) {
          row.addSpacer()
          try {
            const al = SFSymbol.named("alarm.fill")
            const ai = row.addImage(al.image)
            ai.imageSize = new Size(10, 10)
            ai.tintColor = ACCENTS[key] || accent
          } catch (e) {
            row.addText("⏰").font = Font.systemFont(9)
          }
        }
        if (i < shown.length - 1) c.addSpacer(3)
      }
    })
    const more = (key === "events" ? list.length : count(key)) - shown.length
    c.addSpacer()
    if (more > 0) {
      const m = c.addText("+ ще " + more)
      m.font = Font.boldSystemFont(11)
      m.textColor = ACCENTS[key] || accent
    }
  }

  if (mode === "all") {
    w.setPadding(PAD, PAD, PAD, PAD)
    const row = w.addStack()
    row.layoutHorizontally()
    // Порядок як у застосунку: Покупки → Справи → Події. Немає подій — картки подій немає.
    const evRows = await rows("events", 20)
    const keys = evRows.length ? ["shopping", "todo", "events"] : ["shopping", "todo"]
    const n = keys.length
    const cw = Math.floor((W - 2 * PAD - (n - 1) * GAP) / n)
    const ch = Math.floor(H - 2 * PAD)
    const maxEv = big ? 7 : 3
    const maxIt = big ? 12 : 5
    for (let i = 0; i < n; i++) {
      const k = keys[i]
      if (i) row.addSpacer(GAP)
      card(row, k, k === "events" ? evRows : await rows(k, maxIt), cw, ch, k === "events" ? maxEv : maxIt)
    }
  } else {
    w.setPadding(PAD, PAD, PAD, PAD)
    const max = big ? 12 : 5
    card(w, mode, await rows(mode, 20), Math.floor(W - 2 * PAD), Math.floor(H - 2 * PAD), max)
  }

  Script.setWidget(w)
  if (config.runsInApp) await w.presentMedium()
}
