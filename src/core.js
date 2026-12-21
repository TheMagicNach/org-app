// core.js — ядро: дані, Gemini, календар.
// AI додає, переносить і змінює події; видаляє тільки на пряме прохання.
const MODEL = "gemini-3.1-flash-lite"
const fm = FileManager.iCloud()
const path = fm.joinPath(fm.documentsDirectory(), "org-data.json")

const LISTS = {
  shopping: "🛒 Покупки",
  todo: "✅ Справи",
  note: "📝 Запам'ятати"
}

async function load() {
  let d = {}
  if (fm.fileExists(path)) {
    await fm.downloadFileFromiCloud(path)
    try { d = JSON.parse(fm.readString(path)) } catch (e) { d = {} }
  }
  for (const k of Object.keys(LISTS)) if (!Array.isArray(d[k])) d[k] = []
  if (!d.settings) d.settings = {}
  if (!d.settings.lock) d.settings.lock = "shopping"
  if (!Array.isArray(d.categories) || !d.categories.length) d.categories = DEFAULT_CATS.slice()
  if (!Array.isArray(d.todoCategories) || !d.todoCategories.length) d.todoCategories = DEFAULT_TODO_CATS.slice()
  if (!Array.isArray(d.routine)) d.routine = []
  if (!Array.isArray(d.notePages) || !d.notePages.length) d.notePages = [{ id: "main", name: "Загальне", emoji: "📝" }]
  // Історія видаленого: тримаємо 7 днів, максимум 300 записів
  d.history = (Array.isArray(d.history) ? d.history : [])
    .filter(h => h && Date.now() - (h.removedAt || 0) < 7 * 86400000).slice(0, 300)
  const today = new Date().toDateString()
  for (const it of d.todo.concat(d.shopping)) {
    if (it.repeat && it.repeat !== "none" && it.done && it.doneDay !== today) it.done = false
  }
  return d
}

function save(d) {
  const today = new Date().toDateString()
  for (const k of Object.keys(LISTS)) for (const it of d[k]) {
    if (it.done && !it.doneDay) it.doneDay = today
    if (!it.done) delete it.doneDay
  }
  fm.writeString(path, JSON.stringify(d, null, 1))
  return syncReminders(d).catch(() => {})
}

// ---------- Нагадування (сповіщення зі звуком) ----------
const WEEKDAYS_UA = ["нд", "пн", "вт", "ср", "чт", "пт", "сб"]

function remindLabel(it) {
  const t = parseLocal(it.remind)
  if (!t) return ""
  const hm = fmt(t, "HH:mm")
  switch (it.repeat) {
    case "daily": return "🔁 щодня " + hm
    case "weekdays": return "🔁 по буднях " + hm
    case "weekly": return "🔁 щотижня, " + WEEKDAYS_UA[t.getDay()] + " " + hm
    case "monthly": return "🔁 щомісяця, " + t.getDate() + " числа " + hm
    default: {
      const ds = t.toDateString()
      const now = new Date()
      const tom = new Date(now.getTime() + 86400000).toDateString()
      const day = ds === now.toDateString() ? "сьогодні" : ds === tom ? "завтра" : fmt(t, "d MMM")
      return "⏰ " + day + " " + hm
    }
  }
}

// Список сповіщень, які мають існувати для пункту: [{id, sig, setup(n)}]
function plan(it) {
  const t = parseLocal(it.remind)
  if (!t) return []
  const rep = it.repeat || "none"
  const h = t.getHours(), m = t.getMinutes()
  const base = "org-" + it.id
  const sig = [it.text, it.remind, rep].join("|")
  if (rep === "none") {
    if (it.done || t <= new Date()) return []
    return [{ id: base, sig, setup: n => n.setTriggerDate(t) }]
  }
  if (rep === "daily") return [{ id: base, sig, setup: n => n.setDailyTrigger(h, m, true) }]
  if (rep === "weekly") return [{ id: base, sig, setup: n => n.setWeeklyTrigger(t.getDay() + 1, h, m, true) }]
  if (rep === "weekdays") return [2, 3, 4, 5, 6].map(wd => ({ id: base + "-" + wd, sig, setup: n => n.setWeeklyTrigger(wd, h, m, true) }))
  if (rep === "monthly") {
    // Щомісячні: плануємо наступні 6 разів наперед
    const out = []
    for (let i = 0; out.length < 6 && i < 12; i++) {
      const x = new Date(t.getFullYear(), t.getMonth() + i, t.getDate(), h, m)
      if (x > new Date()) out.push({ id: base + "-m" + i, sig, setup: n => n.setTriggerDate(x) })
    }
    return out
  }
  return []
}

// ---------- Ранковий план дня ----------
// Ставить одне сповіщення на ранок з планом на день. Якщо на день нічого немає — сповіщення не буде.
// Оновлюється при кожному збереженні та кожному оновленні віджета, тож план завжди свіжий.
async function syncMorning(d) {
  const ID = "orgm-morning"
  const m = d.settings.morning || { on: true, time: "08:00" }
  const pend = (await Notification.allPending()).find(n => n.identifier === ID)
  if (!m.on) { if (pend) Notification.removePending([ID]); return }

  const [hh, mm] = String(m.time || "08:00").split(":").map(Number)
  const now = new Date()
  const at = new Date(now); at.setHours(hh, mm, 0, 0)
  if (at <= now) at.setDate(at.getDate() + 1)
  const dayStart = new Date(at); dayStart.setHours(0, 0, 0, 0)
  const dayEnd = new Date(dayStart.getTime() + 86400000)
  const ds = dayStart.toDateString()
  const hm = x => fmt(x, "HH:mm")

  const lines = []
  const evs = (await eventsBetween(dayStart, dayEnd)).filter(e => e.endDate > dayStart)
  for (const e of evs.slice(0, 4)) lines.push("📅 " + (e.isAllDay ? "" : hm(e.startDate) + " ") + e.title)
  if (evs.length > 4) lines.push("📅 … ще " + (evs.length - 4))

  const rt = (d.routine || []).filter(r => r.days.includes(dayStart.getDay())).sort((a, b) => (a.time < b.time ? -1 : 1))
  if (rt.length) lines.push("🔁 " + rt.slice(0, 5).map(r => r.time + " " + r.text).join(" · ") + (rt.length > 5 ? " …" : ""))

  const rem = []
  for (const lst of ["todo", "shopping"]) for (const it of d[lst]) {
    if (it.done || !it.remind) continue
    const t = parseLocal(it.remind)
    if (!t) continue
    const daily = it.repeat === "daily" || (it.repeat === "weekdays" && dayStart.getDay() % 6 !== 0) ||
      (it.repeat === "weekly" && t.getDay() === dayStart.getDay()) || (it.repeat === "monthly" && t.getDate() === dayStart.getDate())
    if (daily || t.toDateString() === ds) rem.push(hm(t) + " " + it.text)
  }
  rem.sort()
  if (rem.length) lines.push("⏰ " + rem.slice(0, 4).join(" · ") + (rem.length > 4 ? " …" : ""))

  const todo = d.todo.filter(i => !i.done)
  if (todo.length) lines.push("✅ Справ: " + todo.length + " — " + todo.slice(0, 3).map(i => i.text).join(", ") + (todo.length > 3 ? "…" : ""))
  const shop = d.shopping.filter(i => !i.done)
  if (shop.length) lines.push("🛒 Купити: " + shop.slice(0, 4).map(i => i.text).join(", ") + (shop.length > 4 ? " +" + (shop.length - 4) : ""))

  if (!lines.length) { if (pend) Notification.removePending([ID]); return }
  const body = lines.join("\n")
  const sig = at.getTime() + "|" + body
  if (pend && pend.userInfo && pend.userInfo.sig === sig) return
  if (pend) Notification.removePending([ID])
  const n = new Notification()
  n.identifier = ID
  n.title = "🌅 План на " + (ds === now.toDateString() ? "сьогодні" : fmt(at, "EEEE, d MMMM"))
  n.body = body
  n.threadIdentifier = "org-morning"
  n.userInfo = { sig }
  n.openURL = "scriptable:///run/Org?mode=lists"
  n.setTriggerDate(at)
  await n.schedule()
}

async function syncReminders(d) {
  syncMorning(d).catch(() => {})
  const want = {}
  for (const lst of ["todo", "shopping"]) for (const it of d[lst]) for (const p of plan(it)) want[p.id] = { p, it, lst }
  const pending = await Notification.allPending()
  const remove = []
  const have = {}
  for (const n of pending) {
    if (!n.identifier || !n.identifier.startsWith("org-")) continue
    const w = want[n.identifier]
    if (!w || !n.userInfo || n.userInfo.sig !== w.p.sig) remove.push(n.identifier)
    else have[n.identifier] = true
  }
  if (remove.length) Notification.removePending(remove)
  for (const id of Object.keys(want)) {
    if (have[id]) continue
    const { p, it, lst } = want[id]
    const n = new Notification()
    n.identifier = id
    n.title = (lst === "shopping" ? "🛒 Купити: " : "⏰ ") + it.text
    n.body = remindLabel(it)
    n.sound = "alert"
    n.threadIdentifier = "org-reminders"
    n.userInfo = { sig: p.sig }
    n.openURL = "scriptable:///run/Org?mode=lists&list=" + lst
    p.setup(n)
    await n.schedule()
  }
}

const DEFAULT_CATS = [
  { id: "food", name: "Їжа", emoji: "🍎", color: "#34c759" },
  { id: "drinks", name: "Напої", emoji: "🥤", color: "#0a84ff" },
  { id: "home", name: "Побут", emoji: "🧴", color: "#ff9f0a" },
  { id: "clothes", name: "Одяг", emoji: "👕", color: "#bf5af2" },
  { id: "health", name: "Аптека", emoji: "💊", color: "#ff375f" },
  { id: "tech", name: "Техніка", emoji: "🔌", color: "#64d2ff" },
  { id: "other", name: "Інше", emoji: "📦", color: "#8e8e93" }
]

const DEFAULT_TODO_CATS = [
  { id: "watch", name: "Подивитися", emoji: "👀", color: "#5e5ce6" },
  { id: "clean", name: "Дім і прибирання", emoji: "🧹", color: "#ff9f0a" },
  { id: "routine", name: "Рутина", emoji: "🔁", color: "#30d158" },
  { id: "contact", name: "Подзвонити / написати", emoji: "📞", color: "#0a84ff" },
  { id: "study", name: "Навчання / робота", emoji: "💼", color: "#bf5af2" },
  { id: "errand", name: "Справи поза домом", emoji: "🚶", color: "#ff375f" },
  { id: "other", name: "Інше", emoji: "📦", color: "#8e8e93" }
]
const CATKEY = { shopping: "categories", todo: "todoCategories" }

function sortByCat(d, list) {
  const order = {}
  d[CATKEY[list]].forEach((c, i) => { order[c.id] = i })
  const rank = it => (order[it.cat] === undefined ? 999 : order[it.cat])
  const open = d[list].filter(i => !i.done).map((it, i) => [it, i])
    .sort((a, b) => rank(a[0]) - rank(b[0]) || a[1] - b[1]).map(p => p[0])
  d[list] = open.concat(d[list].filter(i => i.done))
}

function newId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 6)
}

function parseLocal(s) {
  const m = String(s || "").match(/(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/)
  if (!m) return null
  return new Date(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0))
}

function fmt(date, pattern) {
  const df = new DateFormatter()
  df.locale = "uk_UA"
  df.dateFormat = pattern
  return df.string(date)
}

async function ensureKey() {
  if (Keychain.contains("gemini_key")) return true
  const a = new Alert()
  a.title = "Ключ Gemini"
  a.addSecureTextField("Встав API ключ", "")
  a.addAction("Зберегти")
  a.addCancelAction("Скасувати")
  if (await a.present() === -1) return false
  Keychain.set("gemini_key", a.textFieldValue(0).trim())
  return true
}

async function eventsBetween(start, end) {
  try {
    return (await CalendarEvent.between(start, end, [])).sort((a, b) => a.startDate - b.startDate)
  } catch (err) {
    return []
  }
}

async function upcoming() {
  const s = new Date()
  s.setHours(0, 0, 0, 0)
  s.setDate(s.getDate() - 1)
  return eventsBetween(s, new Date(s.getTime() + 45 * 86400000))
}

// ---------- Ліміт AI ----------
// Денний ліміт Gemini скидається опівночі за тихоокеанським часом (у Фінляндії це 10:00 взимку, 10:00 влітку).
function nextPacificMidnight() {
  const now = new Date()
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: "America/Los_Angeles", hour: "numeric", minute: "numeric", second: "numeric", hour12: false
    }).formatToParts(now)
    const g = t => +(parts.find(p => p.type === t) || { value: 0 }).value
    const passed = (g("hour") % 24) * 3600 + g("minute") * 60 + g("second")
    return new Date(now.getTime() + (86400 - passed) * 1000)
  } catch (e) {
    const x = new Date(now); x.setUTCHours(8, 0, 0, 0)
    if (x <= now) x.setUTCDate(x.getUTCDate() + 1)
    return x
  }
}

function limitError(info) {
  const e = new Error(info.daily ? "Денний ліміт AI вичерпано" : "Забагато запитів до AI за хвилину")
  e.limit = info
  return e
}

function parseLimit(err) {
  const det = (err && err.details) || []
  let retry = 0, daily = false
  for (const x of det) {
    if (x.retryDelay) retry = parseFloat(x.retryDelay) || 0
    for (const v of (x.violations || [])) if (/PerDay|per_day|daily/i.test((v.quotaId || "") + (v.quotaMetric || ""))) daily = true
  }
  if (/per day|daily|PerDay/i.test(err.message || "")) daily = true
  const until = daily ? nextPacificMidnight().getTime() : Date.now() + Math.max(retry, 20) * 1000
  return { daily, until }
}

// Лічильник запитів за "тихоокеанську" добу (так рахує Google)
function pacificDay() {
  try {
    return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date())
  } catch (e) {
    return new Date(Date.now() - 8 * 3600000).toISOString().slice(0, 10)
  }
}

function aiUsage(d) {
  const day = pacificDay()
  const u = d.settings.aiUse && d.settings.aiUse.day === day ? d.settings.aiUse : { day, count: 0 }
  const limit = d.settings.aiDailyLimit || 500
  return { count: u.count, limit, left: Math.max(0, limit - u.count), resetAt: nextPacificMidnight().getTime() }
}

function countAI(d) {
  const day = pacificDay()
  if (!d.settings.aiUse || d.settings.aiUse.day !== day) d.settings.aiUse = { day, count: 0 }
  d.settings.aiUse.count++
}

async function aiStatus() {
  const d = await load()
  const l = d.settings.aiLimit
  return l && l.until > Date.now() ? l : null
}

async function askGemini(text, evs, d, opts) {
  if (!(await ensureKey())) throw new Error("Немає ключа Gemini")
  const blocked = d.settings.aiLimit
  if (blocked && blocked.until > Date.now()) throw limitError(blocked)

  const evLines = evs.map((ev, i) =>
    "e" + i + " | " + fmt(ev.startDate, "yyyy-MM-dd'T'HH:mm") +
    " | " + (ev.isAllDay ? "весь день" : Math.round((ev.endDate - ev.startDate) / 60000) + " хв") +
    " | " + ev.title
  ).join("\n") || "(немає)"

  const catLines = d.categories.map(c => c.id + " | " + c.emoji + " " + c.name).join("\n")
  const todoCatLines = d.todoCategories.map(c => c.id + " | " + c.emoji + " " + c.name).join("\n")
  const itemLines = Object.keys(LISTS).flatMap(k =>
    d[k].filter(i => !i.done).map(i => i.id + " | " + k + " | " + i.text + (CATKEY[k] ? " | категорія " + (i.cat || "немає") : "") + (i.remind ? " | нагадування " + i.remind + (i.repeat && i.repeat !== "none" ? " " + i.repeat : "") : ""))
  ).join("\n") || "(немає)"

  const DAYN = ["нд", "пн", "вт", "ср", "чт", "пт", "сб"]
  const routineLines = d.routine.map(r => r.id + " | " + r.time + " | " + (r.days.length === 7 ? "щодня" : r.days.map(x => DAYN[x]).join(",")) + " | " + r.text).join("\n") || "(порожньо)"
  const pageLines = d.notePages.map(p => p.id + " | " + p.emoji + " " + p.name).join("\n")
  const curPage = opts && opts.page && d.notePages.some(p => p.id === opts.page) ? opts.page : "main"
  const viewHint = opts && opts.view === "routine" ? "\nКористувач зараз на екрані «Рутина»: усе, що він пише з часом або днями тижня, — це routine_add, якщо явно не сказано інше.\n" : ""

  const prompt = `Ти органайзер. Зараз ${fmt(new Date(), "yyyy-MM-dd'T'HH:mm, EEEE")} (Фінляндія).

Події в календарі (id | початок | тривалість | назва):
${evLines}

Відкриті пункти списків (id | список | текст):
${itemLines}

Категорії покупок (id | назва):
${catLines}

Категорії справ (id | назва):
${todoCatLines}

Сторінки нотаток (id | назва). Зараз відкрита: ${curPage}
${pageLines}

Рутина — тижневий розклад (id | час | дні | що):
${routineLines}
${viewHint}
Перетвори текст користувача на дії. Можливі дії:
- {"op":"add","list":"shopping|todo|note","text":"","cat":"","due":"YYYY-MM-DD","remind":"","repeat":"none"} — новий пункт. Для shopping і todo ЗАВЖДИ вкажи cat — id найкращої категорії з відповідного списку вище (якщо нічого не підходить — "other"). Наприклад, "подивитися фільм" → watch, "помити посуд" → clean, щоденна рутина → routine. shopping: що купити, тільки товар з кількістю. todo: справа, яку треба зробити. note: запам'ятати на майбутнє. Для note вкажи "page" — id сторінки нотаток, що найкраще підходить за змістом (паролі → сторінка про паролі, якщо така є); якщо жодна не підходить — відкрита зараз сторінка. due тільки якщо названо день.
  Нагадування: якщо для справи названо час ("о 18", "завтра о 10 замести квартиру", "нагадай о 20 подзвонити мамі"), це todo з remind "YYYY-MM-DDTHH:mm", а НЕ подія календаря. Для покупки теж можна remind: "нагадай о 18 купити молоко" → shopping "Молоко" з remind.
  Повторюване нагадування ТІЛЬКИ якщо прямо сказано "нагадуй" ("нагадуй щодня о 21 пити ліки"): todo з remind і repeat "daily" | "weekdays" | "weekly" | "monthly".
  Якщо час не названо, remind порожній.
- {"op":"routine_add","text":"","time":"HH:MM","days":[1,2,3,4,5,6,0]} — пункт тижневого розкладу (рутини), що повторюється у певні дні в певний час: "щодня о 7 підйом", "пн, ср, пт о 18 зал", "в суботу в обід прибирання". days — дні тижня: 1=пн, 2=вт, 3=ср, 4=чт, 5=пт, 6=сб, 0=нд; щодня = всі 7; по буднях = [1,2,3,4,5]; вихідні = [6,0]. Час словами: ранок 08:00, обід 13:00, вечір 19:00, ніч 22:00. Кілька різних дій — кілька routine_add.
- {"op":"routine_update","id":"","text":"","time":"HH:MM","days":[]} — змінити пункт рутини (тільки поля, що міняються).
- {"op":"routine_delete","id":""} — прибрати пункт рутини, тільки на пряме прохання.
Календар (event_add) тільки для зустрічей, візитів, подій з іншими людьми, днів народження, поїздок, зайнятості на кілька днів. Особисті справи з часом ("прибрати", "купити", "подзвонити", "зробити") — це todo з remind.
- {"op":"event_add","title":"","start":"YYYY-MM-DDTHH:mm","end":"","durationMin":60,"allDay":false,"repeat":"none"} — нова подія.
  Без часу: allDay true, start "YYYY-MM-DD".
  Якщо подія на кілька днів ("зайнятий цей тиждень", "відпустка з 5 по 12"): allDay true, start перший день, end останній день включно ("YYYY-MM-DD"). "Цей тиждень" = з сьогодні до неділі цього тижня. "Наступний тиждень" = з понеділка по неділю наступного тижня.
  Якщо з часом і закінчується в інший день, end у форматі "YYYY-MM-DDTHH:mm".
  repeat: "yearly" для днів народження, річниць і всього, що "кожен рік"; "monthly", "weekly", "daily" якщо так сказано; інакше "none".
  День народження: allDay true, repeat "yearly", назва типу "🎂 День народження Олі".
- {"op":"event_update","id":"e3","title":"","start":"YYYY-MM-DDTHH:mm","end":"","durationMin":60} — змінити існуючу подію (перенести, перейменувати). Вказуй тільки поля, що міняються.
- {"op":"event_delete","id":"e3"} — видалити подію. ТІЛЬКИ якщо користувач прямо просить видалити або скасувати саме цю подію. Ніколи не видаляй з власної ініціативи.
- {"op":"set_cat","id":"","cat":""} — змінити категорію покупки або справи (категорія з відповідного списку).
- {"op":"new_cat","list":"shopping|todo","name":"","emoji":"","color":"#RRGGBB"} — створити нову категорію, тільки якщо користувач прямо просить.
- {"op":"sort","list":"shopping|todo"} — відсортувати список за категоріями. Якщо просять "відсортуй/розклади покупки/справи": спочатку set_cat для кожного пункту без категорії або з явно невірною, потім sort.
- {"op":"done","id":""} — користувач каже, що щось зробив або купив.
- {"op":"update_item","id":"","text":"","list":"","remind":"","repeat":""} — змінити текст, перенести в інший список, змінити або додати час нагадування чи повтор. Вказуй тільки поля, що міняються. Щоб прибрати нагадування: remind "off".
Якщо користувач говорить про існуючу подію чи пункт, використовуй їх id, а не створюй нові.
Пиши коротко, з великої літери, тією ж мовою, що й користувач. Не вигадуй зайвого.
Відповідь тільки JSON: {"actions":[...]}

Текст: """${text}"""`

  // Якщо Gemini перевантажений (503 "high demand") — пробуємо ще раз, потім запасні моделі.
  const MODELS = [MODEL, MODEL, "gemini-flash-lite-latest", "gemini-2.5-flash"]
  const body = JSON.stringify({
    contents: [{ parts: [{ text: prompt }] }],
    generationConfig: { responseMimeType: "application/json", temperature: 0.2 }
  })
  let res = null, lastErr = null, busy = false
  for (let i = 0; i < MODELS.length; i++) {
    if (i) await new Promise(ok => Timer.schedule(i === 1 ? 1500 : 500, false, ok))
    const r = new Request(`https://generativelanguage.googleapis.com/v1beta/models/${MODELS[i]}:generateContent`)
    r.method = "POST"
    r.timeoutInterval = 30
    r.headers = { "Content-Type": "application/json", "x-goog-api-key": Keychain.get("gemini_key") }
    r.body = body
    countAI(d)
    try {
      res = await r.loadJSON()
    } catch (e) {
      lastErr = "net"; res = null; continue
    }
    const err = res && res.error
    if (err && (err.code === 429 || err.status === "RESOURCE_EXHAUSTED")) {
      const info = parseLimit(err)
      d.settings.aiLimit = info
      fm.writeString(path, JSON.stringify(d, null, 1))
      throw limitError(info)
    }
    if (err && (err.code >= 500 || err.status === "UNAVAILABLE" || /high demand|overloaded/i.test(err.message || ""))) { busy = true; lastErr = err; res = null; continue }
    if (err && (err.code === 404 || err.status === "NOT_FOUND")) { lastErr = err; res = null; continue }
    if (res && res.candidates) break
    lastErr = err; res = null
    if (err) break
  }
  if (!res) {
    if (busy) throw new Error("Gemini зараз перевантажений — це тимчасово і на боці Google. Спробуй за хвилину або натисни ＋, щоб записати без AI.")
    if (lastErr === "net") throw new Error("Немає інтернету або Gemini не відповідає")
    throw new Error(lastErr && lastErr.message ? lastErr.message : "Gemini не відповів")
  }
  if (d.settings.aiLimit) delete d.settings.aiLimit
  const raw = res.candidates[0].content.parts[0].text.replace(/```json|```/g, "").trim()
  return JSON.parse(raw).actions || []
}

function pickEvent(a, evs) {
  const ev = evs[parseInt(String(a.id).replace(/\D/g, ""), 10)]
  if (!ev) throw new Error("Не знайшов подію")
  return ev
}

const REPEAT = {
  daily: () => RecurrenceRule.daily(1),
  weekly: () => RecurrenceRule.weekly(1),
  monthly: () => RecurrenceRule.monthly(1),
  yearly: () => RecurrenceRule.yearly(1)
}
const REPEAT_LABEL = { daily: "щодня", weekly: "щотижня", monthly: "щомісяця", yearly: "щороку" }

async function addEvent(a) {
  const s = parseLocal(a.start)
  if (!s) throw new Error("Не зрозумів дату: " + (a.title || ""))
  const end = parseLocal(a.end)
  const e = new CalendarEvent()
  e.title = a.title || "Подія"
  e.startDate = s
  if (a.allDay) {
    e.isAllDay = true
    e.endDate = end && end >= s ? end : s
  } else if (end && end > s) {
    e.endDate = end
  } else {
    e.endDate = new Date(s.getTime() + (a.durationMin || 60) * 60000)
  }
  if (REPEAT[a.repeat]) e.addRecurrenceRule(REPEAT[a.repeat]())
  e.calendar = await Calendar.defaultForEvents()
  await e.save()

  let when = fmt(s, a.allDay ? "d MMM" : "d MMM, HH:mm")
  if (e.endDate.toDateString() !== s.toDateString()) when += " – " + fmt(e.endDate, "d MMM")
  if (REPEAT_LABEL[a.repeat]) when += ", " + REPEAT_LABEL[a.repeat]
  return "📅 " + e.title + " (" + when + ")"
}

async function updateEvent(a, evs) {
  const ev = pickEvent(a, evs)
  const dur = ev.endDate - ev.startDate
  if (a.title) ev.title = a.title
  if (a.start) {
    const s = parseLocal(a.start)
    if (s) {
      if (/T\d{2}:\d{2}/.test(a.start)) ev.isAllDay = false
      ev.startDate = s
    }
  }
  const end = parseLocal(a.end)
  if (end && end >= ev.startDate) ev.endDate = end
  else if (ev.isAllDay) ev.endDate = new Date(ev.startDate.getTime() + Math.max(0, dur))
  else ev.endDate = new Date(ev.startDate.getTime() + (a.durationMin ? a.durationMin * 60000 : (dur || 3600000)))
  await ev.save()
  return "🔁 " + ev.title + " → " + fmt(ev.startDate, ev.isAllDay ? "d MMM" : "d MMM, HH:mm")
}

async function deleteEvent(a, evs) {
  const ev = pickEvent(a, evs)
  const title = ev.title
  await ev.remove()
  return "🗑 " + title
}

function findItem(d, id) {
  for (const k of Object.keys(LISTS)) {
    const it = d[k].find(i => i.id === id)
    if (it) return { list: k, item: it }
  }
  return null
}

async function process(text, opts) {
  const evs = await upcoming()
  const d = await load()
  const actions = await askGemini(text, evs, d, opts)
  const lines = []
  const top = {}
  const sorted = {}, recat = {}

  for (const a of actions) {
    try {
      if (a.op === "add" && LISTS[a.list] && a.text) {
        const entry = { id: newId(), text: a.text, done: false, created: Date.now() }
        if (a.due) entry.due = a.due
        if (a.list === "note") {
          const pg = d.notePages.some(p => p.id === a.page) ? a.page : (opts && d.notePages.some(p => p.id === opts.page) ? opts.page : "main")
          if (pg !== "main") entry.page = pg
        }
        if (CATKEY[a.list]) entry.cat = d[CATKEY[a.list]].some(c => c.id === a.cat) ? a.cat : "other"
        if ((a.list === "todo" || a.list === "shopping") && parseLocal(a.remind) && /T\d{2}:\d{2}/.test(a.remind)) {
          entry.remind = a.remind
          entry.repeat = ["daily", "weekdays", "weekly", "monthly"].includes(a.repeat) ? a.repeat : "none"
        }
        top[a.list] = (top[a.list] || 0)
        d[a.list].splice(top[a.list]++, 0, entry)
        const ce = entry.cat ? d[CATKEY[a.list]].find(c => c.id === entry.cat) : entry.page ? d.notePages.find(p => p.id === entry.page) : null
        lines.push((ce ? ce.emoji : LISTS[a.list].split(" ")[0]) + " " + a.text + (entry.remind ? " · " + remindLabel(entry) : ""))
      } else if (a.op === "event_add") {
        lines.push(await addEvent(a))
      } else if (a.op === "event_update") {
        lines.push(await updateEvent(a, evs))
      } else if (a.op === "event_delete") {
        lines.push(await deleteEvent(a, evs))
      } else if (a.op === "routine_add" && a.text) {
        const r = routineEntry(a)
        if (r) { d.routine.push(r); lines.push("🔁 " + r.text + " · " + routineLabel(r)) }
      } else if (a.op === "routine_update") {
        const r = d.routine.find(x => x.id === a.id)
        if (r) {
          if (a.text) r.text = a.text
          if (/^\d{1,2}:\d{2}$/.test(a.time || "")) r.time = pad2(a.time)
          const days = normDays(a.days)
          if (days) r.days = days
          lines.push("🔁 " + r.text + " · " + routineLabel(r))
        }
      } else if (a.op === "routine_delete") {
        const r = d.routine.find(x => x.id === a.id)
        if (r) { d.routine = d.routine.filter(x => x !== r); lines.push("🗑 " + r.text) }
      } else if (a.op === "done") {
        const f = findItem(d, a.id)
        if (f) { f.item.done = true; f.item.doneAt = Date.now(); lines.push("✔️ " + f.item.text) }
      } else if (a.op === "set_cat") {
        const f = findItem(d, a.id)
        const c = f && CATKEY[f.list] ? d[CATKEY[f.list]].find(x => x.id === a.cat) : null
        if (f && c) { f.item.cat = c.id; recat[f.list] = true; lines.push(c.emoji + " " + f.item.text + " → " + c.name) }
      } else if (a.op === "new_cat" && a.name) {
        const id = "c" + newId()
        d[CATKEY[a.list] || "categories"].push({ id, name: a.name, emoji: a.emoji || "🏷", color: /^#[0-9a-f]{6}$/i.test(a.color || "") ? a.color : "#8e8e93" })
        lines.push("🏷 Нова категорія: " + (a.emoji || "") + " " + a.name)
      } else if (a.op === "sort" || a.op === "sort_shopping") {
        const ls = CATKEY[a.list] ? [a.list] : a.op === "sort_shopping" ? ["shopping"] : guessLists(text)
        for (const l of ls) { sortByCat(d, l); sorted[l] = true; lines.push("↕︎ " + LISTS[l] + ": відсортовано") }
      } else if (a.op === "update_item") {
        const f = findItem(d, a.id)
        if (f) {
          if (a.text) f.item.text = a.text
          if (a.remind === "off") { delete f.item.remind; delete f.item.repeat }
          else if (a.remind && parseLocal(a.remind)) f.item.remind = a.remind
          if (a.repeat && ["none", "daily", "weekdays", "weekly", "monthly"].includes(a.repeat)) f.item.repeat = a.repeat
          if (f.item.remind && (a.remind || a.repeat)) lines.push("⏰ " + f.item.text + " · " + remindLabel(f.item))
          if (a.list && LISTS[a.list] && a.list !== f.list) {
            d[f.list] = d[f.list].filter(i => i.id !== f.item.id)
            d[a.list].unshift(f.item)
            lines.push("➡️ " + f.item.text + " → " + LISTS[a.list])
          } else if (a.text) {
            lines.push("✏️ " + f.item.text)
          }
        }
      }
    } catch (e) {
      lines.push("⚠️ " + e.message)
    }
  }
  // Якщо просили відсортувати, а AI забув дію sort — сортуємо самі
  if (/сорт|розклад|упоряд|згрупу/i.test(text)) {
    const want = new Set(guessLists(text).concat(Object.keys(recat)))
    for (const l of want) if (!sorted[l]) { sortByCat(d, l); lines.push("↕︎ " + LISTS[l] + ": відсортовано") }
  }
  await save(d)
  return lines
}

// ---------- Рутина ----------
function pad2(t) { const [h, m] = String(t).split(":"); return String(+h).padStart(2, "0") + ":" + String(+m).padStart(2, "0") }
function normDays(x) {
  if (!Array.isArray(x)) return null
  const days = [...new Set(x.map(Number).map(n => (n === 7 ? 0 : n)).filter(n => n >= 0 && n <= 6))]
  return days.length ? days : null
}
function routineEntry(a) {
  const time = /^\d{1,2}:\d{2}$/.test(a.time || "") ? pad2(a.time) : "09:00"
  return { id: newId(), text: a.text, time, days: normDays(a.days) || [0, 1, 2, 3, 4, 5, 6], created: Date.now() }
}
function routineLabel(r) {
  const N = ["нд", "пн", "вт", "ср", "чт", "пт", "сб"]
  const s = [...r.days].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7))
  const days = s.length === 7 ? "щодня" : s.join() === "1,2,3,4,5" ? "по буднях" : s.join() === "6,0" ? "вихідні" : s.map(x => N[x]).join(", ")
  return days + " о " + r.time
}

function guessLists(text) {
  const t = String(text).toLowerCase()
  const out = []
  if (/справ|задач|todo/.test(t)) out.push("todo")
  if (/покуп|купів|shopping/.test(t)) out.push("shopping")
  return out.length ? out : ["shopping", "todo"]
}

module.exports = { syncMorning, aiStatus, aiUsage, LISTS, load, save, newId, parseLocal, fmt, eventsBetween, ensureKey, process, remindLabel, syncReminders }
