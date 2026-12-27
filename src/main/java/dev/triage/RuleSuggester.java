package dev.triage;

import java.util.List;
import java.util.regex.Pattern;

import static dev.triage.Ticket.*;

final class RuleSuggester implements Suggester {
    private record Rule(Category category, Pattern pattern) {
        Rule(Category category, String expression) {
            this(category, Pattern.compile(expression, Pattern.CASE_INSENSITIVE));
        }
    }

    private static final List<Rule> RULES = List.of(
        new Rule(Category.BILLING, "invoice|refund|charged|payment|billing|debit|renewal|card hold|settlement|bank reference"),
        new Rule(Category.ACCESS, "sign[ -]?in|log[ -]?in|password|locked out|two.factor|access|SSO"),
        new Rule(Category.BUG, "crash|error|broken|failed|outage|timeout|blank screen|500"),
        new Rule(Category.BILLING, "发票|退款|扣款|账单|支付|预授权|入账|续订|续费|缴费"),
        new Rule(Category.ACCESS, "登录|密码|权限|锁定|验证码"),
        new Rule(Category.BUG, "故障|闪退|错误|崩溃|超时|报错|白屏")
    );
    private static final Pattern CRITICAL = Pattern.compile(
        "outage|data loss|everyone|all users|全员|所有人|全部用户|数据丢失", Pattern.CASE_INSENSITIVE);
    private static final Pattern HIGH = Pattern.compile(
        "blocked|urgent|twice|locked out|without a credit|stop the refund|cannot find the credit|hold has become a charge"
        + "|停[止下]退款|未收到退款|没在卡上看到|预授权也扣款|重复扣|扣了两次|紧急|无法登录",
        Pattern.CASE_INSENSITIVE);

    @Override public String engine() { return "rules"; }

    @Override
    public Suggestion suggest(String title, String body) {
        var priority = CRITICAL.matcher(body).find() ? Priority.URGENT
            : HIGH.matcher(body).find() ? Priority.HIGH : Priority.NORMAL;
        for (var rule : RULES) {
            var hit = rule.pattern().matcher(body);
            if (hit.find()) {
                var quote = hit.group();
                var reason = Character.UnicodeScript.of(quote.codePointAt(0)) == Character.UnicodeScript.HAN
                    ? "正文里提到了“" + quote + "”。"
                    : "The local keyword rule matched “" + quote + "” in the message.";
                return new Suggestion(rule.category(), priority, reason, quote);
            }
        }
        int end = Math.min(body.length(), 100);
        if (Character.isHighSurrogate(body.charAt(end - 1))) end--;
        return new Suggestion(Category.OTHER, priority,
            "No category keyword matched. Check the message before routing.", body.substring(0, end));
    }
}
