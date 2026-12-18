# org-app

Особистий органайзер для iPhone на Scriptable: покупки, справи, нотатки, події календаря, AI (Gemini).

- `Org.js` — єдиний скрипт, що лежить у Scriptable (назва `Org`). Сам тягне код з `src/`.
- `src/core.js` — дані, Gemini, календар.
- `src/lists.js` — головний екран.
- `src/widget.js` — віджети.
- `src/add.js` — швидкий ввід (кнопка дії).

Дані (`org-data.json` в iCloud) і ключ Gemini (Keychain) лишаються тільки на телефоні.
