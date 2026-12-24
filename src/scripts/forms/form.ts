import { createElement } from '../create-element'
import { EASING, reducedMotion } from '../motion'
import { formatNumber } from '../polish'
import { buildMessage, sendMessage, type Failure, type FieldValue, type Outcome, type Saved } from './client'
import { correctionsText, failureText, formatSentAt } from './messages'
import { clean, HAS_BETA, MESSAGE_LIMIT, reasonFor, type Topic } from './rules'

/*
  Karta z formularzem: sprawdzanie pól, wysyłka i jej wynik. Obsługuje każdą sekcję z data-view, czyli zgłoszenie do testów i kontakt.

  data-view      form, failure albo receipt
  data-sending   trwa wysyłka
*/

type View = 'form' | 'failure' | 'receipt'
type Control = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement

function find<T extends Element = HTMLElement>(root: ParentNode, selector: string): T {
  const element = root.querySelector<T>(selector)
  if (!element) throw new Error(`Brak elementu ${selector}`)
  return element
}

/** Bez HTTPS przeglądarka nie ma randomUUID, a serwer przyjmuje tylko UUID. */
function createAttemptId(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  return '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, (c) => (Number(c) ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (Number(c) / 4)))).toString(16))
}

/** Uruchamia formularze, które są na stronie: zgłoszenie do testów i kontakt. */
export function startForms(): void {
  const wide = window.matchMedia('(min-width: 1000px)')
  const touch = window.matchMedia('(pointer: coarse)')
  const hasMotion = () => !reducedMotion.matches
  const header = find(document, '.header')
  let printedSection: HTMLElement | null = null // sekcja, której przycisk „Wydrukuj” wybrano; bez niego drukują się wszystkie potwierdzenia

  function startForm(section: HTMLElement): void {
    const card = find<HTMLFormElement>(section, '.card')
    const fields = card.elements
    const body = card.parentElement as HTMLElement
    const topic = card.dataset.topic as Topic
    const submitButton = find<HTMLButtonElement>(card, '.submit')
    const submitTexts = submitButton.querySelectorAll('[data-text]')
    const firstSubmitText = submitTexts[0].textContent
    const errorSummary = find(card, '.errors')
    const receipt = find(section, '.receipt')
    const announcement = find(section, '[data-announcement]')
    const errorElements: Record<string, HTMLElement> = {} // kolejność jak na karcie
    for (const element of card.querySelectorAll<HTMLElement>('.error')) errorElements[element.id.split('-')[1]] = element
    let toCorrect: string[] = []
    // Ten sam przy ponowieniu, więc serwer nie zapisze zgłoszenia dwa razy. Nie leży w polu karty, bo po „wstecz” albo odświeżeniu przeglądarka
    // przywróciłaby w nim identyfikator poprzedniej wiadomości, a wtedy nowa zastąpiłaby tamtą.
    const attemptId = createAttemptId()

    /* ---------- sprawdzanie: przy wysyłce, a po nieudanej próbie także po każdej poprawce ---------- */
    const field = (name: string) => fields.namedItem(name) as Control | RadioNodeList
    const control = (name: string) => field(name) as Control
    const options = (name: string) => Array.from(field(name) as RadioNodeList) as HTMLInputElement[]
    /** Wartość do sprawdzenia i wysyłki. Lista jest tylko przy polach wielokrotnego wyboru; jeden wybór z kilku to zwykły tekst. */
    function valueOf(name: string): string | string[] {
      if (!(field(name) instanceof RadioNodeList)) return clean(name, control(name).value)
      const chosen = options(name).filter((option) => option.checked).map((option) => option.value)
      return options(name)[0].type === 'radio' ? (chosen[0] ?? '') : chosen
    }
    function errorOf(name: string): string {
      const target = field(name)
      if (target instanceof RadioNodeList) return reasonFor(name, valueOf(name), true)
      return target.disabled ? '' : reasonFor(name, valueOf(name), target.required)
    }
    function setError(name: string, text: string): void {
      const element = errorElements[name]
      element.textContent = text
      if (text) element.classList.add('was-shown')
      const target = find(card, `[aria-describedby~="${element.id}"]`)
      // grupa pól wyboru nie przyjmuje aria-invalid, więc dostają je same pola
      for (const input of target.matches('[role=group]') ? target.querySelectorAll('input') : [target]) {
        if (text) input.setAttribute('aria-invalid', 'true')
        else input.removeAttribute('aria-invalid')
      }
    }
    function check(name: string): string {
      const text = errorOf(name)
      setError(name, text)
      return text
    }
    const labelOf = (cell: Element): string => {
      const label = find(cell, 'label, .caption')
      return label.dataset.label || (label.firstChild?.textContent ?? '').trim()
    }
    /** Lista na górze karty. Poprawione pola zostają na niej przekreślone, więc nic nie przesuwa się w trakcie pisania. */
    function summarizeErrors(): void {
      const count = toCorrect.filter((name) => errorElements[name].textContent).length
      const text = correctionsText(count)
      errorSummary.hidden = !toCorrect.length
      errorSummary.classList.toggle('is-complete', !count)
      errorSummary.setAttribute('role', 'group')
      errorSummary.setAttribute('aria-label', text)
      find(errorSummary, '.errors__count').textContent = text
      find(errorSummary, '.errors__list').replaceChildren(...toCorrect.map((name) => {
        const element = errorElements[name]
        const item = createElement('li')
        const link = createElement('a', '', labelOf(element.parentElement as HTMLElement))
        link.href = `#${element.id.replace('-error', '')}`
        item.classList.toggle('is-corrected', !element.textContent)
        item.append(link)
        return item
      }))
    }
    /** Ustawia błędy całej karty; findError oddaje zdanie dla pola albo pusty tekst. */
    function checkAll(findError: (name: string) => string): boolean {
      for (const element of Object.values(errorElements)) element.classList.remove('was-shown')
      toCorrect = Object.keys(errorElements).filter((name) => {
        const text = findError(name)
        setError(name, text)
        return text
      })
      summarizeErrors()
      return !toCorrect.length
    }
    function goToErrors(): void {
      errorSummary.focus({ preventScroll: true })
      // na komputerze karta wraca na wysokość nagłówka sekcji, na telefonie pod nagłówek strony
      ;(wide.matches ? section : errorSummary).scrollIntoView({ block: 'start', behavior: hasMotion() ? 'smooth' : 'auto' })
    }

    /* ---------- widoki ---------- */
    function setSubmitText(text: string): void {
      for (const element of submitTexts) element.textContent = text
    }
    function showView(view: View): void {
      if (section.dataset.view === 'form') body.style.setProperty('--form-height', `${body.getBoundingClientRect().height}px`) // sekcja zachowuje wysokość formularza: na komputerze zawsze, w kontakcie także na telefonie
      section.dataset.view = view
    }
    function setSending(sending: boolean): void {
      section.toggleAttribute('data-sending', sending)
      card.setAttribute('aria-busy', String(sending))
      submitButton.setAttribute('aria-disabled', String(sending))
      find(card, '.card__fields').inert = sending
    }
    /** Formularz i zdanie o awarii to jedna biała karta: zwija się albo rozwija do nowej wysokości. */
    function changeCard(view: View): void {
      const before = card.getBoundingClientRect(), white = '0 0 0 100vmax #fff'
      showView(view)
      if (view === 'form') fitMessage(messageInput) // szerokość okna mogła się zmienić, gdy pola były schowane
      // na telefonie karta zwija się od góry, a przycisk zostaje pod palcem, chyba że zdanie o awarii schowałoby się wtedy pod nagłówkiem strony
      if (view === 'failure' && !wide.matches) {
        const underHeader = find(card, '.failure').getBoundingClientRect().top - header.getBoundingClientRect().bottom
        window.scrollBy({ top: Math.min(card.getBoundingClientRect().bottom - before.bottom, underHeader), behavior: 'instant' })
      }
      const after = card.getBoundingClientRect()
      if (hasMotion() && after.height !== before.height) {
        card.animate([{ clipPath: `inset(${before.top - after.top}px 0 ${after.bottom - before.bottom}px)`, boxShadow: white }, { clipPath: 'inset(0)', boxShadow: white }], { duration: 600, easing: EASING })
      }
    }
    function showFailure(failure: Failure): void {
      const { title, reason } = failureText(topic, failure, new Date()), content = find(card, '.failure__content')
      find(content, 'h3').textContent = title
      find(content, '[data-reason]').textContent = reason && `${reason} `
      control('fax').value = '' // pułapkę mogła wypełnić przeglądarka; osoba jej nie widzi, więc sama jej nie wyczyści
      setSending(false)
      setSubmitText('Wyślij ponownie')
      changeCard('failure')
      announcement.textContent = (content.textContent ?? '').replace(/\s+/g, ' ').trim()
    }
    /** Serwer wskazał pola, których strona nie zatrzymała: karta wraca do pól z jego powodami, tak jak po własnym sprawdzeniu. */
    function showInvalid(reasons: Record<string, string>): void {
      setSending(false)
      setSubmitText(firstSubmitText)
      announcement.textContent = ''
      if (section.dataset.view !== 'form') changeCard('form')
      // branżę wpisaną przy „Inna” serwer zna jako industry, a gość wpisał ją w polu obok
      const other = isOtherIndustry()
      checkAll((name) => (name === 'otherIndustry' ? (other && reasons.industry) || '' : name === 'industry' && other ? '' : reasons[name] ?? ''))
      goToErrors()
    }
    /** Kopia zapisanych danych do potwierdzenia i wydruku: podpis pola i to, co oddał serwer. Dwie kolumny, a pole bez pary i wiadomość na całą szerokość. */
    function fillReceipt(saved: Record<string, FieldValue>): void {
      const rows: HTMLElement[] = []
      for (const label of card.querySelectorAll('.cell > :is(label, .caption)')) {
        const cell = label.parentElement as HTMLElement, target = find<Control>(cell, 'input, select, textarea'), value = saved[target.name]
        // wybór pokazuje się napisem z karty; wartość, której na niej nie ma, zostaje taka, jaką oddał serwer
        const text = (Array.isArray(value) ? value : [value ?? '']).map((item) => optionText(target.name, item)).join(', ')
        if (!text) continue
        const row = createElement('div')
        row.append(createElement('dt', '', labelOf(cell)), createElement('dd', '', text))
        if (target instanceof HTMLTextAreaElement) row.className = 'is-wide'
        rows.push(row)
      }
      let column = 0
      rows.forEach((row, i) => {
        if (!column && (!rows[i + 1] || rows[i + 1].className)) row.className = 'is-wide'
        column = row.className ? 0 : 1 - column
      })
      find(receipt, '[data-copy]').replaceChildren(...rows)
    }
    function optionText(name: string, value: string): string {
      const option = field(name) instanceof RadioNodeList && options(name).find((item) => item.value === value)
      return (option && option.nextElementSibling?.textContent) || value
    }
    /** Zieleń, która podniosła się w przycisku, zalewa kartę. Numer leży już na swoim miejscu i tylko się odsłania. */
    function showReceipt({ number, sentAt, fields: saved }: Saved): void {
      const title = find(receipt, 'h3'), content = title.parentElement as HTMLElement
      find(section, '[data-number]').textContent = number
      find(section, '[data-time]').textContent = formatSentAt(sentAt)
      fillReceipt(saved)
      announcement.textContent = `${find(receipt, '.receipt__caption').firstElementChild?.textContent} ${number}`
      const stickyTop = () => parseFloat(getComputedStyle(content).top)
      function finish(): void {
        const y = Math.max(stickyTop(), body.getBoundingClientRect().top) // tu treść stoi w oknie i tu ma zostać po zwinięciu formularza
        section.classList.remove('is-flooding')
        setSending(false)
        showView('receipt')
        if (!wide.matches) window.scrollBy({ top: body.getBoundingClientRect().top - y, behavior: 'instant' })
        title.focus({ preventScroll: true })
        const missing = stickyTop() - content.getBoundingClientRect().top // o tyle treść wystaje ponad miejsce, w którym się przykleja
        if (missing > 1) window.scrollBy({ top: -missing, behavior: hasMotion() ? 'smooth' : 'instant' })
      }
      if (!hasMotion()) return finish()
      section.classList.add('is-flooding')
      const button = submitButton.getBoundingClientRect(), target = receipt.getBoundingClientRect()
      const level = parseFloat(getComputedStyle(submitButton.lastElementChild as Element).clipPath.slice(6)) / 100 || 0
      const start = [button.top + button.height * level - target.top, target.right - button.right, target.bottom - button.bottom, button.left - target.left]
      receipt.animate([{ clipPath: `inset(${start.join('px ')}px)` }, { clipPath: 'inset(0)' }], { duration: 900, easing: EASING }).onfinish = finish
    }

    /* ---------- wysyłka ---------- */
    function showOutcome(outcome: Outcome): void {
      if (outcome.kind === 'saved') showReceipt(outcome)
      else if (outcome.kind === 'invalid') showInvalid(outcome.reasons)
      else showFailure(outcome)
    }
    card.noValidate = true // komunikaty o błędach pokazuje karta, nie przeglądarka
    card.addEventListener('submit', (event) => {
      event.preventDefault()
      if ('sending' in section.dataset || section.classList.contains('is-flooding')) return
      const y = submitButton.getBoundingClientRect().top
      if (!checkAll(errorOf)) return goToErrors()
      // miejsca po poprawionych błędach znikają i karta się skraca; Safari nie poprawia przewinięcia, więc przycisk uciekłby spod palca
      window.scrollBy({ top: submitButton.getBoundingClientRect().top - y, behavior: 'instant' })
      submitButton.focus({ preventScroll: true })
      setSubmitText('Wysyłanie')
      announcement.textContent = 'Wysyłanie'
      setSending(true)
      const message = buildMessage(
        { topic, attemptId, documentsVersion: card.dataset.documentsVersion ?? '', fax: control('fax').value },
        (name) => valueOf(name === 'industry' && isOtherIndustry() ? 'otherIndustry' : name),
      )
      void sendMessage(message, Object.keys(errorElements)).then(showOutcome)
    })
    submitButton.type = 'submit' // w HTML przycisk niczego nie wysyła, więc bez skryptu wpisane dane nigdzie nie wychodzą i zostają na karcie
    find(card, '[data-back]').addEventListener('click', () => {
      setSubmitText(firstSubmitText)
      changeCard('form')
      card.tabIndex = -1
      card.focus({ preventScroll: true })
    })
    const expandButton = find(receipt, '[data-expand]')
    expandButton.addEventListener('click', () => {
      const y = expandButton.getBoundingClientRect().top, list = find(receipt, '[data-copy]')
      list.hidden = !list.hidden
      expandButton.setAttribute('aria-expanded', String(!list.hidden))
      window.scrollBy({ top: expandButton.getBoundingClientRect().top - y, behavior: 'instant' }) // przycisk zostaje pod kursorem, lista rozwija się pod nim
    })
    // drukuje się samo potwierdzenie, bez reszty strony: tak samo przyciskiem, z klawiatury i z menu telefonu
    find(receipt, '[data-print]').addEventListener('click', () => {
      printedSection = section
      window.print()
    })
    window.addEventListener('beforeprint', () => {
      if (section.dataset.view === 'receipt' && (!printedSection || printedSection === section)) section.dataset.printing = document.documentElement.dataset.printing = ''
    })
    window.addEventListener('afterprint', () => {
      printedSection = null
      delete section.dataset.printing
      delete document.documentElement.dataset.printing
    })
    errorSummary.addEventListener('click', (event) => {
      const link = (event.target as Element).closest('a')
      if (!link) return
      event.preventDefault()
      const options: FocusOptions & { focusVisible?: boolean } = { focusVisible: true } // TypeScript nie zna jeszcze tej opcji
      document.getElementById(link.hash.slice(1))?.focus(options)
    })

    /* ---------- pisanie ---------- */
    const hasOtherIndustry = HAS_BETA && 'otherIndustry' in errorElements
    const isOtherIndustry = () => hasOtherIndustry && control('industry').value === 'Inna'
    function toggleOtherIndustry(): void {
      const other = isOtherIndustry()
      card.classList.toggle('has-other-industry', other)
      control('otherIndustry').disabled = (errorElements.otherIndustry.parentElement as HTMLElement).hidden = !other
    }
    /** Kreskę w kodzie pocztowym wstawia karta, a kursor zostaje przy tej samej cyfrze. */
    function formatPostalCode(input: HTMLInputElement): void {
      const code = input.value.replace(/\D/g, '').slice(0, 5).replace(/^(\d\d)(\d)/, '$1-$2')
      if (code === input.value) return
      let caret = input.value.slice(0, input.selectionStart ?? 0).replace(/\D/g, '').length
      input.value = code
      caret += caret > 2 ? 1 : 0
      input.setSelectionRange(caret, caret)
    }
    /** Pole wiadomości rośnie z treścią; tam, gdzie nie robi tego arkusz, wysokość liczy skrypt. */
    function fitMessage(input: HTMLTextAreaElement): void {
      if (CSS.supports('field-sizing', 'content') || !input.offsetParent) return // schowanego pola nie da się zmierzyć
      input.style.height = 'auto'
      input.style.height = `${input.scrollHeight}px`
    }
    function measureMessage(input: HTMLTextAreaElement): void {
      fitMessage(input)
      const { length } = input.value
      find(errorElements.message.parentElement as HTMLElement, '.counter').textContent = length < MESSAGE_LIMIT - 200 ? '' : `${formatNumber(length)} z ${formatNumber(MESSAGE_LIMIT)} znaków`
    }
    card.addEventListener('input', (event) => {
      const target = event.target as Control, { name } = target
      if (HAS_BETA && name === 'postalCode') formatPostalCode(target as HTMLInputElement)
      if (HAS_BETA && name === 'industry') {
        toggleOtherIndustry()
        if (errorElements.otherIndustry.textContent) { // błąd ukrytego pola znika razem z nim
          check('otherIndustry')
          summarizeErrors()
        }
      }
      if (name === 'message') measureMessage(target as HTMLTextAreaElement)
      // błąd znika od razu, gdy wartość jest już dobra; nowy pojawia się dopiero po wyjściu z pola
      if (errorElements[name]?.textContent && !errorOf(name)) {
        check(name)
        summarizeErrors()
      }
    })
    card.addEventListener('change', (event) => {
      const { name } = event.target as Control
      if (!toCorrect.length || !errorElements[name]) return
      if (check(name) && !toCorrect.includes(name)) toCorrect = Object.keys(errorElements).filter((item) => item === name || toCorrect.includes(item))
      summarizeErrors()
    })
    // na telefonie „Dalej” na klawiaturze przechodzi do następnego pola, a nie wysyła formularza
    card.addEventListener('keydown', (event) => {
      const target = event.target as HTMLElement
      if (event.key !== 'Enter' || !touch.matches || target.tagName !== 'INPUT') return
      event.preventDefault()
      const reachable = (Array.from(fields) as HTMLElement[]).filter((item) => item.offsetParent && item.tabIndex >= 0)
      reachable[reachable.indexOf(target) + 1].focus()
    })
    const messageInput = control('message') as HTMLTextAreaElement
    let width = window.innerWidth
    window.addEventListener('pageshow', () => measureMessage(messageInput)) // po „wstecz” treść wraca bez zdarzenia input
    window.addEventListener('resize', () => {
      if (window.innerWidth === width) return // na telefonie wysokość okna zmienia też pasek adresu i klawiatura
      width = window.innerWidth
      fitMessage(messageInput)
    })
    if (hasOtherIndustry) {
      toggleOtherIndustry()
      window.addEventListener('pageshow', toggleOtherIndustry) // po powrocie „wstecz” przeglądarka wpisuje wartości dopiero po starcie skryptu
    }
  }

  document.querySelectorAll<HTMLElement>('[data-view]').forEach(startForm)
}
