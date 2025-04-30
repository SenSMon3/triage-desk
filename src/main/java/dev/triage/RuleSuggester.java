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
        new Rule(Category.BILLING, "invoice|refund|charged|payment|billing|debit|renewal"),
        new Rule(Category.ACCESS, "sign[ -]?in|log[ -]?in|password|locked out|two.factor|access|SSO"),
        new Rule(Category.BUG, "crash|error|broken|failed|outage|timeout|blank screen|500")
    );
    private static final Pattern CRITICAL = Pattern.compile("outage|data loss|everyone|all users", Pattern.CASE_INSENSITIVE);
    private static final Pattern HIGH = Pattern.compile("blocked|urgent|twice|locked out", Pattern.CASE_INSENSITIVE);

    @Override public String engine() { return "rules"; }

    @Override
    public Suggestion suggest(String title, String body) {
        var priority = CRITICAL.matcher(body).find() ? Priority.URGENT
            : HIGH.matcher(body).find() ? Priority.HIGH : Priority.NORMAL;
        for (var rule : RULES) {
            var hit = rule.pattern().matcher(body);
            if (hit.find()) {
                var quote = hit.group();
                return new Suggestion(rule.category(), priority,
                    "The local keyword rule matched “" + quote + "” in the message.", quote);
            }
        }
        int end = Math.min(body.length(), 100);
        if (Character.isHighSurrogate(body.charAt(end - 1))) end--;
        return new Suggestion(Category.OTHER, priority,
            "No category keyword matched. Check the message before routing.", body.substring(0, end));
    }
}
