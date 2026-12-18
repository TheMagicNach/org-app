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
  return d
}

function save(d) {
  fm.writeString(path, JSON.stringify(d, null, 1))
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

async function askGemini(text, evs, d) {
  if (!(await ensureKey())) throw new Error("Немає ключа Gemini")

  const evLines = evs.map((ev, i) =>
    "e" + i + " | " + fmt(ev.startDate, "yyyy-MM-dd'T'HH:mm") +
    " | " + (ev.isAllDay ? "весь день" : Math.round((ev.endDate - ev.startDate) / 60000) + " хв") +
    " | " + ev.title
  ).join("\n") || "(немає)"

  const itemLines = Object.keys(LISTS).flatMap(k =>
    d[k].filter(i => !i.done).map(i => i.id + " | " + k + " | " + i.text)
  ).join("\n") || "(немає)"

  const prompt = `Ти органайзер. Зараз ${fmt(new Date(), "yyyy-MM-dd'T'HH:mm, EEEE")} (Фінляндія).

Події в календарі (id | початок | тривалість | назва):
${evLines}

Відкриті пункти списків (id | список | текст):
${itemLines}

Перетвори текст користувача на дії. Можливі дії:
- {"op":"add","list":"shopping|todo|note","text":"","due":"YYYY-MM-DD"} — новий пункт. shopping: що купити, тільки товар з кількістю. todo: справа без точного часу. note: запам'ятати на майбутнє. due тільки якщо названо день.
- {"op":"event_add","title":"","start":"YYYY-MM-DDTHH:mm","end":"","durationMin":60,"allDay":false,"repeat":"none"} — нова подія.
  Без часу: allDay true, start "YYYY-MM-DD".
  Якщо подія на кілька днів ("зайнятий цей тиждень", "відпустка з 5 по 12"): allDay true, start перший день, end останній день включно ("YYYY-MM-DD"). "Цей тиждень" = з сьогодні до неділі цього тижня. "Наступний тиждень" = з понеділка по неділю наступного тижня.
  Якщо з часом і закінчується в інший день, end у форматі "YYYY-MM-DDTHH:mm".
  repeat: "yearly" для днів народження, річниць і всього, що "кожен рік"; "monthly", "weekly", "daily" якщо так сказано; інакше "none".
  День народження: allDay true, repeat "yearly", назва типу "🎂 День народження Олі".
- {"op":"event_update","id":"e3","title":"","start":"YYYY-MM-DDTHH:mm","end":"","durationMin":60} — змінити існуючу подію (перенести, перейменувати). Вказуй тільки поля, що міняються.
- {"op":"event_delete","id":"e3"} — видалити подію. ТІЛЬКИ якщо користувач прямо просить видалити або скасувати саме цю подію. Ніколи не видаляй з власної ініціативи.
- {"op":"done","id":""} — користувач каже, що щось зробив або купив.
- {"op":"update_item","id":"","text":"","list":""} — змінити текст пункту або перенести в інший список.
Якщо користувач говорить про існуючу подію чи пункт, використовуй їх id, а не створюй нові.
Пиши коротко, з великої літери, тією ж мовою, що й користувач. Не вигадуй зайвого.
Відповідь тільки JSON: {"actions":[...]}

Текст: """${text}"""`

  const r = new Request(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`)
  r.method = "POST"
  r.timeoutInterval = 30
  r.headers = { "Content-Type": "application/json", "x-goog-api-key": Keychain.get("gemini_key") }
  r.body = JSON.stringify({
    contents: [{ parts: [{ text: prompt }] }],
    generationConfig: { responseMimeType: "application/json", temperature: 0.2 }
  })
  const res = await r.loadJSON()
  if (!res.candidates) throw new Error(res.error ? res.error.message : "Gemini не відповів")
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

async function process(text) {
  const evs = await upcoming()
  const d = await load()
  const actions = await askGemini(text, evs, d)
  const lines = []

  for (const a of actions) {
    try {
      if (a.op === "add" && LISTS[a.list] && a.text) {
        const entry = { id: newId(), text: a.text, done: false, created: Date.now() }
        if (a.due) entry.due = a.due
        d[a.list].push(entry)
        lines.push(LISTS[a.list].split(" ")[0] + " " + a.text)
      } else if (a.op === "event_add") {
        lines.push(await addEvent(a))
      } else if (a.op === "event_update") {
        lines.push(await updateEvent(a, evs))
      } else if (a.op === "event_delete") {
        lines.push(await deleteEvent(a, evs))
      } else if (a.op === "done") {
        const f = findItem(d, a.id)
        if (f) { f.item.done = true; lines.push("✔️ " + f.item.text) }
      } else if (a.op === "update_item") {
        const f = findItem(d, a.id)
        if (f) {
          if (a.text) f.item.text = a.text
          if (a.list && LISTS[a.list] && a.list !== f.list) {
            d[f.list] = d[f.list].filter(i => i.id !== f.item.id)
            d[a.list].push(f.item)
            lines.push("➡️ " + f.item.text + " → " + LISTS[a.list])
          } else {
            lines.push("✏️ " + f.item.text)
          }
        }
      }
    } catch (e) {
      lines.push("⚠️ " + e.message)
    }
  }
  save(d)
  return lines
}

module.exports = { LISTS, load, save, newId, parseLocal, fmt, eventsBetween, ensureKey, process }
