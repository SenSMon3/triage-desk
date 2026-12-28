/* A replayable sample ticket. No network calls or durable customer data. */
;(() => {
  'use strict'
  const $ = (id) => document.getElementById(id)
  const many = (selector) => [...document.querySelectorAll(selector)]
  const modes = ['double', 'hold', 'returned']
  const media = matchMedia('(prefers-reduced-motion: reduce)')
  const narrow = matchMedia('(max-width: 800px)')
  const page = new URL(location.href)
  const requested = page.searchParams.get('lang') || location.hash.slice(1)
  let lang = /^(zh|zh-cn|cn|zh-hans)$/i.test(requested) ? 'zh' : 'en'
  let mode = modes.includes(page.searchParams.get('case')) ? page.searchParams.get('case') : 'double'
  const engine = window.DeskEngine
  const catalog = JSON.parse($('catalog').textContent)
  const served = document.querySelector('meta[name="desk-mode"]').content === 'server'
  let topicEnabled = false
  // The pause survives a change of mind. The handoff always uses the latest summary.
  let paused = false
  let currentOffer = null
  let lateSample = false
  let handoffs = new Map()
  let step = 0,
    phase = 'lookup',
    edits = {},
    editing = false,
    isAuto = false,
    draftLocale = ''
  let waiting = false,
    busy = false,
    faq = [],
    deliveryAt = 0,
    revealThanks = false
  let run = 0,
    pilot = 0,
    activeFlight = null,
    answerAfterLookup
  const labels = {
    conversation: ['客服对话', 'Live chat'],
    inbox: ['工单台', 'Inbox'],
    returns: ['退货售后', 'Returns'],
    gallery: ['演示合集', 'All demos'],
    lab: ['退款实验', 'Refund lab'],
    handoff: ['查看交接单', 'Review handoff'],
    handoffTitle: ['交给账务组', 'Billing handoff'],
    handoffReview: ['在工单台复核', 'Review in inbox'],
    handoffCreate: ['保存到本机工单台', 'Create local ticket'],
    handoffError: ['还没确认是否保存成功，请在这里重试。', 'Couldn’t confirm the save. Retry here.'],
    handoffPending: ['正在保存…', 'Saving…'],
    handoffDone: ['已保存工单', 'Ticket saved'],
    manualCheck: ['暂停退款确认', 'Approval paused'],
    handoffReply: [
      '等账务组核对后再决定，暂时不提交退款申请。',
      'Hold the refund request until billing has checked with the customer.',
    ],
    record: ['账单记录', 'Ledger'],
    concern: ['客户反馈', 'Reported'],
    nextAction: ['请账务组核对', 'Billing check'],
    noText: ['交接单只包含这份摘要。', 'Only this summary goes to the inbox.'],
    topicOffer: ['试试模型识别', 'Try model lookup'],
    topicQuestion: ['要把这句话发给模型吗？', 'Send this question?'],
    topicNote: [
      '配置的模型只会收到这一句话。请先确认没有个人信息。账单和其他消息不会一起发过去。',
      'Only this question goes to the configured model. Check for personal details first. The ledger and the rest of the chat stay here.',
    ],
    topicSend: ['发给已配置的模型', 'Send to configured model'],
    topicPending: ['正在识别问题…', 'Checking the question…'],
    topicMiss: [
      '没能确认您问的是哪一项。可以换个说法，或输入“转人工”。',
      'I couldn’t match that question. Try rephrasing it or ask for a human.',
    ],
    topicMatched: ['匹配到', 'Matched'],
    calendar: ['预计到账', 'Estimate'],
    billingReview: ['待账务复核', 'Needs billing review'],
    viewSummary: ['核对账单与交接摘要', 'Compare the report and ledger'],
    reapply: ['还用再申请吗？', 'Reapply?'],
    archived: ['原对话', 'Original chat'],
    reported: ['客户已等', 'Reported wait'],
    live: [
      '本机演示 · 可以保存示例工单，不会发消息或发起真实退款。',
      'Local demo · You can save a sample ticket. No live messages or refunds.',
    ],
    switch: ['切换项目', 'Switch demo'],
    heading: ['年费怎么扣了两次？', 'Two charges, one invoice'],
    money: ['本次退款', 'New refund'],
    smallName: ['Pip · 在线客服', 'Pip · Support'],
    doubleNote: [
      '两笔都扣了。我把第二笔交给同事复核。',
      'Both charges went through. I’ve flagged the second one for review.',
    ],
    holdNote: [
      '第一笔是年费。第二笔还没入账。',
      'The first entry is your plan. The second is still pending.',
    ],
    returnedNote: [
      '我找到了第二笔的退款记录，账单上有一笔 +$249。',
      'I found a $249 credit for the second charge.',
    ],
    smallWho: ['林小禾的年费账单', 'Mia Lin’s annual plan'],
    original: ['原文 · English', 'Original · 中文'],
    double: ['重复扣款', 'Charged twice'],
    hold: ['预授权', 'Card hold'],
    returned: ['已退款', 'Refunded'],
    name: ['林小禾', 'Mia Lin'],
    who: ['客户 · 年付订阅', 'Customer · Annual plan'],
    watch: ['看完整演示', 'Play demo'],
    stop: ['接手操作', 'Take over'],
    copilot: ['Pip 的工作台', 'Pip’s workspace'],
    operator: ['处理工单', 'Review'],
    chatTitle: ['客户对话', 'Chat'],
    checkBill: ['核对账单', 'Check payments'],
    checkRule: ['查退款政策', 'Look up refund rules'],
    draft: ['回复草稿', 'Suggested reply'],
    sent: ['已发给客户', 'Reply sent'],
    edit: ['编辑', 'Edit'],
    save: ['保存草稿', 'Save draft'],
    cancel: ['取消', 'Cancel'],
    skip: ['跳到审核', 'Skip to review'],
    review: ['查看回复草稿', 'Review the reply'],
    next: ['下一种情况', 'Next case'],
    local: [
      '离线演示 · Pip 按本地规则回复，不会发送消息或发起真实退款。',
      'Offline demo · Pip uses local rules. No messages or refunds leave this page.',
    ],
    replay: ['重新演示', 'Replay this case'],
    scenario: ['切换第二笔付款的状态', 'Change the second payment'],
    ask: ['以客户身份追问…', 'Ask as the customer…'],
    send: ['发出追问', 'Ask a question'],
    dismiss: ['关闭', 'Close'],
    settled: ['已入账', 'Posted'],
    held: ['预授权', 'Pending'],
    refunded: ['已退回', 'Refunded'],
    applied: ['退款申请中', 'Refund requested'],
    order: ['订单', 'Order'],
    invoice: ['发票', 'Invoice'],
    card: ['付款卡', 'Card'],
    fee: ['年费', 'Plan'],
    title: ['订单与账单', 'Payment details'],
    policyTitle: ['退款政策', 'Refund policy'],
    handbook: ['年付订阅 · 退款手册', 'Annual plans · Refund policy'],
    authorize: ['确认退款并回复', 'Approve refund & reply'],
    answer: ['确认并回复', 'Approve reply'],
    manual: ['等待人工确认', 'Needs your approval'],
    finished: ['已完成', 'Complete'],
    ready: ['已核对两笔交易', 'Checked both entries'],
    searching: ['正在查账', 'Checking payments'],
    reading: ['核对政策', 'Reading policy'],
    writing: ['正在写回复', 'Drafting reply'],
    helping: ['正在核对账单', 'Checking the payment details'],
    preparing: ['整理回复中', 'Preparing a reply'],
    sentBack: ['已发出回复', 'Reply sent'],
    submitted: ['已申请退款', 'Refund requested'],
    sendNow: ['正在发送', 'Sending'],
    watchDesk: ['查看 Pip 的工作台', 'See Pip’s workspace'],
    goChat: ['回到客户对话', 'Back to the conversation'],
    viewBill: ['查看账单和发票', 'Inspect payments and invoice'],
    info: ['查看依据', 'Read the policy'],
    details: ['查看处理结果', 'See what happened'],
    doneAsk: ['继续追问…', 'Ask a follow-up…'],
    waiting: ['正在输入', 'Typing'],
    plan: ['团队版 · 年付', 'Team · Annual'],
    now: ['今天', 'Today'],
    minutes: ['09:46', '9:46 AM'],
    post: ['客服已确认', 'Approved by support'],
    returnMode: ['查看其他账单', 'Try another case'],
    reviewing: ['演示中 · 模拟确认', 'Demo · Approving next'],
    sending: ['演示中 · 正在回复', 'Demo · Sending reply'],
    busy: ['请先保存或取消编辑', 'Save or cancel the edit first'],
    invoiceNote: ['这张发票对应第一笔年费 PAY-831。', 'Invoice INV-8831 covers PAY-831.'],
    paidNow: ['当前实付', 'Paid so far'],
    afterCredit: ['退款到账后', 'After refund'],
    afterRelease: ['解冻后实付', 'Once released'],
    beforeCredit: ['退款前共扣', 'Before refund'],
    annualFee: ['年费', 'Annual fee'],
    needsReview: ['待审核', 'In review'],
    requested: ['已申请', 'Requested'],
    onHold: ['预授权', 'On hold'],
    credited: ['已退回', 'Credited'],
    reviewHint: ['第二笔还在等客服确认。', 'The second payment needs approval.'],
    requestedHint: ['已提交申请，预计 3 个工作日到账。', 'Refund requested. Allow 3 business days.'],
    holdHint: ['预授权占用额度，不计入实付。', 'A hold reduces available credit, not the amount you paid.'],
    returnedHint: ['09:45 的退款抵消了第二笔扣款。', 'The credit at 09:45 reversed the second charge.'],
  }
  function t(key) {
    return labels[key][lang === 'zh' ? 0 : 1]
  }
  function content() {
    return engine.inspect(mode, lang, phase === 'done')
  }
  const icons = {
    chat: 'M5 18.5c-1.7-1.5-2.5-3.6-2.5-6.4C2.5 6.7 5.8 4 12 4s9.5 2.7 9.5 8.1c0 5.4-3.6 8.1-9.5 8.1-1.4 0-2.8-.2-4-.6L3.2 21 5 18.5ZM8 10h8M8 14h5',
    inbox: 'M3 13l3-9h12l3 9v6a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-6Zm0 0h5l1.5 3h5l1.5-3h5',
    up: 'M6.5 17.5 17 7M7 7h10v10',
    back: 'M20 12H4m7-7-7 7 7 7',
    grid: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
    down: 'm6 9 6 6 6-6',
    clock: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 7v5l4 2',
    copy: 'M9 8h11v12H9zM5 16H3V3h12v2',
    return: 'm4 11 5-5m-5 5 5 5m-5-5h11a5 5 0 0 1 0 10h-2',
    reload: 'M3.5 11a8.6 8.6 0 1 1 1.8 6M3 5v6h6',
    play: 'M7 4.7c0-.8.7-1.1 1.4-.7l11 7.2c.7.5.7 1.1 0 1.6L8.4 20c-.7.4-1.4.1-1.4-.7z',
    pause: 'M7 5h3v14H7zM14 5h3v14h-3z',
    send: 'm21 3-7 18-3.2-7.8L3 10l18-7Zm0 0L10.8 13.2',
    arrow: 'M4 12h16m-7-7 7 7-7 7',
    pencil: 'M4 15.5 16.4 3.1a1.8 1.8 0 0 1 2.5 0l2 2a1.8 1.8 0 0 1 0 2.5L8.5 20 3 21l1-5.5ZM14.5 5l4.5 4.5',
    tick: 'M4.8 12.1 9.5 17 19.6 6.7',
    skip: 'm5 5 10 7-10 7zm14 0v14',
    shield: 'M12 3 4 6.5V12c0 4.7 3.3 7.6 8 9.5 4.7-1.9 8-4.8 8-9.5V6.5ZM8.5 12l2.2 2.2 4.9-5',
    x: 'M6 6l12 12m0-12L6 18',
    card: 'M3 5h18v14H3zm0 5h18M6 15h4',
    book: 'M12 6v14m0-14C9 4 5 4 2 5v14c3-1 7-1 10 1 3-2 7-2 10-1V5c-3-1-7-1-10 1Z',
    search: 'M17 10.5a6.5 6.5 0 1 1-13 0 6.5 6.5 0 1 1 13 0ZM15.2 15.2 21 21',
  }
  function icon(k) {
    return (
      '<svg viewBox="0 0 24 24" fill="' +
      (['play', 'pause'].includes(k) ? 'currentColor' : 'none') +
      '" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' +
      icons[k] +
      '"/></svg>'
    )
  }
  function setIcon(node, k) {
    if (node.dataset.i !== k || !node.firstChild) {
      node.dataset.i = k
      node.innerHTML = icon(k)
    }
  }
  function node(tag, cls, str) {
    const el = document.createElement(tag)
    if (cls) el.className = cls
    if (str != null) el.textContent = str
    return el
  }
  const symbol = (k) => {
    const i = node('span')
    setIcon(i, k)
    return i
  }
  const txt = (id, value) => {
    if ($(id).textContent !== value) $(id).textContent = value
  }
  function label(id, key) {
    $(id).setAttribute('aria-label', t(key))
    $(id).title = t(key)
  }
  function urlSettings() {
    page.searchParams.set('lang', lang)
    page.searchParams.set('case', mode)
    page.searchParams.delete('play')
    if (!lateSample) page.searchParams.delete('followup')
    try {
      history.replaceState(null, '', page.href)
    } catch {}
  }
  function chatHeading() {
    txt('chatTitle', t(narrow.matches ? 'smallName' : 'name'))
    document.querySelector('.sub [data-t]').textContent = t(narrow.matches ? 'smallWho' : 'who')
  }
  function language() {
    document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en'
    document.title = t('heading') + ' · Triage Desk'
    many('[data-t]').forEach((el) => (el.textContent = t(el.dataset.t)))
    chatHeading()
    many('[data-i]').forEach((el) => setIcon(el, el.dataset.i))
    many('[data-project]').forEach((link) => {
      const target =
        link.dataset.project === 'triage-desk'
          ? './inbox.html'
          : 'https://sensmon3.github.io/' + link.dataset.project + '/'
      const localInbox = served && link.dataset.project === 'triage-desk'
      link.href = (localInbox ? './' : target) + (lang === 'zh' ? '?lang=zh' : '')
    })
    many('[data-repo]').forEach(
      (link) =>
        (link.href =
          'https://github.com/SenSMon3/' +
          link.dataset.repo +
          (lang === 'zh' ? '/blob/main/README.zh-CN.md' : '')),
    )
    txt('language', lang === 'zh' ? 'EN' : '中文')
    if (served) document.querySelector('[data-t="local"]').textContent = t('live')
    $('language').lang = lang === 'zh' ? 'en' : 'zh-CN'
    $('language').setAttribute('aria-label', lang === 'zh' ? 'Switch to English' : '切换到中文')
    for (const [id, key] of Object.entries({
      replay: 'replay',
      switch: 'switch',
      question: 'ask',
      send: 'send',
      close: 'dismiss',
      modes: 'scenario',
      evidence: 'viewBill',
      reference: 'info',
      messages: 'chatTitle',
    }))
      label(id, key)
    syncChoices()
  }
  const postQuestions = {
    double: [
      ['等了 5 个工作日，还没到账', 'I’ve waited 5 business days'],
      ['能撤销申请吗？', 'Cancel refund?'],
      ['转人工', 'Human help'],
    ],
    returned: [
      ['没收到退款', 'No credit yet'],
      ['实付多少？', 'Total paid?'],
      ['转人工', 'Human help'],
    ],
    hold: [
      ['第二笔也扣款了', 'It has now posted'],
      ['什么时候解冻？', 'When will it clear?'],
      ['转人工', 'Human help'],
    ],
  }
  function prompt(index, after) {
    if (index === 3) return t('reapply')
    if (after) return postQuestions[mode][index][lang === 'zh' ? 0 : 1]
    return content().questions[index].ask
  }
  function syncChoices() {
    many('button[data-case]').forEach((button) =>
      button.setAttribute('aria-pressed', button.dataset.case === mode ? 'true' : 'false'),
    )
    const prompts = $('prompts')
    content().questions.forEach((_, i) => {
      let b = prompts.children[i]
      if (!b) {
        b = node('button')
        b.type = 'button'
        b.dataset.q = String(i)
        prompts.append(b)
      }
      const option = i === 0 && currentOffer?.reason === 'late' ? 3 : i
      b.onclick = () => askCustomer(option)
      b.textContent = prompt(option, phase === 'done')
    })
  }
  const mini = document.querySelector('.pip-agent').cloneNode(true)
  mini.querySelector('style')?.remove()
  $('smallPip').append(mini)
  const botHead = document.querySelector('#map .pip-head').cloneNode(true)
  botHead.querySelectorAll('[class]').forEach((el) => {
    if (el.classList.contains('pip-smile')) el.remove()
    else el.removeAttribute('class')
  })
  const botIcon =
    '<svg viewBox="7 0 94 85" fill="none" stroke="#103f3b" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    botHead.outerHTML +
    '</svg>'
  function billStatus() {
    if (mode === 'hold') return t('held')
    if (mode === 'returned') return t('refunded')
    return phase === 'done' ? t('applied') : t('settled')
  }
  function bankCard() {
    const b = node('button', 'bill')
    b.type = 'button'
    b.dataset.balance = content().balance.state
    b.setAttribute('aria-label', t('viewBill'))
    b.setAttribute('aria-haspopup', 'dialog')
    b.setAttribute('aria-controls', 'proofDialog')
    b.onclick = () => showProof('bill')
    const top = node('span', 'bank')
    top.innerHTML =
      '<svg class="minicard" viewBox="0 0 33 22" aria-hidden="true"><rect width="33" height="22" rx="4" fill="#1d685b"/><path d="M0 16Q14 17 21 0h8Q22 20 9 22H4Q0 22 0 18" fill="#388773"/><rect x="5" y="6" width="7" height="5" rx="1.3" fill="#ffdc91"/><circle cx="23" cy="15" r="3.2" fill="#e5774f"/><circle cx="27" cy="15" r="3.2" fill="#ffcb71"/></svg>'
    top.append(node('span', '', '•••• 4242'), symbol('up'))
    b.append(top)
    for (let i = 0; i < 2; i++) {
      const line = node('span', 'billLine' + (i ? ' second' : ''))
      const hint = node('span', 'hint')
      hint.append(node('i'), i ? billStatus() : t('settled'))
      const amount = i && mode === 'hold' ? '$249.00' : '− $249.00'
      line.append(node('time', '', i ? '09:42' : '09:41'), hint, node('b', '', amount))
      b.append(line)
    }
    if (mode === 'returned') {
      const credit = node('span', 'billLine credit')
      const hint = node('span', 'hint', lang === 'zh' ? '原路退回' : 'Credit')
      credit.append(node('time', '', '09:45'), hint, node('b', '', '+ $249.00'))
      b.append(credit)
    }
    b.append(node('span', 'scan'))
    return b
  }
  function msg(who, text, withBill = false) {
    const item = node('div', 'msg ' + who)
    if (who === 'agent') {
      const pic = node('span', 'botpic')
      pic.innerHTML = botIcon
      item.append(pic)
    }
    const body = node('div', 'bubble')
    if (text === null) {
      body.classList.add('typing')
      body.setAttribute('aria-label', t('waiting'))
      body.append(node('i'), node('i'), node('i'))
    } else {
      const fragments = text.split(/(\$249|\$498|4242|PAY-83[12]|3 个工作日|3 business days)/g)
      fragments.forEach((part, i) =>
        body.append(i % 2 === 1 ? node('mark', '', part) : document.createTextNode(part)),
      )
    }
    item.append(body)
    if (withBill) item.append(bankCard())
    return item
  }
  const replyText = () => edits[draftLocale] || content().draft
  const foreignText = () => draftLocale && lang !== draftLocale && edits[draftLocale]
  const reviewLanguage = () => draftLocale || lang
  function renderChat(animate = false, scroll = true) {
    const c = content(),
      box = $('messages')
    const firstLate = faq.find((f) => f.handoff?.reason === 'late')
    const view = [
      node('div', 'dateMark', t(firstLate ? 'archived' : 'now') + '  ·  ' + t('minutes')),
      msg('you', c.opener, true),
    ]
    if (step >= 1) view.push(msg('agent', c.ack))
    else view.push(msg('agent', null))
    if (step >= 2) {
      const prog = node('div', 'progress')
      const label = phase === 'done' ? 'post' : step === 2 ? 'reading' : step === 3 ? 'preparing' : 'ready'
      prog.append(
        symbol(phase === 'done' ? 'tick' : step === 2 ? 'book' : step === 3 ? 'pencil' : 'card'),
        t(label),
      )
      view.push(prog)
    }
    if (step >= 4 && !faq[0]?.early) view.push(msg('agent', t(mode + 'Note')))
    const showQuestion = (f) => {
      const input = typeof f.input === 'number' ? prompt(f.input, f.approved) : f.input
      if (f === firstLate) {
        const count = f.handoff.days
        view.push(
          node(
            'div',
            'dateMark laterDate',
            lang === 'zh' ? count + ' 个工作日后' : count + ' business days later',
          ),
        )
      }
      view.push(msg('you', input))
      const result = engine.followUp(mode, lang, input, f.approved, f.previous)
      const modelReply = f.match && engine.topicReply(mode, lang, f.approved, input, f.match)
      view.push(msg('agent', f.pending ? null : modelReply || result.reply))
      if (topicEnabled && !f.pending && result.unmatched && typeof f.input === 'string') {
        if (modelReply) {
          view.push(node('div', 'topicNote', t('topicMatched') + ' “' + f.match.evidence + '”'))
        } else if (f.checking || f.failed) {
          view.push(node('div', 'topicNote', t(f.checking ? 'topicPending' : 'topicMiss')))
        } else if (f === faq.at(-1) && f.approved === (phase === 'done')) {
          const ask = node('button', 'handoffLink modelLink')
          ask.type = 'button'
          ask.append(symbol('search'), t('topicOffer'))
          ask.disabled = waiting || busy
          ask.onclick = () => confirmTopic(f)
          view.push(ask)
        }
      }
      const saved = f.handoff && handoffs.get(JSON.stringify(f.handoff))?.id
      if (!f.pending && canOpenHandoff(f.handoff)) {
        const open = node('button', 'handoffLink')
        open.type = 'button'
        open.append(symbol('inbox'), saved ? t('handoffDone') + ' #' + saved : t('handoff'), symbol('arrow'))
        open.onclick = () => showHandoff(f.handoff)
        open.disabled = waiting || busy
        view.push(open)
      }
    }
    faq.slice(0, phase === 'done' ? deliveryAt : faq.length).forEach(showQuestion)
    if (phase === 'done') {
      const sent = msg('agent', replyText())
      if (foreignText()) sent.querySelector('.bubble').prepend(node('small', 'original', t('original')))
      view.push(sent)
      if (revealThanks) view.push(msg('you', c.thanks))
      else if (faq.length === deliveryAt) view.push(msg('you', null))
      faq.slice(deliveryAt).forEach(showQuestion)
    }
    if (animate && !media.matches) view.at(-1).classList.add('newMsg')
    box.setAttribute('aria-busy', String(waiting || busy))
    const distance = box.scrollTop
    const atEnd = box.scrollHeight - distance - box.clientHeight <= 6
    box.replaceChildren(...view)
    box.scrollTop = scroll || atEnd ? box.scrollHeight : distance
  }

  function canOpenHandoff(offer) {
    if (!offer) return false
    if (offer === currentOffer) return true
    // A saved ticket remains in the inbox, but its superseded instructions
    // must never look like the next action in this conversation.
    if (paused && offer.state === 'review' && ['withdraw', 'reconfirm'].includes(offer.reason)) return false
    return !!handoffs.get(JSON.stringify(offer))?.id
  }

  function statusLine() {
    if (busy) return t('sendNow')
    if (paused) return t('manualCheck')
    if (currentOffer) return t('billingReview')
    if (phase === 'done') return t('finished')
    if (phase === 'review') return isAuto ? t('reviewing') : t('manual')
    return step === 3 ? t('writing') : step === 2 ? t('reading') : t('searching')
  }
  function updateControls() {
    $('question').disabled = busy
    $('send').disabled = busy || waiting || !$('question').value.trim()
    $('approve').disabled = phase !== 'review' || waiting || busy || editing || paused
    $('approve').hidden = phase !== 'review' || editing || paused
    $('impact').hidden = phase !== 'review' || editing || paused
    $('paused').hidden = !paused
    $('paused').disabled = busy || waiting
    $('escalation').disabled = busy || waiting
    many('.handoffLink').forEach((el) => (el.disabled = busy || waiting))
    txt('amount', mode === 'double' ? '$249.00' : '$0.00')
    $('stopPlay').hidden = !isAuto || busy
    $('question').placeholder = t(phase === 'done' ? 'doneAsk' : 'ask')
    $('skip').hidden = phase !== 'lookup'
    $('result').hidden = phase !== 'done'
    $('edit').hidden = phase !== 'review' || editing || busy || paused
    $('jump').disabled = busy
    $('auto').disabled = busy || editing
    $('auto').setAttribute('aria-pressed', String(isAuto))
    $('auto').lastElementChild.textContent = t(isAuto ? 'stop' : 'watch')
    setIcon($('auto').firstElementChild, isAuto ? 'pause' : 'play')
    txt(
      'jumpLabel',
      t(
        currentOffer
          ? 'viewSummary'
          : phase === 'review'
            ? 'review'
            : phase === 'done'
              ? 'details'
              : 'watchDesk',
      ),
    )
    txt('phase', statusLine())
    txt(
      'draftLabel',
      paused
        ? t('manualCheck')
        : t(phase === 'done' ? 'sent' : 'draft') + (foreignText() ? ' · ' + t('original') : ''),
    )
    txt('approval', t(busy ? 'sendNow' : mode === 'double' ? 'authorize' : 'answer'))
    $('messages').setAttribute('aria-busy', String(busy || waiting))
    $('language').disabled = busy || editing
    if (editing) $('language').title = t('busy')
    else $('language').removeAttribute('title')
    many('[data-q]').forEach((el) => (el.disabled = busy || waiting))
    document.body.classList.toggle('autoplay', isAuto)
  }
  function tray() {
    const c = content()
    document.body.dataset.phase = phase
    document.body.dataset.step = String(step)
    document.body.dataset.case = mode
    const steps = [
      ['ledgerStep', step >= 2, step < 2, 'search'],
      ['ruleStep', step >= 3, step === 2, 'book'],
      ['writeStep', phase === 'done', step >= 3, 'pencil'],
    ]
    for (const [id, done, active, k] of steps) {
      $(id).className = 'track ' + (done ? 'passed' : active ? 'active' : 'later')
      setIcon($(id).firstElementChild, done ? 'tick' : k)
    }
    $('wording').classList.toggle('waiting', step < 4)
    $('wording').hidden = editing
    $('editor').hidden = !editing
    $('evidence').hidden = step < 2
    $('reference').hidden = step < 3
    txt('finding', step < 2 ? '' : c.finding)
    txt('rule', c.rule)
    txt('policy', step < 3 ? '' : c.policy)
    txt('proposed', step < 4 ? '' : paused ? t('handoffReply') : replyText())
    txt('receipt', c.receipt)
    txt('outcome', t(mode === 'double' ? 'submitted' : 'sentBack'))
    const offer = currentOffer
    $('escalation').hidden = !offer || paused
    document.body.classList.toggle('needs-billing', !!offer)
    if (offer) {
      const task = catalog.reasons[offer.reason][lang]
      txt('escalationTitle', task.title)
      txt('escalationNote', task.report.replace('{days}', offer.days))
    }
    updateControls()
  }
  function tab(which, manual = true) {
    if (manual) takeover()
    document.body.dataset.tab = which
    $('toChat').setAttribute('aria-pressed', String(which === 'chat'))
    $('toDesk').setAttribute('aria-pressed', String(which === 'desk'))
    if (which === 'chat') $('messages').scrollTop = $('messages').scrollHeight
    if (narrow.matches && manual) {
      const top = $('toChat').getBoundingClientRect().top
      if (top < 0) window.scrollBy({ top: top - 8, behavior: media.matches ? 'instant' : 'smooth' })
    }
  }
  function frameTop(rect, margin = 14) {
    if (rect.top < 0 || rect.bottom > innerHeight - margin) {
      const amount =
        rect.height > innerHeight - margin * 2
          ? rect.bottom - innerHeight + margin
          : rect.top - Math.max(margin, (innerHeight - rect.height) / 2)
      window.scrollBy({ top: amount, behavior: media.matches ? 'instant' : 'smooth' })
    }
  }
  function frameReview() {
    const start = $('writeStep').getBoundingClientRect(),
      end = $('approve').getBoundingClientRect()
    frameTop({ top: start.top, bottom: end.bottom, height: end.bottom - start.top })
  }
  function frameChat() {
    frameTop($('messages').getBoundingClientRect())
  }
  function clearFlight() {
    if (activeFlight) activeFlight.cancel()
    activeFlight = null
    $('delivering').hidden = true
  }
  function schedule(ms, fn, auto = false) {
    const id = run,
      sequence = pilot
    return setTimeout(() => {
      if (run !== id || (auto && (!isAuto || pilot !== sequence))) return
      fn()
    }, ms)
  }
  function takeover() {
    if (!isAuto) return
    isAuto = false
    pilot++
    document.body.classList.remove('hint-approval')
    updateControls()
  }
  function advance(n) {
    if (n <= step) return
    step = n
    if (n === 4) phase = 'review'
    tray()
    if (n === 4 && answerAfterLookup) {
      answerAfterLookup()
      answerAfterLookup = null
    } else renderChat(n === 1 || n === 2 || n === 4)
  }
  function begin(nextMode, watch = false, sample = false) {
    for (const item of faq) item.controller?.abort()
    run++
    pilot++
    answerAfterLookup = null
    clearFlight()
    step = 0
    phase = 'lookup'
    mode = nextMode
    paused = false
    currentOffer = null
    lateSample = sample && mode === 'double'
    handoffs = new Map()
    edits = {}
    faq = []
    deliveryAt = 0
    revealThanks = false
    editing = false
    waiting = false
    busy = false
    isAuto = watch
    draftLocale = ''
    document.body.classList.remove('hint-approval')
    $('question').value = ''
    $('draft').value = ''
    $('draftError').hidden = true
    $('draftError').textContent = ''
    $('proofDialog').close()
    hideMenu()
    syncChoices()
    urlSettings()
    tab('chat', false)
    if (lateSample) {
      // Open an existing sample conversation. No approval, POST or tool call.
      step = 4
      phase = 'done'
      revealThanks = true
      const { handoff } = engine.followUp(mode, lang, prompt(0, true), true)
      currentOffer = handoff
      faq.push({ input: 0, approved: true, handoff, next: 'late' })
      syncChoices()
      tray()
      renderChat()
      return
    }
    tray()
    renderChat()
    if (!watch && window.scrollY > 0) {
      // Starting a case from the receipt can leave the opener above a short viewport.
      const top = $('modes').getBoundingClientRect().top
      const bottom = $('messages').querySelector('.bubble').getBoundingClientRect().bottom
      frameTop({ top, bottom, height: bottom - top })
    }
    const speed = media.matches ? 0.075 : 1
    ;[720, 1840, 2920, 4040].forEach((ms, i) => schedule(ms * speed, () => advance(i + 1)))
    if (watch) {
      // Showing the full sample is opt-in. Manual use always pauses at review.
      frameChat()
      schedule(4510, () => askCustomer(0, true), true)
      schedule(
        7980,
        () => {
          tab('desk', false)
          if (narrow.matches) frameTop($('desk').querySelector('.signal').getBoundingClientRect())
        },
        true,
      )
      schedule(
        9530,
        () => {
          document.body.classList.add('hint-approval')
          frameReview()
        },
        true,
      )
      schedule(13580, () => approve(true), true)
    }
  }
  function askCustomer(value, auto = false) {
    if (busy || waiting) return
    if (!auto) takeover()
    if (typeof value === 'string') {
      value = value.trim()
      if (!value) return
      $('question').value = ''
    }
    if (phase === 'done') revealThanks = true
    const f = {
      input: value,
      approved: phase === 'done',
      early: step < 4,
      pending: true,
      previous: faq.at(-1)?.next ?? currentOffer?.reason,
    }
    faq.push(f)
    waiting = true
    updateControls()
    renderChat(true)
    function respond() {
      f.pending = false
      waiting = false
      const input = typeof value === 'number' ? prompt(value, f.approved) : value
      const result = engine.followUp(mode, lang, input, f.approved, f.previous)
      f.handoff = result.handoff
      // Asking for a person shouldn't lose the reason they need to look into.
      if (f.handoff?.reason === 'human' && currentOffer) f.handoff = { ...currentOffer }
      f.next = result.next ?? f.handoff?.reason
      if (result.clearHandoff) currentOffer = null
      if (f.handoff) currentOffer = f.handoff
      if (f.handoff?.state === 'review' && ['withdraw', 'reconfirm'].includes(f.handoff.reason)) {
        editing = false
        paused = true
      }
      syncChoices()
      tray()
      renderChat(true)
    }
    // A question asked during lookup must not skip straight to approval.
    schedule(media.matches ? 70 : 690, () => {
      if (step < 4) answerAfterLookup = respond
      else respond()
    })
  }
  function balanceSummary() {
    const { state, fee, posted, paid } = content().balance
    const summary = node('div', 'balanceSummary')
    summary.dataset.balance = state
    const flow = node('div', 'balanceFlow')
    const value = (label, dollars) => {
      const item = node('div')
      item.append(node('span', '', t(label)), node('strong', '', '$' + dollars))
      return item
    }
    const from = state === 'returned' ? 'beforeCredit' : 'paidNow'
    const to = state === 'returned' ? 'paidNow' : state === 'hold' ? 'afterRelease' : 'afterCredit'
    flow.append(value(from, posted), symbol('arrow'), value(to, fee))
    const entries = node('div', 'balanceEntries')
    const second = { review: 'needsReview', requested: 'requested', hold: 'onHold', returned: 'credited' }
    for (const label of ['annualFee', second[state]]) {
      const item = node('span')
      item.append(t(label), node('b', '', '$' + fee))
      entries.append(item)
    }
    summary.dataset.paid = String(paid)
    summary.append(flow, entries, node('div', 'balanceHint', t(state + 'Hint')))
    return summary
  }
  function showProof(type) {
    takeover()
    const view = $('documentView')
    view.replaceChildren()
    if (type === 'bill') {
      txt('dialogTitle', t('title'))
      view.append(balanceSummary())
      for (const [field, v] of [
        [t('order'), 'TD-1048'],
        [t('fee'), t('plan')],
        [t('invoice'), 'INV-8831'],
        [t('card'), '•••• 4242'],
        ['PAY-831', '$249.00 · ' + t('settled')],
        ['PAY-832', '$249.00 · ' + billStatus()],
      ]) {
        const row = node('div', 'pair')
        row.append(node('span', '', field), node('b', '', v))
        view.append(row)
      }
      view.append(node('p', '', t('invoiceNote')))
    } else {
      txt('dialogTitle', t('handbook'))
      const list = node('ul')
      for (const key of ['hold', 'double', 'returned']) {
        const c = engine.inspect(key, lang)
        const item = node('li', key === mode ? 'active' : '')
        item.append(node('strong', '', c.rule + '  ' + t(key)), node('span', '', c.policy))
        list.append(item)
      }
      view.append(list)
    }
    $('proofDialog').showModal()
    $('proofDialog').scrollTop = 0
  }
  function showHandoff(offer) {
    if (waiting || busy || !canOpenHandoff(offer)) return
    takeover()
    const { reason, state, days } = offer
    const copy = catalog.reasons[reason][lang]
    const payment = catalog.states[state]
    const view = $('documentView')
    txt('dialogTitle', t('handoffTitle'))
    const summary = node('div', 'handoffHead')
    summary.append(
      node('span', '', 'TD-1048  /  PAY-832  /  ' + payment.rule),
      node('strong', '', copy.title),
    )
    if (days !== null) {
      const chart = node('div', 'dayChart')
      for (const [label, count] of [
        ['calendar', 3],
        ['reported', days],
      ]) {
        const row = node('div')
        const line = node('span')
        line.append(node('i'))
        line.firstChild.style.width = (count / days) * 100 + '%'
        row.append(
          node('span', '', t(label)),
          line,
          node('b', '', lang === 'zh' ? count + ' 个工作日' : count + ' business days'),
        )
        chart.append(row)
      }
      summary.append(chart)
    }
    view.replaceChildren(summary)
    const steps = node('ul', 'handoffSteps')
    for (const [label, value] of [
      ['concern', copy.report.replace('{days}', days)],
      ['record', payment[lang]],
      ['nextAction', copy.task],
    ]) {
      const row = node('li', label === 'nextAction' ? 'active' : '')
      row.append(node('strong', '', t(label)), node('span', '', value))
      steps.append(row)
    }
    view.append(steps, node('p', 'handoffHint', t('noText')))
    const controls = node('div', 'handoffControls')
    view.append(controls)
    const key = JSON.stringify(offer)
    if (!handoffs.has(key)) handoffs.set(key, {})
    const item = handoffs.get(key)
    const render = () => {
      const action = node('a', 'transfer')
      const link = new URL(served ? './' : './inbox.html', location.href)
      link.search = new URLSearchParams({ lang })
      link.hash = ''
      controls.replaceChildren()
      if (!served || item.id) {
        if (served) {
          controls.append(node('p', 'ticketSaved', t('handoffDone') + ' #' + item.id))
          link.searchParams.set('ticket', item.id)
        } else {
          // Only the scenario keys and optional day count cross the page boundary.
          link.searchParams.set('handoff', reason)
          link.searchParams.set('payment', state)
          if (days !== null) link.searchParams.set('days', days)
        }
        action.href = link.href
        action.append(symbol('inbox'), t('handoffReview'), symbol('arrow'))
        controls.append(action)
        return
      }
      const save = node('button', 'transfer')
      save.type = 'button'
      save.disabled = !!item.pending
      save.append(symbol('inbox'), t(item.pending ? 'handoffPending' : 'handoffCreate'))
      if (item.failed) {
        const problem = node('p', 'saveError', t('handoffError'))
        problem.setAttribute('role', 'alert')
        controls.append(problem)
      }
      controls.append(save)
      save.onclick = async () => {
        if (item.pending || item.id) return
        item.pending = true
        item.failed = false
        render()
        try {
          item.body ??= JSON.stringify({ ...offer, lang, requestId: crypto.randomUUID() })
          const reply = await fetch('/api/handoffs', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: item.body,
            signal: AbortSignal.timeout(10000),
          })
          if (!reply.ok) throw Error()
          const ticket = await reply.json()
          if (!Number.isSafeInteger(ticket.id) || ticket.id <= 0) throw Error()
          item.id = ticket.id
          if (handoffs.get(key) === item) renderChat(false, false)
        } catch {
          item.failed = true
        } finally {
          item.pending = false
          item.refresh()
        }
      }
    }
    item.refresh = render
    render()
    $('proofDialog').showModal()
    $('proofDialog').scrollTop = 0
  }
  function confirmTopic(turn) {
    if (!served || !topicEnabled || turn !== faq.at(-1) || turn.checking || busy) return
    takeover()
    txt('dialogTitle', t('topicQuestion'))
    const confirm = node('button', 'transfer', t('topicSend'))
    confirm.type = 'button'
    $('documentView').replaceChildren(
      node('p', 'topicPreview', turn.input),
      node('p', '', t('topicNote')),
      confirm,
    )
    $('proofDialog').showModal()
    confirm.onclick = async () => {
      $('proofDialog').close()
      if (turn !== faq.at(-1) || turn.checking || busy) return
      turn.checking = true
      turn.controller = new AbortController()
      const timer = setTimeout(() => turn.controller.abort(), 25000)
      renderChat()
      try {
        const response = await fetch('/api/chat/topic', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ question: turn.input }),
          signal: turn.controller.signal,
        })
        if (!response.ok) throw Error()
        const match = await response.json()
        if (!engine.topicReply(mode, lang, turn.approved, turn.input, match)) throw Error()
        turn.match = match
      } catch {
        turn.failed = true
      } finally {
        clearTimeout(timer)
        turn.checking = false
        delete turn.controller
        if (faq.includes(turn)) renderChat(false, turn === faq.at(-1))
      }
    }
  }
  function edit() {
    takeover()
    if (phase !== 'review' || paused) return
    editing = true
    $('draftError').hidden = true
    $('draftError').textContent = ''
    $('draft').value = replyText()
    tray()
    $('draft').focus()
    $('draft').setSelectionRange($('draft').value.length, $('draft').value.length)
  }
  function save() {
    const value = $('draft').value.trim()
    const issue = engine.check(mode, reviewLanguage(), value)
    if (issue) {
      $('draftError').textContent = issue
      $('draftError').hidden = false
      $('draft').setAttribute('aria-invalid', 'true')
      $('draft').focus()
      return
    }
    const locale = reviewLanguage()
    draftLocale = value === engine.inspect(mode, locale).draft ? '' : locale
    edits = draftLocale ? { [locale]: value } : {}
    cancel()
  }
  function cancel() {
    editing = false
    $('draft').removeAttribute('aria-invalid')
    tray()
    $('edit').focus({ preventScroll: true })
  }
  function fly() {
    const target = $('messages').getBoundingClientRect()
    const source = $('approve').getBoundingClientRect()
    if (!target.width || !source.width || media.matches) return 0
    const x1 = source.x + source.width * 0.5 - 21,
      y1 = source.y + 1
    const x2 = target.left + target.width * 0.37 - 21,
      y2 = target.bottom - 58
    const badge = $('delivering')
    const arc = Array.from({ length: 25 }, (_, i) => {
      const w = i / 24
      const x = x1 + (x2 - x1) * w,
        y = y1 + (y2 - y1) * w - Math.sin(w * Math.PI) * 150
      return {
        transform:
          'translate(' +
          x +
          'px,' +
          y +
          'px) rotate(' +
          (-116 - w * 71) +
          'deg) scale(' +
          (0.85 + 0.38 * Math.sin(w * Math.PI)) +
          ')',
        opacity: Math.min(1, 5 * (1 - w), w * 8),
      }
    })
    badge.hidden = false
    activeFlight = badge.animate(arc, {
      duration: 690,
      easing: 'cubic-bezier(.3,0,.28,1)',
      fill: 'both',
    })
    return 690
  }
  function approve(auto = false) {
    if (phase !== 'review' || busy || waiting || editing || paused) return
    if (!auto) takeover()
    if (engine.check(mode, reviewLanguage(), replyText())) {
      edit()
      save()
      return
    }
    busy = true
    updateControls()
    const ms = fly()
    schedule(ms, () => {
      clearFlight()
      phase = 'done'
      busy = false
      deliveryAt = faq.length
      currentOffer = null
      syncChoices()
      document.body.classList.remove('hint-approval')
      tab('chat', false)
      tray()
      renderChat(true)
      $('messages').querySelector('[data-balance="requested"]')?.classList.add('updated')
      frameChat()
      schedule(media.matches && !auto ? 80 : 1550, () => {
        if (phase !== 'done' || revealThanks) return
        revealThanks = true
        takeover()
        renderChat(true)
      })
    })
  }
  function hideMenu() {
    $('links').hidden = true
    $('switch').setAttribute('aria-expanded', 'false')
  }
  $('switch').onclick = () => {
    if (!$('links').hidden) {
      hideMenu()
      return
    }
    $('links').hidden = false
    $('switch').setAttribute('aria-expanded', 'true')
  }
  document.addEventListener('pointerdown', (e) => {
    if (!e.target.closest('.switch')) hideMenu()
  })
  document.addEventListener('focusin', (e) => {
    if (!e.target.closest('.switch')) hideMenu()
  })
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return
    if (!$('links').hidden) {
      hideMenu()
      $('switch').focus()
    } else if (editing && !$('proofDialog').open) cancel()
    else takeover()
  })
  $('language').onclick = () => {
    if (busy || editing) return
    lang = lang === 'zh' ? 'en' : 'zh'
    language()
    urlSettings()
    tray()
    renderChat(false, false)
  }
  many('button[data-case]').forEach((b) => (b.onclick = () => begin(b.dataset.case)))
  $('replay').onclick = () => begin(mode)
  $('skip').onclick = () => {
    takeover()
    advance(4)
  }
  $('auto').onclick = () => (isAuto ? takeover() : begin(mode, true))
  $('stopPlay').onclick = takeover
  $('askForm').onsubmit = (e) => {
    e.preventDefault()
    askCustomer($('question').value)
  }
  $('question').oninput = () => {
    takeover()
    updateControls()
  }
  $('question').onfocus = takeover
  $('evidence').onclick = () => showProof('bill')
  $('reference').onclick = () => showProof('rule')
  $('close').onclick = () => $('proofDialog').close()
  $('proofDialog').addEventListener('click', (e) => {
    const b = $('proofDialog').getBoundingClientRect()
    if (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom)
      $('proofDialog').close()
  })
  $('edit').onclick = edit
  $('draft').oninput = () => {
    $('draftError').hidden = true
    $('draftError').textContent = ''
    $('draft').removeAttribute('aria-invalid')
  }
  $('save').onclick = save
  $('cancel').onclick = cancel
  $('approve').onclick = () => approve()
  $('next').onclick = () => begin(modes[(modes.indexOf(mode) + 1) % modes.length])
  $('toChat').onclick = () => tab('chat')
  $('toDesk').onclick = () => tab('desk')
  $('jump').onclick = () => (currentOffer ? showHandoff(currentOffer) : tab('desk'))
  $('paused').onclick = () => showHandoff(currentOffer)
  $('escalation').onclick = () => showHandoff(currentOffer)
  narrow.addEventListener('change', () => {
    chatHeading()
    if (!narrow.matches) $('messages').scrollTop = $('messages').scrollHeight
  })
  language()
  const watch = page.searchParams.get('play') === '1'
  begin(mode, watch, !watch && page.searchParams.get('followup') === 'late')
  if (served) {
    fetch('/api/health', { signal: AbortSignal.timeout(4000) })
      .then((response) => response.ok && response.json())
      .then((health) => {
        topicEnabled = health?.engine === 'model'
        if (topicEnabled && faq.length) renderChat(false, false)
      })
      .catch(() => {
        /* The chat still works locally. */
      })
  }
})()
