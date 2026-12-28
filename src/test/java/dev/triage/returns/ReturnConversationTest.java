package dev.triage.returns;

import com.fasterxml.jackson.databind.node.ObjectNode;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

class ReturnConversationTest extends ReturnsFixture {
    private ObjectNode reply(String id, int version) {
        return action("REPLY", version).put("id", id).put("note", "左侧肩带的接缝松了。");
    }

    @Test
    void staffAndBuyerCanExchangeInformationWithoutRestartingScreening() throws Exception {
        var id = start();
        var job = claim();
        var done = report(job);
        write(complete(job), WORKER, done, 200);
        var question = action("ASK", 1).put("note", "请问哪一处接缝松了？");
        var waiting = write(actions(id), STAFF, question, 200);
        assertThat(write(actions(id), STAFF, question, 200)).isEqualTo(waiting);
        assertThat(waiting.at("/events/1/note").asText()).isEmpty();
        assertThat(waiting.get("status").asText()).isEqualTo("NEEDS_INFO");
        assertThat(waiting.get("events").size()).isEqualTo(3);
        assertThat(read("/mine", BUYER, 200).at("/case/events/2/note")).isEqualTo(question.get("note"));
        assertThat(read("/cases?queue=staff", STAFF, 200).isEmpty()).isTrue();
        assertThat(read("/cases?queue=closed", STAFF, 200).isEmpty()).isTrue();
        assertThat(read("/cases?queue=all&status=NEEDS_INFO", STAFF, 200).size()).isOne();
        var reply = reply(id, 2);
        var answered = write("/mine/actions", BUYER, reply, 200);
        assertThat(write("/mine/actions", BUYER, reply, 200)).isEqualTo(answered);
        assertThat(answered.get("status").asText()).isEqualTo("REVIEW");
        assertThat(answered.get("assessment").isNull()).isTrue();
        assertThat(answered.at("/events/3/note")).isEqualTo(reply.get("note"));
        assertThat(claim().isNull()).isTrue();
        var queued = read("/cases?queue=staff", STAFF, 200);
        assertThat(queued.at("/0/assessment")).isEqualTo(done.get("assessment"));
        assertThat(queued.at("/0/events/3/note")).isEqualTo(reply.get("note"));
        var approved = write(actions(id), STAFF, action("APPROVE", 3).put("note", "请寄回原门店。"), 200);
        assertThat(approved.get("events").findValuesAsText("status"))
            .containsExactly("SCREENING", "REVIEW", "NEEDS_INFO", "REVIEW", "APPROVED");
    }

    @Test
    void aDecisionCannotSkipAnOpenQuestion() throws Exception {
        var id = start();
        var path = actions(id);
        write(path, STAFF, action("ASK", 0).put("note", "What happened?"), 409);
        var manual = write(path, STAFF, action("TAKE_OVER", 0), 200);
        assertThat(manual.at("/events/1/note").asText()).isEmpty();
        write("/mine/actions", BUYER, reply(id, 1), 409);
        write(path, STAFF, action("ASK", 1).put("note", "   "), 400);
        write(path, STAFF, action("ASK", 1).put("note", "A".repeat(1001)), 400);
        write(path, STAFF, action("ASK", 1).put("note", "What happened?"), 200);
        write(path, STAFF, action("APPROVE", 2).put("note", "Go ahead"), 409);
        write(path, STAFF, action("REJECT", 2).put("note", "Decline"), 409);
        write(path, STAFF, action("ASK", 2).put("note", "Another question"), 409);
        write("/mine/actions", BUYER, reply(id, 1), 409);
        write("/mine/actions", BUYER, reply(id, 2).put("note", "  "), 400);
        write("/mine/actions", BUYER, reply(id, 2).put("note", "A".repeat(1001)), 400);
        write("/mine/actions", BUYER, reply(id, 2).put("number", "123"), 400);
        write("/mine/actions", BUYER, reply(id, 2).put("carrier", "Post"), 400);
        var cancelled = write("/mine/actions", BUYER, action("CANCEL", 2).put("id", id), 200);
        assertThat(cancelled.get("status").asText()).isEqualTo("CANCELLED");
        write("/mine/actions", BUYER, reply(id, 3), 409);
        assertThat(read("/cases?queue=closed", STAFF, 200).size()).isOne();
    }

    @Test
    void theSixthQuestionIsRefusedButTheCaseRemainsReviewable() throws Exception {
        var id = start();
        var path = actions(id);
        write(path, STAFF, action("TAKE_OVER", 0), 200);
        for (int n = 1; n <= 5; n++) {
            var question = action("ASK", 2 * n - 1).put("note", "Question " + n);
            write(path, STAFF, question, 200);
            write(path, STAFF, question, 200);
            write("/mine/actions", BUYER, reply(id, 2 * n), 200);
        }
        var limit = write(path, STAFF, action("ASK", 11).put("note", "One more"), 409);
        assertThat(limit.get("code").asText()).isEqualTo("QUESTION_LIMIT");
        var result = write(path, STAFF, action("REJECT", 11).put("note", "Already resolved"), 200);
        assertThat(result.get("version").asInt()).isEqualTo(12);
        assertThat(result.get("events").size()).isEqualTo(13);
    }
}
