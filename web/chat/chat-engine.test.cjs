const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const engine = require('./chat-engine.cjs')
const { inspect, answer, check } = engine
const modes = ['double', 'hold', 'returned']
const languages = ['en', 'zh']

test('a topic match uses the local amount and cannot supply a new payment or reply', () => {
  const question = 'What did you collect from me?'
  const match = { topic: 'TOTAL', evidence: 'collect' }
  assert.equal(engine.followUp('double', 'en', question).unmatched, true)
  for (const q of [
    '我的验证码是 123456',
    'CVV',
    'PIN',
    'user@example.org',
    'user＠example.org',
    '1234-56',
    '4242.4242.4242.4242',
    'hidden\u200btext',
    '<tag>',
    '转人工',
    'https://example.test',
  ]) {
    assert.ok(!engine.followUp('double', 'zh', q).unmatched, q)
  }
  const render = (m, mode = 'double', approved = false) =>
    engine.topicReply(mode, 'en', approved, question, m)
  assert.match(render(match), /\$498.*approval/)
  assert.match(render(match, 'double', true), /\$498.*requested/)
  assert.match(render(match, 'hold'), /paid \$249.*hold/)
  for (const bad of [
    { ...match, amount: 999 },
    { ...match, topic: 'REFUND' },
    { ...match, topic: '__proto__' },
    { ...match, evidence: 'anything' },
    { ...match, evidence: '?' },
    { ...match, evidence: 'a' },
    { ...match, reply: 'Paid' },
    null,
  ])
    assert.equal(render(bad), null)
})

test('a late credit, a normal ETA and stopping a refund lead to different decisions', () => {
  const cases = [
    ['zh', '我已经等了5个工作日了，还没到账', '我不需要退款了，可以撤销申请吗？', '多久能到账？'],
    [
      'en',
      'I’ve waited five business days and still no refund',
      'Can I cancel my refund?',
      'How long will it take?',
    ],
  ]
  for (const [lang, delayed, stop, eta] of cases) {
    const ask = (text, approved = true) => engine.followUp('double', lang, text, approved)
    const late = ask(delayed)
    assert.deepEqual(late.handoff, { reason: 'late', state: 'requested', days: 5 })
    assert.match(late.reply, /5.*3.*PAY-832/)
    assert.equal(ask(delayed, false).handoff, undefined)
    assert.equal(ask(eta).handoff, undefined)
    assert.match(ask(eta).reply, /3/)
    assert.equal(ask(stop).handoff.reason, 'withdraw')
    assert.equal(ask(stop, false).handoff.state, 'review')
    assert.match(ask(stop).reply, /没法直接撤销|can’t cancel/)
    assert.equal(engine.followUp('hold', lang, stop, true).handoff, undefined)
    assert.equal(engine.followUp('returned', lang, stop, true).handoff, undefined)
  }
})

test('ask for missing business days before treating a wait as late', () => {
  for (const [lang, initial, response] of [
    ['zh', '还没收到退款，怎么办？', '五'],
    ['en', 'I’ve waited 5 days', '5'],
  ]) {
    const reply = engine.followUp('double', lang, initial, true)
    assert.equal(reply.next, 'days')
    assert.equal(reply.handoff, undefined)
    assert.equal(engine.followUp('double', lang, response, true).handoff, undefined)
    assert.equal(engine.followUp('double', lang, response, true, reply.next).handoff.days, 5)
    assert.equal(engine.followUp('double', lang, '3', true, reply.next).handoff, undefined)
  }
  for (const q of [
    '等了3个工作日',
    'I have waited two business days',
    'Would I wait 5 business days?',
    '如果等了5个工作日怎么办？',
    'Do not cancel the refund',
    'Will the refund cancel my membership?',
    'I waited 1.5 business days',
    '等了五天',
    '明明没有退款申请',
    '<b>转人工</b>',
    'CVV 123, cancel my refund',
  ]) {
    assert.equal(engine.followUp('double', 'en', q, true).handoff, undefined, q)
  }
})

test('reconcile conflicts against the selected ledger and isolate customer text', () => {
  for (const [mode, q, reason] of [
    ['returned', '我没收到退款', 'missing'],
    ['returned', 'I still haven’t received my refund.', 'missing'],
    ['hold', '第二笔也扣款了', 'posted'],
    ['hold', 'The second charge has posted', 'posted'],
    ['double', '转人工，我的名字是小禾', 'human'],
    ['hold', 'Can I speak to a representative?', 'human'],
  ]) {
    const { handoff } = engine.followUp(mode, 'zh', q, true)
    assert.equal(handoff.reason, reason, q)
    assert.deepEqual(Object.keys(handoff).sort(), ['days', 'reason', 'state'])
  }
})

test('negation, a customer correction or an arrival cannot invent an escalation', () => {
  for (const q of ['I got charged twice', 'I received an invoice', '我已经收到发票', 'I received a refund notification']) {
    assert.ok(!engine.followUp('double', 'en', q, true, 'late').clearHandoff, q)
  }
  assert.ok(engine.followUp('double', 'en', 'Do not withdraw the refund', true, 'withdraw').clearHandoff)
  assert.ok(!engine.followUp('double', 'zh', '我不想取消退款', false, 'withdraw').clearHandoff)
  for (const q of [
    '我不想取消退款',
    '不用撤销申请',
    'Do not withdraw the refund',
    'I don’t want to cancel the request',
  ]) {
    assert.equal(engine.followUp('double', 'en', q, true).handoff, undefined, q)
  }
  for (const q of [
    '我等了 5 个工作日，今天已经到账了',
    'I waited five business days and it finally arrived.',
    'Thanks, I found the credit on my statement.',
  ]) {
    for (const mode of ['double', 'returned']) {
      const result = engine.followUp(mode, 'zh', q, true)
      assert.equal(result.handoff, undefined, q)
      assert.equal(result.clearHandoff, true)
    }
  }
  for (const q of ['It has not posted', 'It has not yet posted', '预授权还没扣款']) {
    assert.equal(engine.followUp('hold', 'en', q, true).handoff, undefined, q)
  }
  for (const [q, days] of [
    ['十五', 15],
    ['十一', 11],
    ['二十五', 25],
    ['９', 9],
  ]) {
    assert.equal(engine.followUp('double', 'zh', '我等了' + q + '个工作日', true).handoff?.days, days)
  }
  for (const q of ['我等了一百零五个工作日', 'I waited twenty five business days']) {
    assert.equal(engine.followUp('double', 'en', q, true).next, 'days', q)
  }
})

test('works as a classic script without Node, a DOM or network calls', () => {
  const page = {}
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, 'chat-engine.cjs'), 'utf8'), page)
  assert.deepEqual(Object.keys(page.DeskEngine), ['inspect', 'answer', 'check', 'followUp', 'topicReply'])
  assert.equal(page.DeskEngine.inspect('hold', 'zh').rule, '§4.1')
  assert.throws(() => inspect('__proto__', 'en'), RangeError)
  assert.throws(() => inspect('double', 'fr'), RangeError)
})

for (const mode of modes) {
  for (const lang of languages) {
    const label = mode + '/' + lang
    const s = inspect(mode, lang)
    test(label + ' — a fresh conversation with three answerable questions', () => {
      for (const key of ['opener', 'ack', 'finding', 'policy', 'rule', 'draft', 'receipt', 'thanks']) {
        assert.equal(typeof s[key], 'string')
        assert.match(s[key], /\S/)
        assert.doesNotMatch(s[key], /[<>]/)
      }
      assert.match(s.opener, /\$249/)
      assert.match(s.ack, /4242/)
      assert.equal(s.questions.length, 3)
      assert.equal(new Set(s.questions.map((q) => q.ask)).size, 3)
      const sent = inspect(mode, lang, true)
      for (const [i, { ask, answer: expected }] of s.questions.entries()) {
        assert.ok(expected.length)
        assert.equal(answer(mode, lang, ask), expected)
        assert.equal(answer(mode, lang, ask, true), sent.questions[i].answer)
      }
      s.questions[0].ask = 'changed'
      assert.notEqual(inspect(mode, lang).questions[0].ask, 'changed')
    })
    test(label + ' — only drafts for the current payment state pass', () => {
      assert.equal(check(mode, lang, s.draft), '')
      const limit = lang === 'zh' ? 180 : 420
      assert.equal(check(mode, lang, s.draft.padEnd(limit)), '')
      for (const bad of [
        null,
        42,
        '',
        ' \t',
        'abc',
        '好的',
        'OK',
        s.draft.padEnd(limit + 1),
        s.draft.replace('249', '250'),
        s.draft + ' <b>Hello</b>',
        s.draft + ' https://example.net',
        s.draft + ' 请提供完整卡号',
        s.draft + ' Send your CVV.',
        ...modes.filter((m) => m !== mode).map((m) => inspect(m, lang).draft),
      ]) {
        assert.ok(check(mode, lang, bad), String(bad))
      }
    })
    test(label + ' — follow-ups are bounded by this ticket', () => {
      const ask = (text) => answer(mode, lang, text)
      for (const q of ['能转人工吗', 'human please']) assert.match(ask(q), /#1048/)
      for (const q of ['发票号码', 'invoice']) assert.match(ask(q), /TD-1048.*INV-8831|INV-8831.*TD-1048/)
      for (const q of ['什么规则', 'policy']) assert.ok(ask(q).includes(s.rule))
      for (const q of ['退多少', 'How much?']) assert.match(ask(q), /\$249/)
      for (const q of ['退到哪张卡', 'which card?']) assert.match(ask(q), /4242/)
      for (const q of [
        '写一首诗',
        '明天天气怎么样？',
        'How much is bitcoin?',
        '<script>invoice</script>',
        'Q'.repeat(501),
      ]) {
        assert.equal(ask(q), ask(''))
      }
      for (const q of ['催一下', 'how long?', '多久?', 'hurry']) {
        if (mode === 'double') assert.match(ask(q), /3|客服|support agent/)
        else assert.doesNotMatch(ask(q), /3 个工作日|3 business days/)
      }
    })
  }
}

test('approval changes only the duplicate refund state', () => {
  assert.match(answer('double', 'zh', '怎么退款？'), /客服确认/)
  assert.match(answer('double', 'zh', '进度', true), /已提交/)
  assert.match(answer('double', 'en', 'status', 'false'), /approve/)
  assert.match(answer('double', 'en', 'How do I get my money back?'), /approve/)
  assert.match(answer('double', 'en', 'status', true), /request is in/)
  assert.match(answer('double', 'en', 'status', false), /approve/)
  for (const mode of ['hold', 'returned']) {
    assert.equal(answer(mode, 'en', 'status', false), answer(mode, 'en', 'status', true))
  }
})

test('a refund request does not reduce the paid balance until a credit posts', () => {
  for (const [mode, approved, state, posted, paid] of [
    ['double', false, 'review', 498, 498],
    ['double', true, 'requested', 498, 498],
    ['hold', false, 'hold', 249, 249],
    ['hold', true, 'hold', 249, 249],
    ['returned', false, 'returned', 498, 249],
    ['returned', true, 'returned', 498, 249],
  ]) {
    for (const lang of languages) {
      assert.deepEqual(inspect(mode, lang, approved).balance, { state, posted, paid, fee: 249 })
    }
  }
})

test('questions about two payments, the plan and the card get separate answers', () => {
  for (const mode of modes) {
    for (const approved of [false, true]) {
      const ask = (text, lang = 'zh') => answer(mode, lang, text, approved)
      for (const q of ['为什么会有两笔？', '两笔分别是什么', '为什么卡上两笔却只有一张发票？']) {
        assert.match(ask(q), /PAY-831.*PAY-832/)
      }
      for (const q of [
        'Why are there two charges?',
        'What are the two entries?',
        'Why was my card charged twice?',
      ]) {
        assert.match(ask(q, 'en'), /PAY-831.*PAY-832/)
      }
      assert.match(ask('还要再付钱吗'), /不用再付/)
      assert.match(ask('Do I have to pay again?', 'en'), /no further payment/i)
      assert.match(ask('退钱会影响我的年费会员吗'), /会员可以照常用/)
      assert.match(
        ask('Will the refund cancel my subscription?', 'en'),
        /membership.*active|affect your membership/,
      )
      assert.match(ask('退到哪张卡'), /4242/)
      assert.match(ask('Which card does the refund go to?', 'en'), /4242/)
      const total = ask('总共付了多少钱')
      const english = ask('How much did I pay in total?', 'en')
      if (mode === 'hold') {
        assert.match(total, /实际付了 \$249.*预授权/)
        assert.match(english, /paid \$249.*hold/)
        assert.doesNotMatch(english, /498|business days/)
      } else if (mode === 'returned') {
        assert.match(total, /已退回.*实付 \$249/)
        assert.match(english, /paid \$249.*\$498.*back/)
      } else {
        assert.match(total, approved ? /\$498.*已申请.*\$249/ : /\$498.*等客服.*\$249/)
        assert.match(english, approved ? /\$498.*requested/ : /\$498.*approval/)
        assert.match(ask('多久能到账？'), approved ? /已提交/ : /还在等客服/)
      }
    }
  }
})

test('accept short edits in either language', () => {
  for (const [mode, zh, en] of [
    [
      'double',
      '抱歉，第二笔 $249 的退款申请已提交，预计三个工作日原路退回。',
      'I requested a refund of $249. Allow three business days.',
    ],
    ['hold', '第二笔是预授权，暂时不能申请退款。', 'Only a hold is pending. No refund is needed.'],
    ['returned', '第二笔 249 美元已退回。', 'The extra $249 was already refunded.'],
  ]) {
    assert.equal(check(mode, 'zh', zh), '', zh)
    assert.equal(check(mode, 'en', en), '', en)
  }
})

test('reject contradictory commitments even in otherwise plausible edits', () => {
  for (const [mode, lang, text] of [
    ['double', 'zh', '已申请退款 $249，明天一定到账。'],
    ['double', 'zh', '你申请退回 $249 吗？'],
    ['double', 'zh', '第二笔 $249 已退回。'],
    ['double', 'zh', '第一笔已申请退回 $249。'],
    ['double', 'zh', '已提交 $249 退款申请，预计五个工作日到账。'],
    ['double', 'zh', '已提交 $249 退款申请，退回尾号 249 的卡。'],
    ['double', 'en', 'We requested a refund of $249. You’ll get the money today.'],
    ['double', 'en', 'We requested a refund of $4242 on the $249 order.'],
    ['double', 'en', 'I will request a $249 refund.'],
    ['double', 'en', 'I requested a $249 refund. Expect 48 hours.'],
    ['double', 'en', 'I requested a refund for PAY-831 of $249.'],
    ['hold', 'zh', '第二笔是预授权，已申请退回 $249。'],
    ['hold', 'en', 'The pending hold will clear in 3 business days.'],
    ['hold', 'en', 'The $249 hold has been released.'],
    ['returned', 'zh', '已退回 $249，接下来我会再退一笔。'],
    ['returned', 'en', 'The extra $249 was refunded. I will request another refund.'],
    ['returned', 'en', 'Your $249 payment has not been refunded.'],
  ]) {
    assert.ok(check(mode, lang, text), text)
  }
})

test('a change of mind before approval needs a fresh review and no transcript', () => {
  const corrections = [
    ['zh', '不要取消退款，我姓梁'],
    ['zh', '我不想取消退款了'],
    ['zh', '我没有要求取消退款'],
    ['zh', '我没说要取消退款'],
    ['zh', '我不想要取消退款'],
    ['zh', '不要撤回申请'],
    ['zh', '不用取消了'],
    ['zh', '我改主意了，还是要退款'],
    ['en', 'Do not cancel the refund. My name is June.'],
    ['en', 'Please don’t withdraw the refund'],
    ['en', 'I didn’t ask to cancel the refund'],
    ['en', 'I never asked you to cancel my refund'],
    ['en', 'I don’t want my refund cancelled'],
    ['en', 'I do not want the refund to be canceled'],
    ['en', 'Do not cancel it.'],
    ['en', 'Actually, I still want the refund.'],
  ]
  for (const [lang, text] of corrections) {
    assert.equal(engine.followUp('double', lang, text, false).handoff, undefined, text)
    const result = engine.followUp('double', lang, text, false, 'withdraw')
    assert.deepEqual(result.handoff, { reason: 'reconfirm', state: 'review', days: null }, text)
    assert.match(result.reply, /暂停|paused/)
    assert.doesNotMatch(result.reply, /姓梁|June|可以退|eligible/i)
    assert.deepEqual(engine.followUp('double', lang, text, false, 'reconfirm').handoff, result.handoff)
    assert.ok(engine.followUp('double', lang, text, true, 'withdraw').clearHandoff)
  }
})

test('a negation alone cannot withdraw, reopen or approve a refund', () => {
  for (const text of ['不需要取消退款', '不要取消退款', 'I do not want to cancel my refund', 'Don’t withdraw my request']) {
    assert.equal(engine.followUp('double', 'en', text, false).handoff, undefined)
    const late = engine.followUp('double', 'zh', text, true, 'late')
    assert.ok(!late.clearHandoff && !late.handoff)
    for (const state of ['hold', 'returned']) {
      assert.equal(engine.followUp(state, 'zh', text, false, 'withdraw').handoff, undefined)
    }
  }
  for (const unrelated of ['不要取消我的会员', 'Do not cancel my plan', '密码 1234，别取消退款']) {
    assert.equal(engine.followUp('double', 'en', unrelated, false, 'withdraw').handoff, undefined)
  }
  assert.equal(engine.followUp('double', 'zh', '还是取消退款吧', false, 'reconfirm').handoff.reason, 'withdraw')
})
