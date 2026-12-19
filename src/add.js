// add.js — швидкий ввід (кнопка дії / Shortcuts).
module.exports.run = async (core, input) => {
  let text = input
  if (!text) {
    const a = new Alert()
    a.title = "Що записати?"
    a.addTextField("купити хліб, завтра о 10 стоматолог", "")
    a.addAction("Додати")
    a.addCancelAction("Скасувати")
    if (await a.present() === -1) return
    text = a.textFieldValue(0)
  }
  text = String(text).trim()
  if (!text) return

  let msg
  try {
    const lines = await core.process(text)
    msg = lines.length ? lines.join("\n") : "Нічого не знайшов у тексті"
    const u = core.aiUsage(await core.load())
    if (u.count >= u.limit * 0.8) msg += "\n⚠️ AI на сьогодні майже все: залишилось ~" + u.left + " з " + u.limit
  } catch (e) {
    if (e.limit) {
      const df = new DateFormatter(); df.locale = "uk_UA"; df.dateFormat = "d MMM, HH:mm"
      msg = (e.limit.daily ? "🪫 Ліміт AI на сьогодні вичерпано." : "⏳ Забагато запитів, зачекай хвилину.") +
        " Знову запрацює: " + df.string(new Date(e.limit.until)) + ".\n" +
        "Записую без AI у «Справи»: " + text
      const d = await core.load()
      d.todo.unshift({ id: core.newId(), text: text, done: false, created: Date.now() })
      await core.save(d)
    } else {
      msg = "Помилка: " + e.message
    }
  }

  const n = new Notification()
  n.title = "Записано"
  n.body = msg
  n.schedule()

  if (config.runsInApp) {
    const b = new Alert()
    b.title = "Записано"
    b.message = msg
    b.addAction("OK")
    await b.present()
  } else {
    Script.setShortcutOutput(msg)
  }
}
