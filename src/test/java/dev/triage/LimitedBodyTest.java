package dev.triage;

import java.nio.ByteBuffer;
import java.util.List;
import java.util.concurrent.Flow.Subscription;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.*;

class LimitedBodyTest {
    static class Source implements Subscription {
        boolean cancelled;
        public void request(long count) {}
        public void cancel() { cancelled = true; }
    }

    @Test
    void cancelsChunksAtTheFirstByteOverTheLimit() {
        var body = new LimitedBody(3);
        var source = new Source();
        body.onSubscribe(source);
        body.onNext(List.of(ByteBuffer.allocate(2), ByteBuffer.allocate(1)));
        assertThat(source.cancelled).isFalse();
        body.onNext(List.of(ByteBuffer.allocate(1)));
        assertThat(source.cancelled).isTrue();
        assertThatThrownBy(() -> body.getBody().toCompletableFuture().join())
            .hasCauseInstanceOf(Suggester.Failure.class);
    }

    @Test
    void acceptsACompleteResponseAtTheLimit() {
        var body = new LimitedBody(2);
        body.onSubscribe(new Source());
        body.onNext(List.of(ByteBuffer.wrap(new byte[]{1, 2})));
        body.onComplete();
        assertThat(body.getBody().toCompletableFuture().join()).containsExactly(1, 2);
    }
}
