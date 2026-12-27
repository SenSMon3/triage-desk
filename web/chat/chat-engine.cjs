// This is the policy for one fictional order. Each tab owns its approval state.
;(() => {
  'use strict'

  const cases = {
    double: {
      rule: '§4.2',
      finding: [
        '两笔 $249 都入了账，订单 TD-1048 只有一份年费。',
        'Both $249 charges went through for one annual plan on TD-1048.',
      ],
      policy: [
        '重复入账只退多收的一笔。客服批准后原路退回，预计 3 个工作日到账。',
        'An agent must approve a refund for the extra payment. Allow 3 business days for the credit to reach the original card.',
      ],
      draft: [
        '抱歉，确实多扣了一次。我已申请退回第二笔 $249，预计 3 个工作日回到尾号 4242 的卡上。',
        'Sorry, we charged you twice. I’ve requested a $249 refund for the second charge. It should reach your card ending in 4242 in 3 business days.',
      ],
      receipt: ['已为 PAY-832 提交 $249 退款申请。', 'Refund request submitted for $249 on PAY-832.'],
      thanks: ['好，我过几天查一下账单，谢谢！', 'Thanks, I’ll check my statement in a few days.'],
      amount: [
        '第一笔 PAY-831 是年费。只退第二笔 PAY-832 的 $249。',
        'PAY-831 covers the plan. Only the extra $249 on PAY-832 is refundable.',
      ],
      entries: [
        '同一份年费扣了两次。09:41 的 PAY-831 是年费，09:42 的 PAY-832 多扣了 $249。',
        'You paid for one plan. PAY-831 at 09:41 covered it, then PAY-832 charged you another $249 at 09:42.',
      ],
      plan: [
        '会员可以照常用。第一笔已经付清年费，只退多扣的第二笔。',
        'Your membership stays active. The first payment covers the year. Only the extra charge is refundable.',
      ],
      total: [
        '现在两笔合计 $498。第二笔还在等客服确认，退回后实付 $249。',
        'The two charges total $498. The extra payment still needs approval. Once refunded, you’ll have paid $249.',
      ],
      totalAfter: [
        '目前还是 $498。已申请退回 $249，到账后实付 $249。',
        'It’s still $498. We requested $249 back. Once the credit posts, you’ll have paid $249.',
      ],
      card: [
        '退款原路退回尾号 4242 的卡，不用提供卡号。',
        'The refund goes back to the card ending in 4242. No card details needed.',
      ],
      time: [
        '还在等客服确认。从提交退款申请算起，预计 3 个工作日到账。',
        'We’re waiting for approval. Allow 3 business days from the refund request.',
      ],
      before: [
        '第二笔 $249 可以退。客服确认后才会提交申请。',
        'The second $249 charge qualifies. A support agent still needs to approve the refund.',
      ],
      after: [
        '第二笔 $249 的退款申请已提交，预计 3 个工作日到账。',
        'The $249 refund request is in. It should reach your card in 3 business days.',
      ],
      questions: [
        ['退哪一笔？', 'Which charge gets refunded?', 'amount'],
        ['退到哪张卡？', 'Which card?', 'card'],
        ['多久能到账？', 'How long will it take?', 'time'],
      ],
    },
    hold: {
      rule: '§4.1',
      finding: [
        'PAY-831 已入账。PAY-832 是 $249 的预授权，还没扣款。',
        'PAY-831 settled. PAY-832 is a pending $249 hold.',
      ],
      policy: [
        '预授权只占用额度，不能退款。额度释放时间由发卡行决定。',
        'A pending hold cannot be refunded. The card issuer decides when to release it.',
      ],
      draft: [
        '年费只扣了一次。第二笔 $249 是预授权，暂时占用了额度。具体什么时候解冻，可以问一下发卡行。',
        'Only one $249 charge went through. The second entry is a pending hold. Your bank can tell you when it will clear.',
      ],
      receipt: ['PAY-832 仍在授权中，未发起退款。', 'PAY-832 is still pending. No refund requested.'],
      thanks: ['明白了，我问问银行什么时候解冻。', 'Got it. I’ll check with my bank.'],
      amount: [
        '只扣了第一笔 $249。第二笔是预授权，没入账，暂时不能退款。',
        'Only the first $249 went through. The second is a hold, so there’s no second charge to refund.',
      ],
      entries: [
        'PAY-831 扣了 $249 年费。PAY-832 是银行预授权，只占用额度，没扣第二次。',
        'PAY-831 paid the $249 fee. PAY-832 is a bank hold. It reduces your available balance without charging you again.',
      ],
      plan: [
        '会员可以照常用。年费已经付清，第二笔预授权不影响订阅。',
        'Your annual plan is paid for. The hold doesn’t affect your membership.',
      ],
      total: [
        '实际付了 $249。另有 $249 是预授权，暂时占用额度，不计入实付。',
        'You paid $249. The other $249 is on hold. It affects your available balance, not the amount paid.',
      ],
      card: [
        '尾号 4242 的卡上有一笔 $249 预授权，暂时占用了额度。',
        'A $249 hold is reducing the available balance on the card ending in 4242.',
      ],
      time: [
        '解冻时间由发卡行决定，问银行能查到这笔预授权的期限。',
        'Your card issuer can tell you when the hold expires.',
      ],
      before: [
        '第二笔是预授权，暂时不能退。如果它也入账了，请联系人工客服复查。',
        'The second entry is a hold. If it becomes a charge, ask support to check again.',
      ],
      questions: [
        ['扣了几次？', 'How many charges?', 'amount'],
        ['为什么额度少了？', 'Why is my balance lower?', 'card'],
        ['什么时候解冻？', 'When will the hold clear?', 'time'],
      ],
    },
    returned: {
      rule: '§4.3',
      finding: [
        'PAY-831 是年费，PAY-832 的 $249 已退回。',
        'PAY-831 paid for the plan. The $249 on PAY-832 was refunded.',
      ],
      policy: ['已退回的款项不能再次退款。', 'A refunded payment cannot be refunded again.'],
      draft: [
        '第二笔 $249 已退回尾号 4242 的卡。第一笔是年费，您不用再申请退款。',
        'The second $249 charge has been refunded to your card ending in 4242. The first charge covers your annual plan.',
      ],
      receipt: ['PAY-832 已退回，没有重复退款。', 'PAY-832 was already refunded. No second refund issued.'],
      thanks: ['找到了，账单上确实有一笔退款。谢谢！', 'Found the credit on my statement. Thanks!'],
      amount: [
        '退回的是第二笔 PAY-832，共 $249。第一笔 PAY-831 是年费。',
        'The $249 refund was for PAY-832. PAY-831 covers the annual plan.',
      ],
      entries: [
        'PAY-831 是年费。PAY-832 重复扣了 $249，09:45 已原路退回。',
        'PAY-831 paid for the plan. PAY-832 was a duplicate. The $249 credit at 09:45 reversed it.',
      ],
      plan: [
        '会员可以照常用。退回的是多扣的第二笔，第一笔年费仍然有效。',
        'Your membership is still active. Only the duplicate payment was refunded.',
      ],
      total: [
        '两笔一共扣了 $498，第二笔已退回 $249，实付 $249。',
        'You paid $249 in total. The two charges came to $498 and $249 went back to your card.',
      ],
      card: ['款项已原路退回尾号 4242 的卡。', 'The refund went back to the card ending in 4242.'],
      time: [
        '记录显示已退回。账单上还没看到的话，可以请银行核对 PAY-832。',
        'Our records show a refund. If it’s missing from your statement, ask your bank to check PAY-832.',
      ],
      before: [
        'PAY-832 的 $249 已退回，不能再退一次。',
        'The $249 on PAY-832 was refunded already. It can’t be refunded twice.',
      ],
      questions: [
        ['退的是哪笔？', 'Which payment was refunded?', 'amount'],
        ['退到哪里了？', 'Where did it go?', 'card'],
        ['还能再退吗？', 'Can I get another refund?', 'before'],
      ],
    },
  }

  const intro = {
    opener: [
      '我的年费是 $249，卡上怎么有两笔？我只收到一张发票。',
      'Why are there two $249 entries for my annual plan? I only got one invoice.',
    ],
    ack: [
      '我查一下尾号 4242 的卡，看看这两笔分别是什么状态。',
      'Let me check both entries on the card ending in 4242.',
    ],
  }

  function context(mode, lang) {
    if (!Object.hasOwn(cases, mode) || !['en', 'zh'].includes(lang)) {
      throw new RangeError('Expected double, hold or returned and en or zh')
    }
    const data = cases[mode]
    const pick = (pair) => pair[lang === 'zh' ? 0 : 1]
    return { data, pick }
  }

  // Approval records a request. Only a posted credit can change the amount paid.
  function balance(mode, approved) {
    const held = mode === 'hold'
    const credited = mode === 'returned'
    const fee = 249
    return {
      fee,
      paid: held || credited ? fee : 2 * fee,
      posted: held ? fee : 2 * fee,
      state: held ? 'hold' : credited ? 'returned' : approved === true ? 'requested' : 'review',
    }
  }

  function inspect(mode, lang, approved = false) {
    const { data, pick } = context(mode, lang)
    const result = { opener: pick(intro.opener), ack: pick(intro.ack), rule: data.rule }
    for (const key of ['finding', 'policy', 'draft', 'receipt', 'thanks']) result[key] = pick(data[key])
    result.balance = balance(mode, approved)
    result.questions = data.questions.map((q) => ({
      ask: pick(q),
      answer: pick(q[2] === 'time' && approved === true && data.after ? data.after : data[q[2]]),
    }))
    return result
  }

  function clean(text) {
    return typeof text === 'string' ? text.normalize('NFKC').trim().toLowerCase() : ''
  }

  function answer(mode, lang, text, approved = false, previous = '') {
    return followUp(mode, lang, text, approved, previous).reply
  }

  // Only count working days that the customer actually reports. A card charge
  // date or five calendar days don't tell us when a bank received a request.
  const dayWords = new Map([
    ['one', 1],
    ['two', 2],
    ['three', 3],
    ['four', 4],
    ['five', 5],
    ['six', 6],
    ['seven', 7],
    ['eight', 8],
    ['nine', 9],
    ['ten', 10],
    ['两', 2],
    ...Array.from('零一二三四五六七八九十', (digit, value) => [digit, value]),
  ])
  function dayCount(value) {
    if (/^\d{1,3}$/.test(value)) return Number(value)
    if (dayWords.has(value)) return dayWords.get(value)
    if (/^[一二两三四五六七八九]?十[一二三四五六七八九]?$/.test(value)) {
      const [tens, ones] = value.split('十')
      return (dayWords.get(tens) ?? 1) * 10 + (dayWords.get(ones) ?? 0)
    }
    return null
  }
  function reportedDays(q, asked) {
    const unit = q.match(
      /(?:^|[^\da-z.零一二两三四五六七八九十百千万点])(\d{1,3}|[零一二两三四五六七八九十]{1,3}|one|two|three|four|five|six|seven|eight|nine|ten)[ -]*(?:个?\s*工作日|(?:business|working)[ -]+days?\b)/,
    )
    const value = unit?.[1] ?? (asked ? q.replace(/[。.!！]$/, '') : '')
    if (
      unit &&
      /(?:twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|point|and)$/.test(
        q.slice(0, unit.index),
      )
    )
      return null
    if (
      !asked &&
      !/等|过了|已经|已满|整整|没到|没收|还没|未到|now|been|wait|since|still|no (?:refund|credit)|haven't|ago|passed|elapsed|later|without/.test(
        q,
      )
    )
      return null
    if (
      /如果|假如|要等|得等|会等|不到|还差|还要|what if|how long|less than|another|will it|should i|would i/.test(
        q,
      )
    )
      return null
    return dayCount(value)
  }

  // A proposed handoff is a separate output. Sending a message never queues a
  // ticket, submits a payment or undoes an existing request.
  function followUp(mode, lang, text, approved = false, previous = '') {
    const { data, pick } = context(mode, lang)
    const q = clean(text).replace(/[’‘]/g, "'").replace(/\s+/g, ' ')
    const state = balance(mode, approved).state
    const plain = () => ({ reply: lookup(mode, lang, text, approved) })
    if (!q || q.length > 350 || /[<>]|密码|验证码|安全码|完整卡号|\b(?:cvv|cvc|pin|password)\b/.test(q))
      return plain()
    const offer = (reason, reply, days = null) => ({
      reply: pick(reply),
      handoff: { reason, state, days },
    })
    const withdraw =
      /(?:撤销|撤回|取消|停止|撤掉|终止|取消掉|别再|先别|不要再).{0,8}(?:退款|退钱|退回|退这笔|申请)|(?:退款|退款申请|退钱).{0,8}(?:撤回|撤销|取消|停掉)|不(?:用|需要|想)退(?:款|钱|了)|别退了|(?:cancel|stop|withdraw|reverse|revoke|undo|call off).{0,18}\b(?:refund|request|reimbursement)\b|(?:refund|request).{0,14}(?:withdrawn|cancelled|canceled|stopped)|(?:don't|no longer) (?:want|need) (?:a |the |my )?refund/
    const keepRefund =
      /(?:别|不想要?|不打算|不需要|不愿|不要|不用|没(?:有)?(?:要求|说过?要|让你|想过?))(?:再|去|帮我)?(?:撤|取消|终止|停止)/.test(q) ||
      /(?:don't|do not|didn't|did not|never|not going to)(?: want to| need to| ask(?:ed)?(?: you)? to)? (?:cancel|stop|withdraw|reverse|revoke|undo|call off)\b/.test(q) ||
      /(?:don't|do not|didn't|did not|never) (?:want(?:ed)?|ask(?:ed)? for) (?:my |the |this |a )?(?:refund|request)(?: to be)? (?:withdrawn|cancelled|canceled|stopped)\b/.test(q)
    const revisiting = previous === 'withdraw' || previous === 'reconfirm'
    const stopRequested = withdraw.test(q)
    const shortCorrection =
      /(?:撤销|撤回|撤掉|取消|停止|终止)(?:了|吧)?[。！!，,. ]*$|(?:cancel|stop|withdraw|reverse|revoke|undo)(?: it| that)?(?: please)?[.! ]*$/.test(q)
    const stillWantsRefund =
      /(?:还是|仍然|仍旧)(?:想要|想|要|需要)(?:这笔)?退款|(?:i |i'd )still (?:want|need|like) (?:the |my |a )?refund\b/.test(q)
    if ((keepRefund && (stopRequested || (revisiting && shortCorrection))) || (revisiting && stillWantsRefund)) {
      if (state === 'review' && revisiting)
        return offer('reconfirm', [
          '您先说要取消，后来又说不要取消。退款还没提交，审批仍暂停。请账务同事先和您确认。',
          'You first asked to cancel, then said not to. Nothing has been submitted. Approval stays paused until billing checks with you.',
        ])
      return {
        clearHandoff: state === 'requested' && previous === 'withdraw',
        reply: pick(state === 'requested' ? data.after : data.before),
      }
    }
    if (stopRequested) {
      if (state === 'review')
        return offer('withdraw', [
          '还没有提交退款申请。我先暂停确认，请账务同事核对您是否要撤回。',
          'No refund request has been submitted. I’ve paused approval so billing can check your change of mind.',
        ])
      if (state === 'requested')
        return offer('withdraw', [
          'PAY-832 的申请已经提交。我没法直接撤销，可以请账务同事查一下还能不能拦下这笔退款。',
          'The request for PAY-832 is already in. I can’t cancel it here. Billing can check whether it can still be stopped.',
        ])
      return {
        reply:
          state === 'returned'
            ? pick([
                'PAY-832 的 $249 已退回，没有待撤销的申请。',
                'PAY-832 was already refunded. There’s no open request to cancel.',
              ])
            : pick([
                'PAY-832 是预授权，没有退款申请可撤销。',
                'PAY-832 is a hold. There’s no refund request to cancel.',
              ]),
      }
    }
    if (
      /人工|转接|真人|投诉|\b(human|person|escalate|representative)\b|(?:talk|speak|chat|transfer|connect).{0,18}\bagent\b|^agent\b/.test(
        q,
      )
    )
      return offer('human', [
        '可以。工单 #1048 的两笔记录都在。先看一下交接单，确认后再交给账务同事。',
        'I have both entries on ticket #1048. Review the handoff before sending it to billing.',
      ])
    const unposted =
      /还没|没有|仍未|并未|没(?:有)?入账|未入账|没扣|没被扣|未扣|\b(?:not|never|hasn't|haven't|isn't|wasn't|didn't|still pending)\b/.test(
        q,
      )
    if (
      state === 'hold' &&
      !unposted &&
      /已.{0,6}(?:扣了|入账)|变成.{0,5}扣款|也扣款|(?:now|also|has|both).{0,20}(?:posted|charged|settled)|no longer pending|became a charge/.test(
        q,
      )
    )
      return offer('posted', [
        '账单里 PAY-832 还是预授权。您看到的状态不同，先请账务同事核对入账流水。',
        'PAY-832 still shows a hold here. Since your statement shows a charge, billing should check the settlement record.',
      ])
    const days = reportedDays(q, previous === 'days')
    const missing =
      /没.{0,4}(?:收|到|看|退)|未(?:收|到|退)|不到账|找不到退款|没动静|没消息|逾期|超时|still (?:waiting|nothing)|no (?:refund|credit|money)|not (?:here|received|posted)|(?:haven't|didn't|can't|don't|hasn't).{0,18}(?:see|find|got|receiv|arriv|post|show|get)|missing (?:credit|refund)|never (?:got|received)|overdue/.test(
        q,
      )
    const credited =
      /(?:退款|退回的钱|钱|款项)(?:已|已经|终于)?到账|(?:已|已经|今天|终于|刚刚|刚才|现在)到账|到账了|钱回来了|收到(?:了)?(?:这笔|那笔)?(?:退款|钱|款项)(?!申请|通知)|(?:已经|刚刚|刚才|终于|今天)收到了[。！!,.，\s]*$|\bi (?:finally |just |already |now )?(?:got|received) (?:(?:my |the |a )?(?:refund|money back|credit)\b(?! (?:request|notification|email))|it\b)|\b(?:it|credit|refund) (?:has |finally |just |now )*(?:arrived|posted|came through)|(?:see|found) (?:the |my )?(?:credit|refund) now|\bi (?:just |finally )?found the credit on my statement\b/.test(
        q,
      )
    if (!missing && !unposted && credited && (state === 'returned' || state === 'requested')) {
      return {
        clearHandoff: true,
        reply:
          state === 'returned'
            ? pick([
                '谢谢确认，账单上也能看到 PAY-832 的退款。',
                'Thanks for confirming. PAY-832 shows a credit here too.',
              ])
            : pick([
                '谢谢确认。您已看到退款，这边的账单还没更新，不用重复申请。',
                'Thanks for confirming you received it. Our ledger hasn’t updated yet. No need to apply again.',
              ]),
      }
    }
    if (state === 'returned' && missing)
      return offer('missing', [
        '系统显示 PAY-832 已退回，但您没看到入账。请账务同事查退款流水，不用再退一次。',
        'PAY-832 shows a credit here, but it’s missing from your statement. Billing can trace the credit without issuing it twice.',
      ])
    if (state === 'requested') {
      if (
        previous === 'late' &&
        /还用|还需|再申请|再提交|怎么做|怎么办|下一步|reapply|apply again|next step|what now|submit again/.test(
          q,
        )
      ) {
        return {
          reply: pick([
            '只要把交接单交给账务组，请他们追查 PAY-832 的银行参考号。不要重新申请退款。',
            'Send the handoff to billing so they can trace PAY-832 with the bank reference. Don’t reapply.',
          ]),
        }
      }
      if (days !== null && days > 3)
        return offer(
          'late',
          [
            '您已经等了 ' +
              days +
              ' 个工作日，超过了预计的 3 个工作日。请账务同事查 PAY-832 的退款流水，不用重新申请。',
            'You’ve waited ' +
              days +
              ' business days, past the 3-day estimate. Billing can trace PAY-832. No need to request another refund.',
          ],
          days,
        )
      if (days !== null)
        return {
          clearHandoff: true,
          reply: pick([
            '您说已经过了 ' +
              days +
              ' 个工作日。预计 3 个工作日到账，超过后还没收到，可以请账务同事查 PAY-832。',
            'You reported ' +
              days +
              ' business day' +
              (days === 1 ? '' : 's') +
              '. Allow 3 business days. If it takes longer, billing can trace PAY-832.',
          ]),
        }
      if (missing || /等了|等了好久|\bwaited\b/.test(q))
        return {
          next: 'days',
          reply: pick([
            '从提交退款申请那天算，过了几个工作日？不用算周末和银行假日。',
            'How many business days have passed since the refund request? Leave out weekends and bank holidays.',
          ]),
        }
    }
    if (state === 'hold' && unposted) return { clearHandoff: true, reply: pick(data.entries) }
    if (state === 'hold' && missing) return { reply: pick(data.time) }
    if (state === 'review' && (missing || days !== null)) return { reply: pick(data.time) }
    const result = plain()
    if (
      result.reply === lookup(mode, lang, '', approved) &&
      q.length <= 300 &&
      !/[@\p{Cc}\p{Cf}]|(?:\p{Nd}[\p{Zs}.\-]*){6}|口令|https?:/u.test(text.normalize('NFKC').toLowerCase())
    )
      result.unmatched = true
    return result
  }

  // A model can name a topic. Money, card details and status come only
  // from the same ledger snapshot that was visible when the question arrived.
  function topicReply(mode, lang, approved, question, match) {
    const { data, pick } = context(mode, lang)
    if (
      typeof question !== 'string' ||
      !match ||
      Object.keys(match).length !== 2 ||
      typeof match.evidence !== 'string' ||
      !match.evidence.trim() ||
      match.evidence.length > 120 ||
      !question.includes(match.evidence) ||
      (match.evidence.match(/[\p{L}\p{Nd}]/gu) || []).length < 2
    )
      return null
    const requested = balance(mode, approved).state === 'requested'
    switch (match.topic) {
      case 'INVOICE':
        return lookup(mode, lang, 'invoice', approved)
      case 'PAYMENTS':
        return pick(data.entries)
      case 'CARD':
        return pick(data.card)
      case 'TOTAL':
        return pick(requested ? data.totalAfter : data.total)
      case 'MEMBERSHIP':
        return pick(data.plan)
      case 'REFUND_STATUS':
        return pick(requested ? data.after : data.before)
      default:
        return null
    }
  }

  function lookup(mode, lang, text, approved) {
    const { data, pick } = context(mode, lang)
    const q = clean(text).replace(/[’‘]/g, "'").replace(/\s+/g, ' ')
    const requested = balance(mode, approved).state === 'requested'
    const status = pick(requested ? data.after : data.before)
    const fallback = pick([
      '我能帮您查这两笔扣款、发票和退款进度。想先看哪一项？',
      'I can check the charges, invoice or refund for this ticket. Which one?',
    ])
    if (
      !q ||
      q.length > 350 ||
      /[<>]|天气|下雨|股票|比特币|写诗|写代码|航班|机票|快递|\b(?:weather|forecast|stock|bitcoin|flights?|poem|code snippet)\b/.test(
        q,
      )
    )
      return fallback
    const preset = data.questions.findIndex((row) => clean(pick(row)) === q)
    if (preset >= 0) return inspect(mode, lang, approved).questions[preset].answer
    if (/密码|卡号全文|完整卡号|验证码|安全码|\b(cvv|cvc|password|pin|full card number)\b/.test(q)) {
      return pick([
        '这里只用卡尾号 4242 核对，请别发完整卡号或验证码。',
        'I only need the last four digits, 4242. Please don’t share card numbers or codes.',
      ])
    }
    // Match what the customer wants to know before falling back to words
    // like “card” or “refund”, which also occur in questions about the plan.
    if (
      /我要退订|帮我取消|不想续费|(?:please |can you |how (?:do|can) i )cancel (?:my |the )?(?:plan|subscription|membership)/.test(
        q,
      )
    ) {
      return pick([
        '这里能核对这笔年费。要取消订阅，请联系人工客服，提供工单号 #1048。',
        'I can check the charges here. For a cancellation, contact support with ticket #1048.',
      ])
    }
    if (
      /还.{0,6}(?:付|再交|再缴|交钱)|再(?:付|交|缴|支付)|补(?:交|缴|款)|欠费|(?:pay|charged?|billed).{0,12}(?:again|more|extra)|\bowe\b|another payment|pay anything/.test(
        q,
      )
    ) {
      return pick([
        '不用再付。第一笔 $249 已经付清了这期年费。',
        'No further payment is due. The first $249 covered this year’s plan.',
      ])
    }
    if (
      /会员|权益|影响|还能用|停用|退订|订阅.{0,10}(?:取消|失效|还在|有效)|membership|\b(?:affect|cancel|lose|access|keep|active|unsubscribed)\b|still use/.test(
        q,
      )
    ) {
      return pick(data.plan)
    }
    const total =
      /实付|共付|合计|总额|实际.{0,6}(?:付|扣)|(?:付|扣|花|收走|收)了?多少|给了你们多少|最终.{0,4}(?:付|扣)|\b498\b|\b(?:altogether|net cost|out of pocket|overall)\b|how much.{0,20}(?:i (?:pay|spend)|paid|charge|cost)/
    if (total.test(q) || (/总共|一共|\btotal\b/.test(q) && !/退多少|几笔|几次|total refund/.test(q))) {
      return pick(requested ? data.totalAfter : data.total)
    }
    if (
      /我.{0,5}(?:做什么|做啥|怎么办|自己申请|操作)|下一步|what (?:do|should|can) i do|do i (?:have|need) to (?:do|apply|request)|what(?:'s| is) next/.test(
        q,
      )
    ) {
      if (mode === 'hold' || mode === 'returned') return pick(data.before)
      return pick(['您不用再申请。' + status, 'There’s nothing else to submit. ' + status])
    }
    if (/规则|条款|政策|依据|规定|policy|rule|terms|§/.test(q)) return data.rule + ' ' + pick(data.policy)
    if (/加急|催|快点|赶紧|急用|立刻|马上|urgent|hurry|expedite|faster|speed up|rush/.test(q)) {
      if (mode !== 'double') return pick(data.time)
      return pick(['我没法加急。', 'I can’t speed this up. ']) + status
    }
    if (mode === 'double' && /为什么.{0,8}(等|天|工作日)|why.{0,16}(?:days|wait)/.test(q)) {
      return pick([
        '银行还需要时间处理入账。' + (requested ? '申请已提交，预计 3 个工作日到账。' : data.time[0]),
        'The bank needs time to post the credit. ' + (requested ? data.after[1] : data.time[1]),
      ])
    }
    if (
      /多久|几天|何时|什么时候|解冻|到账时间|今天|明天|工作日|[三3]天|how (long|soon|many days)|\b(when|eta|today|tomorrow|timeline)\b/.test(
        q,
      )
    ) {
      return pick(requested ? data.after : data.time)
    }
    const twoEntries =
      /两[笔次条]|2[笔次条]|分别|重复扣|扣重|多扣|twice|duplicate|(?:both|two|2) (?:\$?249 )?(?:charges|transactions|entries|payments|debits)|double.?charg/.test(
        q,
      )
    if (twoEntries && /为什么|怎么会|咋|为啥|发票|why|invoice/.test(q)) return pick(data.entries)
    if (/发票|收据|invoice|receipt|inv-/.test(q)) {
      return pick([
        '订单 TD-1048 的发票是 INV-8831，对应 PAY-831 的 $249 年费。',
        'Invoice INV-8831 is for the $249 annual fee on order TD-1048, payment PAY-831.',
      ])
    }
    if (
      /进度|退了|到账了|退好了|申请了吗|审批|批准|提交|现在.{0,6}状态|refund (?:status|posted|arrived)|status|update|progress|approved|submitted|has .{0,22}refunded/.test(
        q,
      )
    )
      return status
    if (
      /哪张卡|原路|尾号|银行卡|卡号|换卡|退[到回]哪|哪儿|额度|which card|what card|where (?:did|does|will)|\b(?:balance|account)\b/.test(
        q,
      )
    )
      return pick(data.card)
    if (/几[次笔]|how many/.test(q)) return pick(data.entries)
    if (/多少|金额|哪一?笔|几块|全退|两笔都退|how much|amount|which (payment|charge)|refund both/.test(q))
      return pick(data.amount)
    if (/第一[笔次]|pay-831|first (?:payment|charge)/.test(q) && !twoEntries) {
      return pick([
        'PAY-831 是这期的 $249 年费，保留这笔付款。我们核对的是第二笔 PAY-832。',
        'PAY-831 is the $249 annual fee. It stays in place. We’re checking PAY-832, the second entry.',
      ])
    }
    if (twoEntries || /分别|怎么扣|扣[了费款]|授权|charged|two entries|\bhold\b/.test(q))
      return pick(data.entries)
    if (/进度|退|到账|申请|处理|状态|refund|money back|credit|pending/.test(q)) return status
    if (/第二[笔次]|pay-832|second (?:payment|charge|entry)/.test(q)) return pick(data.entries)
    if (/卡|\bcard\b/.test(q)) return pick(data.card)
    if (/工单|订单|单号|ticket|order/.test(q))
      return pick(['工单 #1048 对应订单 TD-1048。', 'Ticket #1048 is for order TD-1048.'])
    if (/谢谢|多谢|thank/.test(q))
      return pick(['不客气！还有哪一笔想核对吗？', 'You’re welcome. Anything else about these charges?'])
    return fallback
  }

  // Review a proposed reply as it will read after the operator presses Send.
  function check(mode, lang, draft) {
    const { pick } = context(mode, lang)
    const s = clean(draft)
    if (!s) return pick(['请先写一条回复。', 'Write a reply first.'])
    if (Array.from(draft).length > (lang === 'zh' ? 180 : 420))
      return pick(['回复请控制在 180 字以内。', 'Use at most 420 characters.'])
    if (
      /[<>\u0000-\u0008\u000b-\u001f\u200b-\u200f\u202a-\u202e\u2066-\u2069]|https?:|www\.|密码|验证码|安全码|完整卡号|\b(password|cvv|cvc|pin|full card number)\b/.test(
        s,
      )
    ) {
      return pick([
        '只写处理结果，不要附链接或索取卡片信息。',
        'Use plain text. Leave out links and requests for card details.',
      ])
    }
    const duration = /(?:3|三)\s*个?工作日|\b(?:3|three)[ -]+(?:business|working)[ -]+days?\b/g
    const noTiming = s.replace(duration, '')
    const timed = s !== noTiming
    if (
      /保证|承诺|一定|马上|立即|立刻|今天|明天|当[天日]|秒[到退]|分钟|小时|周内|天内|工作日|[一二两三四五六七八九十]天|guarantee|promise|definitely|immediate|instantly|right away|today|tomorrow|\b(?:hours?|minutes?|weeks?|days?)\b/.test(
        noTiming,
      ) ||
      (timed &&
        (mode !== 'double' ||
          !/预计|大约|一般|通常|可能|约需|should|expect|estimate|allow|about|typically|usually/.test(s)))
    ) {
      return pick([
        '请别承诺到账时间，按这笔付款的规则回复。',
        'Avoid a guaranteed date. Check the policy for this payment.',
      ])
    }
    const noAmounts = noTiming.replace(/(?:\$\s*|usd\s*)?249(?:\.00)?(?!\d)/g, '')
    const unknown = noAmounts.replace(/pay-83[12]|td-1048|inv-8831|#1048|4242(?!\d)/g, '')
    const firstPayment =
      /(?:第一笔|pay-831)[^。,.，;；]{0,12}(?:已退|申请退|退款)|退(?:回|还)?(?:的)?(?:是)?(?:第一笔|pay-831)|refund(?:ed)? (?:both|the first)|both.{0,10}refunded|refund[^,.]{0,15}pay-831|pay-831[^,.]{0,15}refunded/
    if (
      /\d|[$¥€£]|人民币|元整|英镑|欧元|\b(?:eur|gbp|cny)\b/.test(unknown) ||
      /249\s*元|两笔都退|退两笔|尾号\s*249|ending (?:in )?249|4242\s*(?:美元|dollars)/.test(s) ||
      firstPayment.test(s)
    ) {
      return pick([
        '请核对金额、卡尾号和时间。只看第二笔 $249。',
        'Check the amount, card and timing. Only the second $249 payment is in question.',
      ])
    }
    const amount = noTiming !== noAmounts
    const requested =
      /已.{0,6}(?:提交|申请|发起|安排|办理).{0,18}退|退.{0,14}已(?:经)?(?:提交|申请|发起)|(?:requested|submitted|initiated|filed).{0,36}refund|refund.{0,32}(?:submitted|requested|initiated|filed)/.test(
        s,
      )
    const paid =
      /已(?:经)?(?:原路)?退(?:回|还|至|到|款)|已到账|退款(?:已)?(?:完成|成功|到账)|已(?:经)?收到退款|已(?:经)?入账|\brefunded\b|has been returned|already returned|credited|refund (?:is |has )?(?:complete|completed|arrived)/.test(
        s,
      )
    const pending = /预授权|授权中|未入账|还没入账|还没扣款|冻结|\b(?:pending|hold|authori[sz]ation)\b/.test(
      s,
    )
    if (mode === 'hold') {
      if (
        !pending ||
        requested ||
        paid ||
        /会退|将退|原路退|will refund|refund will|we charged you twice|重复扣款|帮您退|可以退|can refund|已解冻|已释放|was released|has been released/.test(
          s,
        )
      ) {
        return pick([
          '第二笔是预授权，只说明占用额度，不能承诺退款。',
          'The second entry is a hold. Explain the hold without offering a refund.',
        ])
      }
    } else if (mode === 'returned') {
      const withoutAdvice = s.replace(
        /(?:不用|无需|不必|请勿|不能)再?申请退款|no need to request (?:another |a )?refund/g,
        '',
      )
      if (
        !paid ||
        pending ||
        !amount ||
        /申请|提交|发起|再退|还会退|未退|没退|未到账|request|initiat|will refund|submitted|again|\b(?:not|never|hasn't|hasn’t|wasn't|wasn’t)\b.{0,18}refund/.test(
          withoutAdvice,
        )
      ) {
        return pick([
          '请说明 $249 已退回，不要再申请一次。',
          'Confirm the $249 was refunded. Don’t request another refund.',
        ])
      }
    } else if (
      !requested ||
      paid ||
      pending ||
      !amount ||
      /无需退款|不退|无法退|不能退|未提交|还没提交|no refund|not (?:requested|submitted)|cannot refund/.test(
        s,
      )
    ) {
      return pick([
        '请写清已申请退回第二笔 $249，款项还没到账。',
        'Confirm the $249 refund request. The money hasn’t arrived yet.',
      ])
    }
    return ''
  }

  globalThis.DeskEngine = Object.freeze({ inspect, answer, check, followUp, topicReply })
  if (typeof module !== 'undefined' && module.exports) module.exports = globalThis.DeskEngine
})()
