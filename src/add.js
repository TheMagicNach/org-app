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
  } catch (e) {
    msg = "Помилка: " + e.message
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
