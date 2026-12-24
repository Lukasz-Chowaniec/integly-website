import { channelLabel, formatAmount, formatTime, today } from '../src/scripts/demo-data.ts'

const escapeHtml = (text: string) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('\u00a0', '&nbsp;')

/** Cztery najnowsze zamówienia pierwszej sceny. Ten sam zapis tworzy potem scena, więc start skryptów niczego nie przestawia. */
export function firstOrders(): string {
  return today.slice(-4).reverse().map((order) =>
    `<li><div class="order"><time>${escapeHtml(formatTime(order))}</time><div><b>${escapeHtml(order.company)}</b><small>${escapeHtml(channelLabel(order.channel))}</small></div><span class="amount">${escapeHtml(formatAmount(order.amount))}</span></div></li>`,
  ).join('')
}
