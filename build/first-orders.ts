import { channelLabel, formatAmount, formatTime, today } from '../src/scripts/demo-data.ts'
import { escapeHtml } from './html.ts'

const html = (text: string) => escapeHtml(text).replaceAll('\u00a0', '&nbsp;')

/** Cztery najnowsze zamówienia pierwszej sceny. Ten sam zapis tworzy potem scena, więc start skryptów niczego nie przestawia. */
export function firstOrders(): string {
  return today.slice(-4).reverse().map((order) =>
    `<li><div class="order"><time>${html(formatTime(order))}</time><div><b>${html(order.company)}</b><small>${html(channelLabel(order.channel))}</small></div><span class="amount">${html(formatAmount(order.amount))}</span></div></li>`,
  ).join('')
}
