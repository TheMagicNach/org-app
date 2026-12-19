// lists.js — головний екран: перегляд, додавання, редагування.
// Зміни передаються з HTML у Scriptable через перехоплення посилань orgapp://
module.exports.run = async (core) => {
  let d = await core.load()
  core.syncMorning(d).catch(() => {})
  const qp = args.queryParameters || {}
  let tab = qp.list || d.settings.tab || "shopping"
  if (!["shopping", "todo", "note", "events"].includes(tab)) tab = "shopping"

  let evRaw = []
  async function getEvents() {
    const s = new Date()
    s.setHours(0, 0, 0, 0)
    evRaw = await core.eventsBetween(s, new Date(s.getTime() + 14 * 86400000))
    return evRaw.map(ev => ({
      id: ev.identifier,
      title: ev.title,
      start: ev.startDate.getTime(),
      allDay: ev.isAllDay,
      color: "#" + ev.calendar.color.hex
    }))
  }

  const init = JSON.stringify({ data: d, events: await getEvents(), tab: tab }).replace(/</g, "\\u003c")
  const html = HTML.replace("__INIT__", () => init)

  const wv = new WebView()

  async function push(o) {
    try { await wv.evaluateJavaScript("onUpdate(" + JSON.stringify(o) + ")") } catch (e) {}
  }

  async function runAI(text, view, page) {
    try {
      const lines = await core.process(text, { view, page })
      d = await core.load()
      await push({ data: d, events: await getEvents(), toast: lines.join("\n") || "Нічого не знайшов у тексті" })
    } catch (e) {
      if (e && e.limit) await push({ limit: e.limit, text: text, data: await core.load() })
      else await push({ toast: "Помилка: " + ((e && e.message) || e), error: true, text: text })
    }
  }

  async function delEvent(id) {
    try {
      const ev = evRaw.find(x => x.identifier === id)
      if (ev) await ev.remove()
      await push({ events: await getEvents(), toast: "Подію видалено" })
    } catch (e) {
      await push({ toast: "Помилка: " + e.message, error: true })
    }
  }

  function handle(url) {
    let msg
    try { msg = JSON.parse(decodeURIComponent(url.slice(url.indexOf("?") + 1))) } catch (e) { return }
    if (msg.type === "save") {
      d = msg.data
      core.save(d)
    } else if (msg.type === "ai") {
      runAI(msg.text, msg.view, msg.page)
    } else if (msg.type === "delEvent") {
      delEvent(msg.id)
    } else if (msg.type === "openCal") {
      Safari.open("calshow:" + Math.floor(msg.start / 1000 - 978307200))
    }
  }

  wv.shouldAllowRequest = req => {
    if (req.url && req.url.startsWith("orgapp://")) {
      handle(req.url)
      return false
    }
    return true
  }

  await wv.loadHTML(html)
  await wv.present(true)
}

const HTML = `<!doctype html><html><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,viewport-fit=cover">
<style>
:root{--bg:#f2f2f7;--card:#fff;--text:#111;--sub:#8e8e93;--accent:#5b5bf6;--line:rgba(0,0,0,.08);--bar:rgba(242,242,247,.85)}
@media (prefers-color-scheme:dark){:root{--bg:#000;--card:#1c1c1e;--text:#f2f2f7;--sub:#8e8e93;--line:rgba(255,255,255,.1);--bar:rgba(0,0,0,.8)}}
*{box-sizing:border-box;-webkit-tap-highlight-color:transparent}
html,body{height:100%;overflow:hidden;overscroll-behavior:none}
body{margin:0;background:var(--bg);color:var(--text);font:17px -apple-system,system-ui,sans-serif}
#app{position:fixed;left:0;right:0;top:0;height:100%;display:flex;flex-direction:column}
#app > header,#app > .tabs,#app > .bar{flex:none}
header{padding:calc(env(safe-area-inset-top) + 16px) 20px 4px}
h1{font-size:34px;font-weight:800;margin:0;letter-spacing:-.5px}
.sub{color:var(--sub);font-size:15px;margin-top:2px;min-height:18px}
.tabs{display:flex;gap:8px;padding:12px 16px;background:var(--bg);z-index:5}
.tab{flex:1;position:relative;border:0;border-radius:16px;padding:10px 2px 8px;background:var(--card);color:var(--text);font-size:12px;font-weight:600;display:flex;flex-direction:column;align-items:center;gap:3px;transition:.15s}
.tab .e{font-size:22px}
.tab.on{background:var(--accent);color:#fff;transform:scale(1.03)}
.badge{position:absolute;top:4px;right:6px;background:#ff3b30;color:#fff;border-radius:10px;font-size:11px;min-width:18px;height:18px;line-height:18px;padding:0 5px}
.tab.on .badge{background:#fff;color:var(--accent)}
main{flex:1;min-height:0;overflow-y:auto;-webkit-overflow-scrolling:touch;overscroll-behavior:contain;padding:4px 16px 20px}
.item{display:flex;align-items:center;gap:12px;background:var(--card);border-radius:16px;padding:14px;margin-bottom:8px;animation:in .2s ease}
@keyframes in{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}
.chk{width:26px;height:26px;border-radius:50%;border:2px solid var(--sub);background:none;flex:none;padding:0;color:#fff;font-size:15px;font-weight:700}
.item.done .chk{background:var(--accent);border-color:var(--accent)}
.item.done .chk::after{content:"✓"}
.item.done .txt{color:var(--sub);text-decoration:line-through}
.txt{flex:1;word-break:break-word;line-height:1.3}
.txt small{display:block;color:var(--sub);font-size:13px;margin-top:2px}
.more{border:0;background:none;color:var(--sub);font-size:22px;padding:0 2px;flex:none}
.time{min-width:70px;font-size:14px;font-weight:600;border-left:3px solid var(--accent);padding-left:8px;flex:none}
.day{color:var(--sub);font-size:13px;font-weight:700;text-transform:uppercase;letter-spacing:.4px;margin:18px 4px 8px}
.day:first-child{margin-top:4px}
.empty{text-align:center;color:var(--sub);padding:70px 20px;font-size:17px}
.empty small{display:block;font-size:14px;margin-top:6px}
.clear{display:block;margin:14px auto;border:0;background:none;color:#ff3b30;font-size:15px}
input.edit{width:100%;border:0;background:none;font:inherit;color:inherit;outline:none;padding:0}
.bar{position:relative;display:flex;gap:8px;padding:10px 12px calc(env(safe-area-inset-bottom) + 10px);background:var(--bar);-webkit-backdrop-filter:blur(20px);backdrop-filter:blur(20px);border-top:1px solid var(--line);z-index:10}
.bar input{flex:1;min-width:0;border:0;border-radius:22px;padding:12px 16px;font-size:17px;background:var(--card);color:var(--text);outline:none}
.bar button{width:46px;height:46px;border-radius:50%;border:0;font-size:20px;background:var(--card);color:var(--text);flex:none}
.bar .ai{background:var(--accent);color:#fff}
.bar .ai.busy{animation:pulse 1s infinite}
#app.kb .bar{padding-bottom:8px}
#app.kb header{display:none}
#app.kb .tabs{padding-top:calc(env(safe-area-inset-top) + 8px)}
#menu{position:absolute;left:16px;top:calc(env(safe-area-inset-top) + 20px);border:0;background:var(--card);color:var(--text);border-radius:18px;width:40px;height:36px;font-size:18px;display:none}
.drawerbg{position:fixed;inset:0;background:rgba(0,0,0,.4);z-index:40;opacity:0;pointer-events:none;transition:.25s}
.drawerbg.show{opacity:1;pointer-events:auto}
.drawer{position:fixed;top:0;bottom:0;left:0;width:78%;max-width:340px;background:var(--bg);z-index:41;transform:translateX(-100%);transition:transform .28s cubic-bezier(.2,.8,.2,1);padding:calc(env(safe-area-inset-top) + 24px) 16px 20px;box-shadow:10px 0 30px rgba(0,0,0,.25);display:flex;flex-direction:column;gap:8px}
.drawer.show{transform:none}
.drawer h2{margin:0 6px 10px;font-size:28px}
.drawer .di{display:flex;align-items:center;gap:12px;border:0;background:var(--card);color:var(--text);border-radius:16px;padding:15px 14px;font-size:17px;text-align:left}
.drawer .di.on{background:var(--accent);color:#fff}
.drawer .di .e{font-size:22px;width:28px;text-align:center}
.drawer .di small{display:block;font-size:12px;opacity:.7;margin-top:2px}
.drawer .hint{margin-top:auto;color:var(--sub);font-size:13px;text-align:center}
.edge{position:fixed;top:0;bottom:0;left:0;width:18px;z-index:30}
.days{display:flex;gap:6px;padding:12px 16px}
.days button{flex:1;border:0;background:var(--card);color:var(--text);border-radius:12px;padding:9px 0;font-size:14px;font-weight:600;position:relative}
.days button.on{background:var(--accent);color:#fff}
.days button.today::after{content:'';position:absolute;left:50%;bottom:3px;width:4px;height:4px;margin-left:-2px;border-radius:50%;background:currentColor}
.rt{display:flex;align-items:center;gap:12px;background:var(--card);border-radius:16px;padding:12px 14px;margin-bottom:8px}
.rt .tm{flex:none;min-width:58px;font-weight:700;font-size:16px;color:var(--accent)}
.rt .tx{flex:1;min-width:0}
.rt .tx small{display:block;color:var(--sub);font-size:12px;margin-top:2px}
.rt.past .tm,.rt.past .tx{opacity:.45}
.rt.now{box-shadow:inset 4px 0 0 var(--accent)}
.daychk{display:flex;gap:6px;margin:6px 0 4px}
.daychk span{flex:1;text-align:center;padding:10px 0;border-radius:10px;background:var(--bg);font-weight:600;font-size:14px}
.daychk span.on{background:var(--accent);color:#fff}
.quick{display:flex;gap:6px;margin:8px 0 0}
.quick span{flex:1;text-align:center;padding:8px 0;border-radius:10px;background:var(--bg);color:var(--sub);font-size:13px}
.pagebar{display:flex;align-items:center;gap:8px;margin:0 0 10px}
.pagebar button{border:0;background:var(--card);color:var(--text);border-radius:14px;padding:8px 12px;font-size:14px;font-weight:600}
.pagebar small{color:var(--sub);font-size:12px}
.pages .pg{display:flex;align-items:center;gap:12px;padding:12px 6px;border-bottom:1px solid var(--line)}
.pages .pg.on .pn{color:var(--accent);font-weight:700}
.pages .pg .pe{font-size:22px;width:30px;text-align:center}
.pages .pg .pn{flex:1;font-size:17px}
.pages .pg .pc{color:var(--sub);font-size:14px}
.pages .pg .pm{border:0!important;background:none!important;width:auto!important;padding:4px 8px!important;color:var(--sub)!important;font-size:20px!important}
#app.kb ~ .toast{bottom:auto;top:calc(env(safe-area-inset-top) + 76px)}
@keyframes pulse{50%{opacity:.4}}
.sheetbg{position:fixed;inset:0;background:rgba(0,0,0,.4);display:flex;align-items:flex-end;z-index:20;opacity:0;pointer-events:none;transition:.2s}
.sheetbg.show{opacity:1;pointer-events:auto}
.sheet{background:var(--card);width:100%;border-radius:22px 22px 0 0;padding:8px 14px calc(env(safe-area-inset-bottom) + 12px);transform:translateY(100%);transition:.25s}
.sheetbg.show .sheet{transform:none}
.sheet h3{margin:10px 6px 6px;font-size:15px;color:var(--sub);font-weight:600}
.sheet button{display:block;width:100%;text-align:left;border:0;background:none;color:var(--text);font-size:17px;padding:15px 6px;border-bottom:1px solid var(--line)}
.sheet .red{color:#ff3b30}
.sheet .cancel{text-align:center;font-weight:600;border:0;margin-top:4px}
.toast{position:fixed;left:16px;right:16px;bottom:calc(env(safe-area-inset-bottom) + 80px);background:rgba(40,40,40,.95);color:#fff;border-radius:14px;padding:12px 14px;white-space:pre-line;font-size:15px;opacity:0;transform:translateY(10px);transition:.3s;pointer-events:none;z-index:19}
.toast.show{opacity:1;transform:none}
.toast.err{background:#c62828}
.rem{color:var(--accent)!important}
header{position:relative}
header h1{margin-top:44px!important}
#hist{position:absolute;right:16px;top:calc(env(safe-area-inset-top) + 20px);border:0;background:var(--card);color:var(--text);border-radius:18px;padding:7px 12px;font-size:15px;font-weight:600}
.sw{position:relative;margin-bottom:8px;border-radius:16px;overflow:hidden}
.sw .item{margin-bottom:0;position:relative;z-index:1;transition:transform .2s ease}
.sw.drag .item{transition:none}
.sw .bg{position:absolute;inset:0;display:none;align-items:center;justify-content:space-between;padding:0 22px;font-size:15px;font-weight:700;color:#fff}
.sw .bg.l{background:#34c759}
.sw .bg.r{background:#ff3b30;justify-content:flex-end}
.sw.out{max-height:0!important;margin-bottom:0;opacity:0;transition:all .25s ease}
.hrow{display:flex;align-items:center;gap:10px;padding:12px 6px;border-bottom:1px solid var(--line)}
.hrow .t{flex:1;min-width:0}
.hrow .t small{display:block;color:var(--sub);font-size:12px;margin-top:2px}
.hrow button{width:auto!important;border:0!important;background:var(--bg)!important;border-radius:14px;padding:8px 12px!important;font-size:14px!important;color:var(--accent)!important}
.hlist{max-height:55vh;overflow-y:auto;-webkit-overflow-scrolling:touch}
.item{-webkit-user-select:none;user-select:none;-webkit-touch-callout:none}
.mark{width:26px;flex:none;text-align:center;color:var(--accent);font-size:20px;font-weight:700}
.clk{flex:none;font-size:15px;opacity:.9}
.cat{flex:none;width:30px;height:30px;border-radius:9px;display:flex;align-items:center;justify-content:center;font-size:17px}
.sw.lift{z-index:4;transform:scale(1.03);box-shadow:0 10px 28px rgba(0,0,0,.35);transition:transform .15s}
.sw.lift .item{opacity:.95}
.tools{display:flex;gap:8px;margin:0 0 10px;overflow-x:auto}
.tools button{border:0;background:var(--card);color:var(--text);border-radius:14px;padding:8px 12px;font-size:14px;white-space:nowrap}
.info{margin:0 6px 6px;color:var(--sub);font-size:13px;line-height:1.55}
.catgrid{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin:6px 0 10px}
.catgrid button{border:2px solid transparent!important;border-radius:14px;padding:12px 4px!important;text-align:center!important;font-size:14px!important;display:flex!important;flex-direction:column;align-items:center;gap:4px}
.catgrid button.on{border-color:var(--accent)!important}
.catgrid .e{font-size:24px}
.colors{display:flex;gap:10px;margin:8px 6px;flex-wrap:wrap}
.colors span{width:30px;height:30px;border-radius:50%;border:3px solid transparent}
.colors span.on{border-color:var(--text)}
.limit{position:fixed;inset:0;z-index:50;background:var(--bg);display:none;flex-direction:column;padding:calc(env(safe-area-inset-top) + 40px) 24px calc(env(safe-area-inset-bottom) + 24px);overflow-y:auto}
.limit.show{display:flex;animation:in .25s ease}
.limit .big{font-size:64px;text-align:center}
.limit h2{font-size:26px;text-align:center;margin:10px 0 6px}
.limit .when{text-align:center;color:var(--accent);font-size:19px;font-weight:700;margin-bottom:18px}
.limit .box{background:var(--card);border-radius:16px;padding:14px 16px;margin-bottom:10px;font-size:15px;line-height:1.45}
.limit .box b{display:block;margin-bottom:4px}
.limit .act{margin-top:auto;display:flex;flex-direction:column;gap:10px;padding-top:16px}
.limit .act button{border:0;border-radius:14px;padding:16px;font-size:17px;font-weight:600}
.limit .act .p{background:var(--accent);color:#fff}
.limit .act .s{background:var(--card);color:var(--text)}
.aioff{opacity:.45}
#aipill{border:0;border-radius:14px;padding:5px 10px;margin-top:8px;font-size:13px;font-weight:700;display:none}
#aipill.warn{display:inline-block;background:rgba(255,159,10,.2);color:#ff9f0a}
#aipill.bad{display:inline-block;background:rgba(255,59,48,.2);color:#ff3b30}
.sw{transition:max-height .35s ease,opacity .35s ease,margin .35s ease}
.sw.going{opacity:.35}
.item .chk{transition:background .2s,border-color .2s,transform .2s}
.item.done .chk{transform:scale(1.1)}
.donebox{margin-top:18px}
.donehead{width:100%;display:flex;align-items:center;justify-content:space-between;border:0;background:var(--card);color:var(--sub);border-radius:14px;padding:13px 16px;font-size:15px;font-weight:600}
.donehead .ar{transition:transform .25s}
.donebox.open .donehead .ar{transform:rotate(90deg)}
.donelist{display:none;margin-top:8px}
.donebox.open .donelist{display:block}
.dlg label{display:block;color:var(--sub);font-size:13px;margin:10px 6px 4px}
.dlg input,.dlg select{width:100%;font-size:17px;padding:12px;border-radius:12px;border:1px solid var(--line);background:var(--bg);color:var(--text);-webkit-appearance:none}
.dlg .row{display:flex;gap:8px;margin-top:14px}
.dlg .row button{flex:1;text-align:center;border:0;border-radius:12px;padding:14px;font-size:17px;font-weight:600}
.dlg .ok{background:var(--accent);color:#fff}
.dlg .off{background:var(--bg);color:#ff3b30}
</style></head><body>
<div id="app">
<header><button id="menu" aria-label="Меню">☰</button><h1 id="title"></h1><div class="sub" id="sub"></div><button id="hist">🕘 Історія</button><button id="aipill"></button></header>
<div class="tabs" id="tabs"></div>
<main id="main"></main>
<div class="bar">
  <input id="inp" autocomplete="off" enterkeyhint="send">
  <button id="plus">＋</button>
  <button id="ai" class="ai">✨</button>
</div>
</div>
<div class="edge" id="edge"></div>
<div class="drawerbg" id="drawerbg"></div>
<div class="drawer" id="drawer"></div>
<div class="sheetbg" id="sheetbg"><div class="sheet" id="sheet"></div></div>
<div class="toast" id="toast"></div>
<div class="limit" id="limit"></div>
<script>
var INIT = __INIT__;
var NAMES = {shopping:'Покупки', todo:'Справи', note:'Нотатки', events:'Події'};
var HNAMES = {shopping:'Покупки', todo:'Справи', note:'Нотатки', routine:'Рутина'}, HICONS = {shopping:'🛒', todo:'✅', note:'📝', routine:'🔁'};
var ICONS = {shopping:'🛒', todo:'✅', note:'📝', events:'📅'};
var data = INIT.data, events = INIT.events, tab = INIT.tab;
function $(s){ return document.querySelector(s) }

// Відправка в Scriptable: по одному повідомленню з паузою. Однакові збереження зливаються.
var outQ = [], sending = false;
function send(o){
  var s = JSON.stringify(o);
  if (o.type === 'save') outQ = outQ.filter(function(x){ return x.indexOf('{"type":"save"') !== 0 });
  outQ.push(s); pump();
}
function pump(){
  if (sending || !outQ.length) return;
  sending = true;
  location.href = 'orgapp://msg?' + encodeURIComponent(outQ.shift());
  setTimeout(function(){ sending = false; pump() }, 80);
}
function save(){ data.settings = data.settings || {}; data.settings.tab = tab; send({type:'save', data:data}) }

function esc(s){ return String(s).replace(/[&<>"]/g, function(c){ return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c] }) }
function uid(){ return Date.now().toString(36) + Math.random().toString(36).slice(2,6) }
function hm(d){ return d.toLocaleTimeString('uk-UA', {hour:'2-digit', minute:'2-digit'}) }
function dayLabel(d){
  var t = new Date(); t.setHours(0,0,0,0);
  var x = new Date(d); x.setHours(0,0,0,0);
  var diff = Math.round((x - t) / 86400000);
  if (diff === 0) return 'Сьогодні';
  if (diff === 1) return 'Завтра';
  return d.toLocaleDateString('uk-UA', {weekday:'long', day:'numeric', month:'long'});
}
var toastTimer;
function toast(msg, err){
  var t = $('#toast'); t.textContent = msg; t.className = 'toast show' + (err ? ' err' : '');
  clearTimeout(toastTimer); toastTimer = setTimeout(function(){ t.className = 'toast' + (err ? ' err' : '') }, 3500);
}
var WD = ['нд','пн','вт','ср','чт','пт','сб'];
function parseL(v){ var m = String(v||'').match(/(\\d{4})-(\\d{1,2})-(\\d{1,2})[T ](\\d{1,2}):(\\d{2})/); return m ? new Date(+m[1], m[2]-1, +m[3], +m[4], +m[5]) : null }
function pad(n){ return (n < 10 ? '0' : '') + n }
function toLocalStr(d){ return d.getFullYear() + '-' + pad(d.getMonth()+1) + '-' + pad(d.getDate()) + 'T' + pad(d.getHours()) + ':' + pad(d.getMinutes()) }
function remLabel(it){
  var t = parseL(it.remind); if (!t) return '';
  var hm = pad(t.getHours()) + ':' + pad(t.getMinutes());
  if (it.repeat === 'daily') return '🔁 щодня ' + hm;
  if (it.repeat === 'weekdays') return '🔁 по буднях ' + hm;
  if (it.repeat === 'weekly') return '🔁 щотижня, ' + WD[t.getDay()] + ' ' + hm;
  if (it.repeat === 'monthly') return '🔁 щомісяця, ' + t.getDate() + ' числа ' + hm;
  var now = new Date(), tom = new Date(now.getTime() + 86400000);
  var day = t.toDateString() === now.toDateString() ? 'сьогодні' : t.toDateString() === tom.toDateString() ? 'завтра' : t.toLocaleDateString('uk-UA', {day:'numeric', month:'short'});
  return '⏰ ' + day + ' ' + hm;
}
function remindDialog(it){
  var bg = $('#sheetbg'), s = $('#sheet');
  var t = parseL(it.remind) || (function(){ var x = new Date(); x.setHours(x.getHours() + 1, 0, 0, 0); return x })();
  var rep = it.repeat || 'none';
  s.innerHTML = '<div class="dlg"><h3>⏰ ' + esc(it.text) + '</h3>' +
    (it.remind ? '<div class="info" style="font-size:16px;color:var(--accent);font-weight:600">Зараз: ' + (remLabel(it) || esc(it.remind)) + '</div>' : '') +
    '<label>Коли нагадати</label><input type="datetime-local" id="rdt" value="' + toLocalStr(t) + '">' +
    '<label>Повторювати</label><select id="rrep">' +
    [['none','Один раз'],['daily','Щодня'],['weekdays','По буднях'],['weekly','Щотижня'],['monthly','Щомісяця']].map(function(o){ return '<option value="' + o[0] + '"' + (o[0] === rep ? ' selected' : '') + '>' + o[1] + '</option>' }).join('') +
    '</select><div class="row">' + (it.remind ? '<button class="off" id="roff">Прибрати</button>' : '') + '<button class="ok" id="rok">Зберегти</button></div>' +
    '<button class="cancel" id="rcancel" style="display:block;width:100%;border:0;background:none;color:var(--text);font-size:17px;padding:15px 6px;font-weight:600">Скасувати</button></div>';
  function close(){ bg.classList.remove('show') }
  $('#rcancel').onclick = close;
  bg.onclick = function(e){ if (e.target === bg) close() };
  $('#rok').onclick = function(){
    var v = $('#rdt').value; if (!v) return;
    it.remind = v.slice(0, 16); it.repeat = $('#rrep').value;
    close(); save(); render(); toast(remLabel(it));
  };
  if ($('#roff')) $('#roff').onclick = function(){ delete it.remind; delete it.repeat; close(); save(); render(); toast('Нагадування прибрано') };
  bg.classList.add('show');
}
function busy(b){ var a = $('#ai'); a.classList.toggle('busy', b); a.disabled = b }

// ---------- Категорії покупок ----------
var PALETTE = ['#34c759','#0a84ff','#ff9f0a','#bf5af2','#ff375f','#64d2ff','#ffd60a','#ac8e68','#8e8e93'];
var CATKEY = {shopping:'categories', todo:'todoCategories'};
function hasCats(list){ return !!CATKEY[list || tab] }
function cats(list){ return data[CATKEY[list || tab]] || [] }
function catOf(it, list){ var c = cats(list).find(function(x){ return x.id === it.cat }); return c || null }
function hexA(hex, a){ var n = parseInt(hex.slice(1), 16); return 'rgba(' + (n >> 16 & 255) + ',' + (n >> 8 & 255) + ',' + (n & 255) + ',' + a + ')' }
function sortByCat(){
  var order = {}; cats().forEach(function(c, i){ order[c.id] = i });
  var list = data[tab], open = list.filter(function(i){ return !i.done }), done = list.filter(function(i){ return i.done });
  open = open.map(function(it, i){ return [it, i] }).sort(function(a, b){
    var x = order[a[0].cat], y = order[b[0].cat];
    x = x === undefined ? 999 : x; y = y === undefined ? 999 : y;
    return x - y || a[1] - b[1];
  }).map(function(p){ return p[0] });
  data[tab] = open.concat(done);
}

// ---------- Сторінки нотаток ----------
function plural(n, a, b, c){ var m = n % 10, h = n % 100; return m === 1 && h !== 11 ? a : m >= 2 && m <= 4 && (h < 12 || h > 14) ? b : c }
function pages(){ if (!data.notePages || !data.notePages.length) data.notePages = [{id:'main', name:'Загальне', emoji:'📝'}]; return data.notePages }
function curPage(){ var id = (data.settings && data.settings.notePage) || 'main'; return pages().find(function(p){ return p.id === id }) || pages()[0] }
function pageOf(it){ return it.page || 'main' }
function pageItems(pid){ return data.note.filter(function(n){ return pageOf(n) === pid }) }
function setPage(pid){ data.settings = data.settings || {}; data.settings.notePage = pid; save(); render(); $('#main').scrollTop = 0 }
function pagesSheet(){
  var bg = $('#sheetbg'), s = $('#sheet'), cur = curPage();
  var h = '<h3>📄 Сторінки нотаток</h3><div class="pages hlist">';
  pages().forEach(function(p){
    h += '<div class="pg' + (p.id === cur.id ? ' on' : '') + '" data-pg="' + p.id + '"><span class="pe">' + p.emoji + '</span><span class="pn">' + esc(p.name) + '</span><span class="pc">' + pageItems(p.id).length + '</span><button class="pm" data-pgm="' + p.id + '">⋯</button></div>';
  });
  h += '</div><button id="pgnew">➕ Нова сторінка</button><button class="cancel" id="pgclose">Закрити</button>';
  s.innerHTML = h;
  function close(){ bg.classList.remove('show') }
  $('#pgclose').onclick = close;
  bg.onclick = function(e){ if (e.target === bg) close() };
  $('#pgnew').onclick = function(){ pageDialog(null) };
  s.querySelectorAll('[data-pg]').forEach(function(row){
    row.onclick = function(e){
      if (e.target.closest('[data-pgm]')){ pageDialog(pages().find(function(p){ return p.id === row.dataset.pg })); return }
      close(); if (tab !== 'note'){ tab = 'note' } setPage(row.dataset.pg);
    };
  });
  bg.classList.add('show');
}
function pageDialog(p){
  var isNew = !p, bg = $('#sheetbg'), s = $('#sheet');
  p = p || {emoji:'📄', name:''};
  s.innerHTML = '<div class="dlg"><h3>' + (isNew ? '➕ Нова сторінка' : '✏️ Сторінка') + '</h3>' +
    '<label>Смайлик</label><input id="pge" value="' + esc(p.emoji) + '" maxlength="4">' +
    '<label>Назва</label><input id="pgn" value="' + esc(p.name) + '" placeholder="Наприклад: Привітання">' +
    '<div class="row">' + (!isNew && p.id !== 'main' ? '<button class="off" id="pgdel">Видалити</button>' : '') + '<button class="ok" id="pgok">' + (isNew ? 'Створити' : 'Зберегти') + '</button></div>' +
    '<button class="cancel" id="pgback" style="display:block;width:100%;border:0;background:none;color:var(--text);font-size:17px;padding:15px 6px;font-weight:600">Назад</button></div>';
  $('#pgback').onclick = pagesSheet;
  $('#pgok').onclick = function(){
    var n = $('#pgn').value.trim(); if (!n){ $('#pgn').focus(); return }
    p.name = n; p.emoji = $('#pge').value.trim() || '📄';
    if (isNew){ p.id = 'p' + uid(); pages().push(p); bg.classList.remove('show'); tab = 'note'; setPage(p.id); toast(p.emoji + ' ' + p.name + ' створено'); return }
    save(); render(); pagesSheet();
  };
  if ($('#pgdel')) $('#pgdel').onclick = function(){
    var cnt = pageItems(p.id).length;
    data.note.forEach(function(n){ if (pageOf(n) === p.id) n.page = 'main' });
    data.notePages = pages().filter(function(x){ return x.id !== p.id });
    if (curPage().id === p.id) data.settings.notePage = 'main';
    save(); render(); pagesSheet(); toast('Сторінку видалено' + (cnt ? ' · ' + cnt + ' нотаток перенесено в «Загальне»' : ''));
  };
  setTimeout(function(){ if (isNew) $('#pgn').focus() }, 300);
}

function rowHtml(it){
  var note = tab === 'note', c = hasCats() ? catOf(it) : null;
  var left = note ? '<span class="mark">—</span>'
    : c ? '<button class="chk" data-act="chk" style="border-color:' + c.color + (it.done ? ';background:' + c.color : '') + '"></button>'
    : '<button class="chk" data-act="chk"></button>';
  var sub = it.remind ? '<small class="rem">' + remLabel(it) + '</small>' : (it.due ? '<small>до ' + esc(it.due) + '</small>' : '');
  var chip = (it.remind && !it.done ? '<span class="clk" data-act="rem">⏰</span>' : '') +
    (c ? '<span class="cat" data-act="cat" style="background:' + hexA(c.color, .18) + '">' + c.emoji + '</span>' : '');
  var bgL = note ? '<div class="bg l" style="background:#ff3b30">🗑 Видалити</div>' : '<div class="bg l">' + (it.done ? '↩︎ Повернути' : '✓ Готово') + '</div>';
  return '<div class="sw" data-sw="' + it.id + '"' + (it.done ? ' data-done="1"' : '') + '>' + bgL + '<div class="bg r" style="display:none">Видалити 🗑</div>' +
    '<div class="item' + (it.done ? ' done' : '') + '" data-id="' + it.id + '"' + (c ? ' style="box-shadow:inset 4px 0 0 ' + c.color + '"' : '') + '>' + left +
    '<div class="txt" data-act="edit">' + esc(it.text) + sub + '</div>' + chip + '<button class="more" data-act="more">⋯</button></div></div>';
}

var showDone = false;
// Відмітити виконаним з анімацією: галочка → пауза → рядок плавно згортається → іде вниз
function toggleDone(it){
  var sw = document.querySelector('.sw[data-sw="' + it.id + '"]');
  if (it.done || !sw){
    it.done = !it.done; it.doneAt = it.done ? Date.now() : undefined; save(); render(); return;
  }
  var row = sw.querySelector('.item');
  row.classList.add('done');
  row.style.transform = '';
  var ck = row.querySelector('.chk'); if (ck && ck.style.borderColor) ck.style.background = ck.style.borderColor;
  setTimeout(function(){
    sw.style.maxHeight = sw.offsetHeight + 'px';
    sw.offsetHeight;
    sw.classList.add('going');
    sw.style.maxHeight = '0px'; sw.style.marginBottom = '0px';
  }, 550);
  setTimeout(function(){
    it.done = true; it.doneAt = Date.now(); save(); render();
    toast('✓ ' + it.text + (hasCats() ? ' → у «Виконані»' : ''));
  }, 950);
}

function fmtDate(t){ if (!t) return '—'; var d = new Date(t); return d.toLocaleDateString('uk-UA', {day:'numeric', month:'long', year:'numeric'}) + ', ' + pad(d.getHours()) + ':' + pad(d.getMinutes()) }

function catSheet(it){
  var bg = $('#sheetbg'), s = $('#sheet');
  var h = '<h3>🏷 Категорія · ' + esc(it.text) + '</h3><div class="catgrid">';
  cats().forEach(function(c){
    h += '<button data-c="' + c.id + '" class="' + (it.cat === c.id ? 'on' : '') + '" style="background:' + hexA(c.color, .16) + '!important"><span class="e">' + c.emoji + '</span>' + esc(c.name) + '</button>';
  });
  h += '<button data-new="1" style="background:var(--bg)!important"><span class="e">➕</span>Нова</button></div>';
  if (it.cat) h += '<button class="red" id="cnone">Без категорії</button>';
  h += '<button class="cancel" id="cclose">Закрити</button>';
  s.innerHTML = h;
  function close(){ bg.classList.remove('show') }
  $('#cclose').onclick = close;
  bg.onclick = function(e){ if (e.target === bg) close() };
  if ($('#cnone')) $('#cnone').onclick = function(){ delete it.cat; close(); save(); render() };
  s.querySelectorAll('[data-c]').forEach(function(b){ b.onclick = function(){ it.cat = b.dataset.c; close(); save(); render() } });
  s.querySelector('[data-new]').onclick = function(){ newCatSheet(it) };
  bg.classList.add('show');
}
function newCatSheet(it){
  var bg = $('#sheetbg'), s = $('#sheet'), color = PALETTE[0];
  s.innerHTML = '<div class="dlg"><h3>➕ Нова категорія</h3><label>Смайлик</label><input id="ce" value="🏷" maxlength="4"><label>Назва</label><input id="cn" placeholder="Наприклад: Спорт"><label>Колір</label><div class="colors">' +
    PALETTE.map(function(c, i){ return '<span data-col="' + c + '" class="' + (i ? '' : 'on') + '" style="background:' + c + '"></span>' }).join('') +
    '</div><div class="row"><button class="ok" id="cok">Створити</button></div><button class="cancel" id="ccan" style="display:block;width:100%;border:0;background:none;color:var(--text);font-size:17px;padding:15px 6px;font-weight:600">Скасувати</button></div>';
  s.querySelectorAll('[data-col]').forEach(function(x){ x.onclick = function(){ color = x.dataset.col; s.querySelectorAll('[data-col]').forEach(function(y){ y.classList.toggle('on', y === x) }) } });
  $('#ccan').onclick = function(){ catSheet(it) };
  $('#cok').onclick = function(){
    var name = $('#cn').value.trim(); if (!name){ $('#cn').focus(); return }
    var c = {id: 'c' + uid(), name: name, emoji: $('#ce').value.trim() || '🏷', color: color};
    data[CATKEY[tab]] = cats().concat([c]); it.cat = c.id;
    bg.classList.remove('show'); save(); render(); toast(c.emoji + ' ' + c.name + ' створено');
  };
}

// ---------- Розділи (бокове меню) ----------
var view = (data.settings && data.settings.view) || 'lists';
var DAYS = [1,2,3,4,5,6,0], DN = ['Нд','Пн','Вт','Ср','Чт','Пт','Сб'];
var rDay = new Date().getDay();
function routine(){ return data.routine || (data.routine = []) }
function rLabel(r){
  var s = r.days.slice().sort(function(a, b){ return (a + 6) % 7 - (b + 6) % 7 }).join();
  var d = r.days.length === 7 ? 'щодня' : s === '1,2,3,4,5' ? 'по буднях' : s === '6,0' ? 'вихідні' : r.days.slice().sort(function(a, b){ return (a + 6) % 7 - (b + 6) % 7 }).map(function(x){ return DN[x].toLowerCase() }).join(', ');
  return d;
}
function renderRoutine(){
  $('#title').textContent = 'Рутина';
  var h = '<div class="days">';
  var today = new Date().getDay();
  DAYS.forEach(function(d){ h += '<button data-day="' + d + '" class="' + (d === rDay ? 'on ' : '') + (d === today ? 'today' : '') + '">' + DN[d] + '</button>' });
  $('#tabs').innerHTML = h + '</div>';
  $('#tabs').className = '';
  var list = routine().filter(function(r){ return r.days.indexOf(rDay) >= 0 }).sort(function(a, b){ return a.time < b.time ? -1 : a.time > b.time ? 1 : 0 });
  var dayName = ['неділю','понеділок','вівторок','середу','четвер','пʼятницю','суботу'][rDay];
  $('#sub').textContent = rDay === today ? 'Сьогодні · ' + list.length + ' пунктів' : 'Розклад на ' + dayName;
  h = '';
  if (!list.length) h = '<div class="empty">На цей день порожньо<small>Напиши внизу, наприклад «щодня о 7 підйом» або «в суботу в обід прибирання», і натисни ✨</small></div>';
  var nowM = new Date().getHours() * 60 + new Date().getMinutes(), nextFound = false;
  list.forEach(function(r){
    var m = +r.time.slice(0, 2) * 60 + +r.time.slice(3);
    var cls = '';
    if (rDay === today){ if (m + 30 < nowM) cls = ' past'; else if (!nextFound){ cls = ' now'; nextFound = true } }
    h += '<div class="sw" data-rt="' + r.id + '"><div class="bg l" style="background:#ff3b30">🗑 Видалити</div><div class="bg r" style="display:none">Видалити 🗑</div><div class="rt item' + cls + '" data-rid="' + r.id + '"><div class="tm">' + r.time + '</div><div class="tx">' + esc(r.text) + '<small>🔁 ' + rLabel(r) + '</small></div><button class="more" data-rmore="' + r.id + '">⋯</button></div></div>';
  });
  $('#main').innerHTML = h;
  $('#plus').style.display = '';
  $('#inp').placeholder = 'щодня о 7 підйом, пн/ср/пт о 18 зал…';
}
function routineDialog(r){
  var isNew = !r;
  r = r || {text:'', time:'09:00', days:[rDay]};
  var days = r.days.slice();
  var bg = $('#sheetbg'), s = $('#sheet');
  s.innerHTML = '<div class="dlg"><h3>' + (isNew ? '➕ Новий пункт рутини' : '✏️ Рутина') + '</h3>' +
    '<label>Що робити</label><input id="rtx" value="' + esc(r.text) + '" placeholder="Наприклад: Зал">' +
    '<label>Час</label><input type="time" id="rtm" value="' + r.time + '">' +
    '<label>Дні</label><div class="daychk">' + DAYS.map(function(d){ return '<span data-d="' + d + '" class="' + (days.indexOf(d) >= 0 ? 'on' : '') + '">' + DN[d] + '</span>' }).join('') + '</div>' +
    '<div class="quick"><span data-q="all">Щодня</span><span data-q="wd">Будні</span><span data-q="we">Вихідні</span></div>' +
    '<div class="row">' + (isNew ? '' : '<button class="off" id="rdel">Видалити</button>') + '<button class="ok" id="rok">Зберегти</button></div>' +
    '<button class="cancel" id="rcan" style="display:block;width:100%;border:0;background:none;color:var(--text);font-size:17px;padding:15px 6px;font-weight:600">Скасувати</button></div>';
  function paint(){ s.querySelectorAll('[data-d]').forEach(function(x){ x.classList.toggle('on', days.indexOf(+x.dataset.d) >= 0) }) }
  s.querySelectorAll('[data-d]').forEach(function(x){ x.onclick = function(){ var d = +x.dataset.d, i = days.indexOf(d); if (i >= 0) days.splice(i, 1); else days.push(d); paint() } });
  s.querySelectorAll('[data-q]').forEach(function(x){ x.onclick = function(){ days = x.dataset.q === 'all' ? DAYS.slice() : x.dataset.q === 'wd' ? [1,2,3,4,5] : [6,0]; paint() } });
  function close(){ bg.classList.remove('show') }
  $('#rcan').onclick = close;
  bg.onclick = function(e){ if (e.target === bg) close() };
  $('#rok').onclick = function(){
    var t = $('#rtx').value.trim(); if (!t){ $('#rtx').focus(); return }
    if (!days.length){ toast('Вибери хоча б один день', true); return }
    r.text = t; r.time = $('#rtm').value || '09:00'; r.days = days;
    if (isNew){ r.id = uid(); r.created = Date.now(); routine().push(r) }
    close(); save(); render(); toast('🔁 ' + r.text + ' · ' + rLabel(r) + ' о ' + r.time);
  };
  if ($('#rdel')) $('#rdel').onclick = function(){ removeRoutine(r); close() };
  bg.classList.add('show');
  if (isNew) setTimeout(function(){ $('#rtx').focus() }, 300);
}
function removeRoutine(r){
  data.routine = routine().filter(function(x){ return x.id !== r.id });
  data.history = data.history || [];
  var h = JSON.parse(JSON.stringify(r)); h.list = 'routine'; h.removedAt = Date.now(); data.history.unshift(h);
  save(); render(); toast('Видалено · є в 🕘 Історії');
}
function setView(v){ view = v; data.settings = data.settings || {}; data.settings.view = v; closeDrawer(); save(); render(); $('#main').scrollTop = 0 }
function mornSet(){ data.settings = data.settings || {}; return data.settings.morning || (data.settings.morning = {on:true, time:'08:00'}) }
function morningDialog(){
  var m = mornSet(), bg = $('#sheetbg'), s = $('#sheet'), on = m.on;
  s.innerHTML = '<div class="dlg"><h3>🌅 Ранковий план</h3>' +
    '<div class="info">Щоранку одне сповіщення: події, рутина, нагадування, справи і що купити на цей день. Якщо на день нічого немає — сповіщення не прийде.</div>' +
    '<label>Увімкнено</label><div class="daychk"><span data-on="1" class="' + (on ? 'on' : '') + '">Так</span><span data-on="0" class="' + (on ? '' : 'on') + '">Ні</span></div>' +
    '<label>Час</label><input type="time" id="mt" value="' + m.time + '">' +
    '<div class="row"><button class="ok" id="mok">Зберегти</button></div></div>';
  s.querySelectorAll('[data-on]').forEach(function(x){ x.onclick = function(){ on = x.dataset.on === '1'; s.querySelectorAll('[data-on]').forEach(function(y){ y.classList.toggle('on', y === x) }) } });
  bg.onclick = function(e){ if (e.target === bg) bg.classList.remove('show') };
  $('#mok').onclick = function(){ m.on = on; m.time = $('#mt').value || '08:00'; bg.classList.remove('show'); save(); toast(on ? '🌅 План щодня о ' + m.time : 'Ранковий план вимкнено') };
  bg.classList.add('show');
}
function openDrawer(){
  var nOpen = ['shopping','todo','note'].reduce(function(a, k){ return a + data[k].filter(function(i){ return !i.done }).length }, 0);
  var today = new Date().getDay(), nR = routine().filter(function(r){ return r.days.indexOf(today) >= 0 }).length;
  $('#drawer').innerHTML = '<h2>Org</h2>' +
    '<button class="di' + (view === 'lists' ? ' on' : '') + '" data-v="lists"><span class="e">📋</span><span>Мої списки<small>Покупки, справи, нотатки, події · ' + nOpen + ' відкритих</small></span></button>' +
    '<button class="di' + (view === 'routine' ? ' on' : '') + '" data-v="routine"><span class="e">🔁</span><span>Рутина<small>Розклад дня і тижня · сьогодні ' + nR + '</small></span></button>' +
    '<button class="di" data-a="morning"><span class="e">🌅</span><span>Ранковий план<small>' + (mornSet().on ? 'Щодня о ' + mornSet().time + ', якщо є що робити' : 'Вимкнено') + '</small></span></button>' +
    '<button class="di" data-a="ai"><span class="e">✨</span><span>AI-ліміт<small>Залишилось ' + usage().left + ' з ' + usage().limit + ' сьогодні</small></span></button>' +
    '';
  $('#drawer').classList.add('show'); $('#drawerbg').classList.add('show');
}
function closeDrawer(){ $('#drawer').classList.remove('show'); $('#drawerbg').classList.remove('show') }

function render(){
  $('#menu').style.display = 'block';
  if (view === 'routine'){ renderRoutine(); markAI(); return }
  $('#tabs').className = 'tabs';
  var h = '';
  Object.keys(NAMES).forEach(function(k){
    var n = k === 'events' ? events.length : data[k].filter(function(i){ return !i.done }).length;
    h += '<button class="tab' + (k === tab ? ' on' : '') + '" data-k="' + k + '"><span class="e">' + ICONS[k] + '</span>' + NAMES[k] + (n ? '<span class="badge">' + n + '</span>' : '') + '</button>';
  });
  $('#tabs').innerHTML = h;
  $('#title').textContent = NAMES[tab];
  h = '';
  if (tab === 'events'){
    $('#sub').textContent = 'Найближчі 2 тижні · тапни, щоб відкрити календар';
    if (!events.length) h = '<div class="empty">Подій немає<small>Напиши внизу, наприклад «завтра о 10 стоматолог», і натисни ✨</small></div>';
    var last = '';
    events.forEach(function(e, i){
      var dt = new Date(e.start), day = dayLabel(dt);
      if (day !== last){ h += '<div class="day">' + day + '</div>'; last = day }
      h += '<div class="item" data-ev="' + i + '"><div class="time" style="border-color:' + e.color + '">' + (e.allDay ? 'весь день' : hm(dt)) + '</div><div class="txt">' + esc(e.title) + '</div><button class="more" data-evmore="' + i + '">⋯</button></div>';
    });
  } else {
    var list = tab === 'note' ? pageItems(curPage().id) : data[tab];
    var open = list.filter(function(i){ return !i.done }), done = list.filter(function(i){ return i.done });
    if (tab === 'note'){
      var cp = curPage();
      $('#title').textContent = cp.id === 'main' && pages().length === 1 ? 'Нотатки' : cp.emoji + ' ' + cp.name;
      h += '<div class="pagebar"><button id="pgopen">📄 ' + esc(cp.name) + ' ▾</button></div>';
    }
    $('#sub').textContent = tab === 'note' ? (list.length ? list.length + ' ' + plural(list.length, 'нотатка', 'нотатки', 'нотаток') : '') : list.length ? (open.length ? 'Залишилось: ' + open.length : 'Все зроблено 🎉') : '';
    if (!list.length) h += '<div class="empty">Тут поки порожньо<small>Напиши внизу і натисни ＋ або ✨</small></div>';
    if (hasCats() && open.length > 1) h += '<div class="tools"><button id="sortcat">↕︎ Сортувати за категоріями</button></div>';
    if (hasCats()){
      open.forEach(function(it){ h += rowHtml(it) });
      if (done.length){
        h += '<div class="donebox' + (showDone ? ' open' : '') + '"><button class="donehead" id="donetoggle"><span>✓ Виконані · ' + done.length + '</span><span class="ar">›</span></button><div class="donelist">';
        done.slice().sort(function(a, b){ return (b.doneAt || 0) - (a.doneAt || 0) }).forEach(function(it){ h += rowHtml(it) });
        h += '<button class="clear" id="clear">Очистити виконані (' + done.length + ')</button></div></div>';
      }
    } else {
      open.concat(done).forEach(function(it){ h += rowHtml(it) });
    }
    if (done.length && !hasCats()) h += '<button class="clear" id="clear">Очистити виконані (' + done.length + ')</button>';
  }
  $('#main').innerHTML = h;
  $('#plus').style.display = tab === 'events' ? 'none' : '';
  $('#inp').placeholder = tab === 'events' ? 'завтра о 10 стоматолог…' : 'Додати в ' + NAMES[tab].toLowerCase() + '…';
}

function sheet(title, actions, info){
  var bg = $('#sheetbg'), s = $('#sheet');
  s.innerHTML = '<h3>' + esc(title) + '</h3>' + (info ? '<div class="info">' + info + '</div>' : '');
  function close(){ bg.classList.remove('show') }
  actions.forEach(function(a){
    var b = document.createElement('button'); b.textContent = a.label; if (a.cls) b.className = a.cls;
    b.onclick = function(){ close(); a.fn() }; s.appendChild(b);
  });
  var c = document.createElement('button'); c.textContent = 'Скасувати'; c.className = 'cancel'; c.onclick = close; s.appendChild(c);
  bg.onclick = function(e){ if (e.target === bg) close() };
  bg.classList.add('show');
}

function findItem(id){ return data[tab].find(function(i){ return i.id === id }) }

function startEdit(it){
  var row = document.querySelector('.item[data-id="' + it.id + '"]'); if (!row) return;
  var txt = row.querySelector('.txt'); if (txt.querySelector('input')) return;
  txt.innerHTML = '<input class="edit">';
  var i = txt.firstChild; i.value = it.text; i.focus();
  i.onblur = function(){ var v = i.value.trim(); if (v) it.text = v; save(); render() };
  i.onkeydown = function(k){ if (k.key === 'Enter') i.blur() };
}

function itemSheet(it){
  var from = tab;
  var acts = [{label:'✏️  Змінити текст', fn:function(){ startEdit(it) }}];
  if (hasCats(from)) acts.push({label:'🏷  Категорія', fn:function(){ setTimeout(function(){ catSheet(it) }, 260) }});
  if (from === 'note' && pages().length > 1) pages().forEach(function(pg){
    if (pg.id === pageOf(it)) return;
    acts.push({label:'📄  На сторінку ' + pg.emoji + ' ' + pg.name, fn:function(){ if (pg.id === 'main') delete it.page; else it.page = pg.id; save(); render(); toast('Перенесено на «' + pg.name + '»') }});
  });
  if (from === 'todo' || from === 'shopping') acts.push({label:'⏰  ' + (it.remind ? 'Змінити нагадування' : 'Нагадати…'), fn:function(){ setTimeout(function(){ remindDialog(it) }, 260) }});
  Object.keys(NAMES).forEach(function(k){
    if (k === from || k === 'events') return;
    acts.push({label:'➡️  Перенести в ' + ICONS[k] + ' ' + NAMES[k], fn:function(){
      data[from] = data[from].filter(function(x){ return x.id !== it.id });
      data[k].unshift(it);
      save(); render(); toast('Перенесено в ' + NAMES[k]);
    }});
  });
  acts.push({label:'🗑  Видалити', cls:'red', fn:function(){
    removeItem(from, it); save(); render(); toast('Видалено · є в 🕘 Історії');
  }});
  var c = hasCats(from) ? catOf(it, from) : null;
  var info = '🕓 Створено: ' + fmtDate(it.created) +
    (it.done && it.doneAt ? '<br>✓ Виконано: ' + fmtDate(it.doneAt) : '') +
    (c ? '<br>' + c.emoji + ' Категорія: ' + esc(c.name) : '') +
    (it.remind ? '<br>' + remLabel(it) : '') +
    (it.due ? '<br>📌 До: ' + esc(it.due) : '') +
    '<br>' + ICONS[from] + ' Список: ' + NAMES[from];
  sheet(it.text, acts, info);
}

var DAY = 86400000;
function removeItem(from, it){
  data[from] = data[from].filter(function(x){ return x.id !== it.id });
  data.history = data.history || [];
  var h = JSON.parse(JSON.stringify(it)); h.list = from; h.removedAt = Date.now();
  data.history.unshift(h);
}
function ago(t){
  var d = Math.floor((Date.now() - t) / DAY);
  if (d <= 0) return 'сьогодні'; if (d === 1) return 'вчора'; return d + ' дн. тому';
}
function historySheet(){
  var bg = $('#sheetbg'), s = $('#sheet');
  var hist = (data.history || []);
  var h = '<h3>🕘 Історія за 7 днів · тапни «Повернути»</h3><div class="hlist">';
  if (!hist.length) h += '<div class="empty" style="padding:30px">Порожньо</div>';
  hist.forEach(function(x, i){
    h += '<div class="hrow"><div class="t">' + (x.done ? '✓ ' : '') + esc(x.text) + '<small>' + HICONS[x.list] + ' ' + HNAMES[x.list] + ' · ' + ago(x.removedAt) + '</small></div><button data-restore="' + i + '">↩︎ Повернути</button></div>';
  });
  h += '</div>';
  if (hist.length) h += '<button class="red" id="hclear">Очистити історію</button>';
  h += '<button class="cancel" id="hclose">Закрити</button>';
  s.innerHTML = h;
  function close(){ bg.classList.remove('show') }
  $('#hclose').onclick = close;
  bg.onclick = function(e){ if (e.target === bg) close() };
  if ($('#hclear')) $('#hclear').onclick = function(){ data.history = []; save(); close() };
  s.querySelectorAll('[data-restore]').forEach(function(b){
    b.onclick = function(){
      var x = data.history.splice(+b.dataset.restore, 1)[0];
      var list = x.list; delete x.list; delete x.removedAt;
      if (list === 'routine') routine().push(x); else { x.done = false; data[list].unshift(x) }
      save(); render(); historySheet(); toast('Повернуто в ' + HNAMES[list]);
    };
  });
  bg.classList.add('show');
}
$('#hist').onclick = historySheet;
$('#menu').onclick = openDrawer;
$('#drawerbg').onclick = closeDrawer;
$('#drawer').onclick = function(e){
  var b = e.target.closest('.di'); if (!b) return;
  if (b.dataset.v) setView(b.dataset.v);
  else if (b.dataset.a === 'hist'){ closeDrawer(); setTimeout(historySheet, 250) }
  else if (b.dataset.a === 'ai'){ closeDrawer(); setTimeout(function(){ aiInfo(false) }, 250) }
  else if (b.dataset.a === 'morning'){ closeDrawer(); setTimeout(morningDialog, 250) }
};
// свайп від лівого краю відкриває меню, свайп вліво по меню — закриває
(function(){
  var ex = 0, ey = 0, on = false;
  $('#edge').addEventListener('touchstart', function(e){ ex = e.touches[0].clientX; ey = e.touches[0].clientY; on = true }, {passive:true});
  $('#edge').addEventListener('touchmove', function(e){
    if (!on) return; e.preventDefault();
    if (e.touches[0].clientX - ex > 30 && Math.abs(e.touches[0].clientY - ey) < 60){ on = false; openDrawer() }
  }, {passive:false});
  $('#edge').addEventListener('touchend', function(){ on = false });
  var dx0 = 0;
  $('#drawer').addEventListener('touchstart', function(e){ dx0 = e.touches[0].clientX }, {passive:true});
  $('#drawer').addEventListener('touchend', function(e){ if (dx0 - e.changedTouches[0].clientX > 60) closeDrawer() });
})();
$('#aipill').onclick = function(){ aiInfo(false) };

// ---------- Жести ----------
// Свайп вправо = виконано (у нотатках = видалити), вліво = видалити.
// Затиснути на пів секунди = підняти і перетягнути вгору/вниз.
var sx = 0, sy = 0, dx = 0, swEl = null, swiping = false, justSwiped = false;
var holdT = null, dragging = false, dragEl = null, scrollT = null, lastY = 0;
function endHold(){ clearTimeout(holdT); holdT = null }
$('#main').addEventListener('touchstart', function(e){
  var el = e.target.closest('.sw'); if (!el || e.target.tagName === 'INPUT') return;
  swEl = el; sx = e.touches[0].clientX; sy = e.touches[0].clientY; dx = 0; swiping = false;
  endHold();
  if (!el.dataset.done && view !== 'routine') holdT = setTimeout(function(){
    holdT = null; dragging = true; dragEl = el; lastY = sy;
    el.classList.add('lift');
    if (navigator.vibrate) navigator.vibrate(10);
  }, 450);
}, {passive:true});
function dragMove(y){
  lastY = y;
  var sibs = [].slice.call(document.querySelectorAll('#main .sw:not([data-done])'));
  for (var i = 0; i < sibs.length; i++){
    var o = sibs[i]; if (o === dragEl) continue;
    var r = o.getBoundingClientRect(), mid = r.top + r.height / 2;
    var idxO = sibs.indexOf(o), idxD = sibs.indexOf(dragEl);
    if (idxO < idxD && y < mid){ o.parentNode.insertBefore(dragEl, o); break }
    if (idxO > idxD && y > mid){ o.parentNode.insertBefore(dragEl, o.nextSibling); break }
  }
}
function autoScroll(){
  clearInterval(scrollT);
  scrollT = setInterval(function(){
    if (!dragging){ clearInterval(scrollT); return }
    var mr = $('#main').getBoundingClientRect();
    var v = lastY < mr.top + 60 ? -8 : lastY > mr.bottom - 60 ? 8 : 0;
    if (v){ $('#main').scrollTop += v; dragMove(lastY) }
  }, 16);
}
$('#main').addEventListener('touchmove', function(e){
  var x = e.touches[0].clientX, y = e.touches[0].clientY;
  if (dragging){ e.preventDefault(); dragMove(y); if (!scrollT) autoScroll(); return }
  if (!swEl) return;
  var mx = x - sx, my = y - sy;
  if (holdT && (Math.abs(mx) > 8 || Math.abs(my) > 8)) endHold();
  if (!swiping){
    if (Math.abs(mx) > 12 && Math.abs(mx) > Math.abs(my) * 1.3){ swiping = true; swEl.classList.add('drag') }
    else if (Math.abs(my) > 12){ swEl = null; return }
    else return;
  }
  e.preventDefault();
  dx = mx;
  swEl.querySelector('.bg.l').style.display = dx > 0 ? 'flex' : 'none';
  swEl.querySelector('.bg.r').style.display = dx < 0 ? 'flex' : 'none';
  swEl.querySelector('.item').style.transform = 'translateX(' + dx + 'px)';
}, {passive:false});
function finishDrag(){
  dragging = false; clearInterval(scrollT); scrollT = null;
  if (dragEl) dragEl.classList.remove('lift');
  dragEl = null;
  justSwiped = true; setTimeout(function(){ justSwiped = false }, 350);
  var ids = [].slice.call(document.querySelectorAll('#main .sw:not([data-done])')).map(function(x){ return x.dataset.sw });
  var map = {}; data[tab].forEach(function(i){ map[i.id] = i });
  var shown = {}; ids.forEach(function(id){ shown[id] = 1 });
  data[tab] = ids.map(function(id){ return map[id] }).filter(Boolean).concat(data[tab].filter(function(i){ return i.done || !shown[i.id] }));
  save(); render();
}
$('#main').addEventListener('touchend', function(){
  endHold();
  if (dragging){ finishDrag(); swEl = null; return }
  if (!swEl) return;
  var el = swEl; swEl = null;
  if (!swiping) return;
  justSwiped = true; setTimeout(function(){ justSwiped = false }, 350);
  el.classList.remove('drag');
  var row = el.querySelector('.item');
  if (view === 'routine'){
    var ro = routine().find(function(x){ return x.id === el.dataset.rt });
    if (ro && Math.abs(dx) > 90){ row.style.transform = 'translateX(' + (dx > 0 ? '' : '-') + '100%)'; setTimeout(function(){ removeRoutine(ro) }, 250) }
    else row.style.transform = '';
    return;
  }
  var it = findItem(el.dataset.sw);
  var del = it && (dx < -90 || (tab === 'note' && dx > 90));
  if (del){
    row.style.transform = 'translateX(' + (dx > 0 ? '' : '-') + '100%)';
    el.style.maxHeight = el.offsetHeight + 'px';
    setTimeout(function(){ el.classList.add('out') }, 150);
    setTimeout(function(){ removeItem(tab, it); save(); render(); toast('Видалено · є в 🕘 Історії') }, 400);
  } else if (it && dx > 90){
    row.style.transform = '';
    toggleDone(it);
  } else {
    row.style.transform = '';
  }
});
$('#main').addEventListener('touchcancel', function(){ endHold(); if (dragging) finishDrag(); swEl = null });
$('#main').addEventListener('contextmenu', function(e){ e.preventDefault() });

function openCal(ev){ send({type:'openCal', start:ev.start}) }

$('#tabs').onclick = function(e){
  var dy = e.target.closest('[data-day]');
  if (dy){ rDay = +dy.dataset.day; render(); return }
  var b = e.target.closest('.tab'); if (!b) return;
  var now = Date.now();
  if (b.dataset.k === 'note' && lastNoteTap && now - lastNoteTap < 380){ lastNoteTap = 0; pagesSheet(); return }
  lastNoteTap = b.dataset.k === 'note' ? now : 0;
  if (noteHeld){ noteHeld = false; return }
  tab = b.dataset.k; save(); render(); $('#main').scrollTop = 0;
};
var lastNoteTap = 0, noteHeld = false, noteHoldT = null;
$('#tabs').addEventListener('touchstart', function(e){
  var b = e.target.closest('.tab[data-k="note"]'); if (!b) return;
  noteHoldT = setTimeout(function(){ noteHeld = true; lastNoteTap = 0; pagesSheet() }, 500);
}, {passive:true});
['touchend','touchmove','touchcancel'].forEach(function(ev){ $('#tabs').addEventListener(ev, function(){ clearTimeout(noteHoldT) }, {passive:true}) });
$('#main').onclick = function(e){
  if (justSwiped) return;
  if (view === 'routine'){
    var rr = e.target.closest('[data-rid]'); if (!rr) return;
    var ro = routine().find(function(x){ return x.id === rr.dataset.rid }); if (ro) routineDialog(ro);
    return;
  }
  if (e.target.closest('#pgopen')){ pagesSheet(); return }
  if (e.target.closest('#donetoggle')){ showDone = !showDone; e.target.closest('.donebox').classList.toggle('open', showDone); return }
  if (e.target.id === 'sortcat'){ sortByCat(); save(); render(); toast('Відсортовано за категоріями'); return }
  if (e.target.id === 'clear'){ data[tab].filter(function(i){ return i.done }).forEach(function(i){ removeItem(tab, i) }); save(); render(); toast('Перенесено в 🕘 Історію'); return }
  var more = e.target.closest('[data-evmore]');
  if (more){
    var ev = events[+more.dataset.evmore];
    sheet(ev.title, [
      {label:'📆  Відкрити в календарі', fn:function(){ openCal(ev) }},
      {label:'🗑  Видалити подію', cls:'red', fn:function(){ send({type:'delEvent', id:ev.id}) }}
    ]);
    return;
  }
  var evRow = e.target.closest('[data-ev]');
  if (evRow){ openCal(events[+evRow.dataset.ev]); return }
  var row = e.target.closest('.item[data-id]'); if (!row) return;
  var it = findItem(row.dataset.id); if (!it) return;
  var a = e.target.closest('[data-act]'); a = a ? a.dataset.act : 'edit';
  if (a === 'chk') toggleDone(it)
  else if (a === 'cat') catSheet(it);
  else if (a === 'rem') remindDialog(it);
  else if (a === 'more') itemSheet(it);
  else startEdit(it);
};
function addDirect(){
  if (view === 'routine'){ var t0 = $('#inp').value.trim(); $('#inp').value = ''; $('#inp').blur(); routineDialog(null); if (t0) setTimeout(function(){ $('#rtx').value = t0 }, 20); return }
  var v = $('#inp').value.trim(); if (!v){ $('#inp').focus(); return }
  var ni = {id:uid(), text:v, done:false, created:Date.now()};
  if (tab === 'note' && curPage().id !== 'main') ni.page = curPage().id;
  data[tab].unshift(ni);
  $('#inp').value = ''; save(); render(); $('#main').scrollTop = 0; $('#inp').focus();
}
function addAI(){
  var v = $('#inp').value.trim(); if (!v){ $('#inp').focus(); return }
  if (aiLimit && aiLimit.until > Date.now()){ showLimit(aiLimit, v); return }
  $('#inp').value = ''; busy(true); send({type:'ai', text:v, view:view, page: tab === 'note' ? curPage().id : null});
}
$('#plus').onclick = addDirect;
$('#ai').onclick = addAI;
$('#inp').onkeydown = function(k){ if (k.key === 'Enter'){ k.preventDefault(); if (tab === 'events') addAI(); else addDirect() } };
var aiLimit = (data.settings && data.settings.aiLimit && data.settings.aiLimit.until > Date.now()) ? data.settings.aiLimit : null;
function fmtWhen(t){
  var d = new Date(t), now = new Date(), tom = new Date(now.getTime() + 86400000);
  var day = d.toDateString() === now.toDateString() ? 'сьогодні' : d.toDateString() === tom.toDateString() ? 'завтра' : d.toLocaleDateString('uk-UA', {day:'numeric', month:'long'});
  return day + ' о ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
}
function left(t){
  var m = Math.max(0, Math.round((t - Date.now()) / 60000));
  if (m < 1) return 'менше хвилини'; if (m < 60) return m + ' хв';
  return Math.floor(m / 60) + ' год ' + (m % 60) + ' хв';
}
function pacDay(){ try { return new Intl.DateTimeFormat('en-CA', {timeZone:'America/Los_Angeles', year:'numeric', month:'2-digit', day:'2-digit'}).format(new Date()) } catch(e){ return '' } }
function nextReset(){
  try {
    var p = new Intl.DateTimeFormat('en-US', {timeZone:'America/Los_Angeles', hour:'numeric', minute:'numeric', second:'numeric', hour12:false}).formatToParts(new Date());
    var g = function(t){ var x = p.find(function(q){ return q.type === t }); return x ? +x.value : 0 };
    return Date.now() + (86400 - ((g('hour') % 24) * 3600 + g('minute') * 60 + g('second'))) * 1000;
  } catch(e){ return Date.now() + 10 * 3600e3 }
}
function usage(){
  var st = data.settings || {}, lim = st.aiDailyLimit || 500;
  var c = st.aiUse && st.aiUse.day === pacDay() ? st.aiUse.count : 0;
  return {count:c, limit:lim, left:Math.max(0, lim - c)};
}
var warnedAt = 0;
function markAI(){
  $('#ai').classList.toggle('aioff', !!(aiLimit && aiLimit.until > Date.now()));
  var u = usage(), pill = $('#aipill'), r = u.count / u.limit;
  pill.className = r >= 0.9 ? 'bad' : r >= 0.7 ? 'warn' : '';
  pill.textContent = '✨ AI: залишилось ' + u.left + ' з ' + u.limit + ' на сьогодні ›';
}
function checkLow(){
  var u = usage(), r = u.count / u.limit;
  var lvl = r >= 0.95 ? 2 : r >= 0.8 ? 1 : 0;
  if (lvl > warnedAt){ warnedAt = lvl; aiInfo(true) }
}
function aiInfo(warn){
  var u = usage(), bg = $('#sheetbg'), s = $('#sheet');
  s.innerHTML = '<div class="dlg"><h3>' + (warn ? '⚠️ AI-запити на сьогодні закінчуються' : '✨ AI-запити сьогодні') + '</h3>' +
    '<div class="info" style="font-size:16px;color:var(--text)">Використано <b>' + u.count + '</b> з ' + u.limit + ' · залишилось <b>' + u.left + '</b><br>' +
    'Скинеться: ' + fmtWhen(nextReset()) + ' (через ' + left(nextReset()) + ')<br><br>' +
    '<span style="color:var(--sub)">Коли закінчиться — все, крім ✨, працює як завжди: ＋, галочки, свайпи, нагадування. Гроші не спишуться.<br>Точний ліміт свого ключа видно на aistudio.google.com/rate-limit — впиши його нижче.</span></div>' +
    '<label>Мій денний ліміт</label><input type="number" id="alim" value="' + u.limit + '" inputmode="numeric">' +
    '<div class="row"><button class="ok" id="aok">Зрозуміло</button></div></div>';
  function close(){ bg.classList.remove('show') }
  bg.onclick = function(e){ if (e.target === bg) close() };
  $('#aok').onclick = function(){
    var v = parseInt($('#alim').value, 10);
    if (v > 0 && v !== u.limit){ data.settings.aiDailyLimit = v; save(); }
    close(); markAI();

// ---------- Клавіатура: поле вводу завжди одразу над клавіатурою ----------
(function(){
  var vv = window.visualViewport, app = $('#app');
  function fit(){
    if (!vv) return;
    app.style.height = vv.height + 'px';
    app.style.top = vv.offsetTop + 'px';
    app.classList.toggle('kb', window.innerHeight - vv.height > 120);
    if (window.scrollY) window.scrollTo(0, 0);
  }
  if (vv){ vv.addEventListener('resize', fit); vv.addEventListener('scroll', fit) }
  window.addEventListener('scroll', function(){ if (window.scrollY) window.scrollTo(0, 0) });
  $('#inp').addEventListener('focus', function(){ setTimeout(fit, 50); setTimeout(fit, 350) });
  $('#inp').addEventListener('blur', function(){ setTimeout(fit, 50); setTimeout(fit, 350) });
  fit();
})();
  };
  bg.classList.add('show');
}
function showLimit(l, text){
  aiLimit = l; markAI();

// ---------- Клавіатура: поле вводу завжди одразу над клавіатурою ----------
(function(){
  var vv = window.visualViewport, app = $('#app');
  function fit(){
    if (!vv) return;
    app.style.height = vv.height + 'px';
    app.style.top = vv.offsetTop + 'px';
    app.classList.toggle('kb', window.innerHeight - vv.height > 120);
    if (window.scrollY) window.scrollTo(0, 0);
  }
  if (vv){ vv.addEventListener('resize', fit); vv.addEventListener('scroll', fit) }
  window.addEventListener('scroll', function(){ if (window.scrollY) window.scrollTo(0, 0) });
  $('#inp').addEventListener('focus', function(){ setTimeout(fit, 50); setTimeout(fit, 350) });
  $('#inp').addEventListener('blur', function(){ setTimeout(fit, 50); setTimeout(fit, 350) });
  fit();
})();
  var target = tab === 'events' ? 'todo' : tab;
  var o = $('#limit');
  o.innerHTML = '<div class="big">' + (l.daily ? '🪫' : '⏳') + '</div>' +
    '<h2>' + (l.daily ? 'Ліміт AI на сьогодні вичерпано' : 'AI просить трохи зачекати') + '</h2>' +
    '<div class="when">Знову запрацює ' + fmtWhen(l.until) + '<br><small style="color:var(--sub);font-weight:500">через ' + left(l.until) + '</small></div>' +
    '<div class="box"><b>Що сталося</b>' + (l.daily
      ? 'Безкоштовний ключ Gemini має денну кількість запитів, і вона закінчилась. Ліміт скидається щодня опівночі за каліфорнійським часом — у Фінляндії це близько 10:00 ранку.'
      : 'Було забагато запитів за одну хвилину. Це короткий ліміт, він скинеться сам за хвилину.') + '</div>' +
    '<div class="box"><b>Що працює і зараз</b>Усе, крім ✨: додавання через ＋, галочки, свайпи, перетягування, категорії вручну, нагадування, віджети. Твої дані нікуди не діваються.</div>' +
    '<div class="box"><b>Гроші</b>Картка до ключа не прив’язана, тому нічого не спишеться — AI просто чекає.</div>' +
    '<div class="act">' + (text ? '<button class="p" id="lsave">➕ Записати без AI в «' + NAMES[target] + '»</button>' : '') +
    '<button class="s" id="lok">Зрозуміло</button></div>';
  if ($('#lsave')) $('#lsave').onclick = function(){
    data[target].unshift({id:uid(), text:text, done:false, created:Date.now()});
    $('#inp').value = ''; tab = target; save(); render(); o.classList.remove('show'); toast('Записано без AI');
  };
  $('#lok').onclick = function(){ o.classList.remove('show'); if (text && !$('#inp').value) $('#inp').value = text };
  o.classList.add('show');
}
function onUpdate(o){
  if (o.data) data = o.data;
  if (o.events) events = o.events;
  busy(false); render();
  markAI();

// ---------- Клавіатура: поле вводу завжди одразу над клавіатурою ----------
(function(){
  var vv = window.visualViewport, app = $('#app');
  function fit(){
    if (!vv) return;
    app.style.height = vv.height + 'px';
    app.style.top = vv.offsetTop + 'px';
    app.classList.toggle('kb', window.innerHeight - vv.height > 120);
    if (window.scrollY) window.scrollTo(0, 0);
  }
  if (vv){ vv.addEventListener('resize', fit); vv.addEventListener('scroll', fit) }
  window.addEventListener('scroll', function(){ if (window.scrollY) window.scrollTo(0, 0) });
  $('#inp').addEventListener('focus', function(){ setTimeout(fit, 50); setTimeout(fit, 350) });
  $('#inp').addEventListener('blur', function(){ setTimeout(fit, 50); setTimeout(fit, 350) });
  fit();
})();
  if (o.limit) showLimit(o.limit, o.text);
  else {
    if (o.toast){ toast(o.toast, o.error); if (o.error && o.text && !$('#inp').value) $('#inp').value = o.text }
    checkLow();
  }
}
markAI();

// ---------- Клавіатура: поле вводу завжди одразу над клавіатурою ----------
(function(){
  var vv = window.visualViewport, app = $('#app');
  function fit(){
    if (!vv) return;
    app.style.height = vv.height + 'px';
    app.style.top = vv.offsetTop + 'px';
    app.classList.toggle('kb', window.innerHeight - vv.height > 120);
    if (window.scrollY) window.scrollTo(0, 0);
  }
  if (vv){ vv.addEventListener('resize', fit); vv.addEventListener('scroll', fit) }
  window.addEventListener('scroll', function(){ if (window.scrollY) window.scrollTo(0, 0) });
  $('#inp').addEventListener('focus', function(){ setTimeout(fit, 50); setTimeout(fit, 350) });
  $('#inp').addEventListener('blur', function(){ setTimeout(fit, 50); setTimeout(fit, 350) });
  fit();
})();
render();
</script></body></html>`
