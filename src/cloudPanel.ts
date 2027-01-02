import { N } from './cloud.ts'
import { L, X } from './data.ts'
import { btn, chip, coin, hint, row, svg } from './ui.ts'
import type { State } from './game.ts'
import type { Panels } from './panels.ts'

function summary(title: string, s: State) {
  return (
    '<article class="saveFile"><b>' +
    title +
    '</b>' +
    row(
      X.week + s.day + L.day,
      coin(s.coins),
      chip(N.tables + ' ' + s.totals.served),
      L.menu + ' ×' + s.menu.length,
    ) +
    '</article>'
  )
}
export function cloudPanel(ui: Panels) {
  const c = ui.cloud
  const remember =
    '<div class="rememberBox"><label><input id="rememberLogin" type="checkbox" autocomplete="off" ' +
    (c.remembered ? 'checked ' : '') +
    'aria-describedby="rememberInfo">' +
    N.remember +
    '</label>' +
    '<div id="rememberInfo">' +
    (c.remembered ? hint(N.remembered) : hint(N.rememberInfo) + hint(N.startupInfo)) +
    '</div></div>'
  let body = ''
  if (!c.connected) {
    if (c.message) body += '<p class="warning" role="alert">' + c.message + '</p>'
    body +=
      '<label>' +
      N.account +
      '<input id="account" type="email" inputmode="email" autocomplete="off" autocapitalize="off" maxlength="254" spellcheck="false"></label>'
    body +=
      '<label>' +
      N.password +
      '<input id="appPassword" type="password" autocomplete="off" maxlength="256"></label>'
    body +=
      hint(N.explain) +
      '<a target="_blank" rel="noreferrer noopener" href="https://help.jianguoyun.com/?p=2064">' +
      N.guide +
      ' ↗</a>' +
      remember
    body += btn('cloudConnect', N.read, 'primary block') + hint(N.privacy)
  } else {
    body += summary(N.local, ui.s) + (c.remote ? summary(N.remote, c.remote) : '')
    if (c.last) body += hint(N.last + ' ' + new Date(c.last).toLocaleTimeString('zh-CN'))
    const status =
      !c.busy && c.synchronized && !c.matches(ui.s) ? (c.auto ? N.scheduled : N.pending) : c.message
    body += '<p class="syncStatus" role="status">' + status + '</p>'
    if (!c.busy) {
      if (c.confirm) {
        const up = c.confirm === 'write'
        body +=
          hint(up ? (c.remote ? N.askUp : N.empty) : N.askDown + N.confirmHold) +
          row(btn('export', L.exportSave), btn('cloudCancel', L.cancel, 'green')) +
          btn(
            'cloudCommit',
            up ? (c.remote ? N.confirmUpload : N.confirmFirst) : N.confirmDownload,
            'primary block',
          )
      } else {
        if (c.checked && !c.synchronized && c.message !== N.both) body += hint(N.firstChoice)
        if (c.checked)
          body += row(
            btn('cloudUpload', N.upload, 'primary'),
            c.remote ? btn('cloudDownload', N.download) : '',
          )
        if (c.checked || c.remembered) body += remember
        if (c.synchronized)
          body +=
            row(btn('cloudAuto', N.auto + ' · ' + (c.auto ? L.on : L.off), c.auto ? 'green' : '')) +
            hint(N.autoHelp)
        body +=
          hint(N.advice) + row(btn('cloudRefresh', svg('RotateCcw') + N.refresh), btn('export', L.exportSave))
      }
    }
    body += btn('cloudDisconnect', N.disconnect, 'dangerLink block', c.busy)
  }
  body += hint(N.file + ' · Huoguo2D/save.json')
  return ui.frame(N.title, body, 'cloud compact', 'settings:2')
}
