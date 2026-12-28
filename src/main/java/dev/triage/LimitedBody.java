package dev.triage;

import java.net.http.HttpResponse;
import java.nio.ByteBuffer;
import java.util.List;
import java.util.concurrent.CompletionStage;
import java.util.concurrent.Flow.Subscription;
import java.util.function.Supplier;

/** Enforce the same ceiling on chunked and fixed-length responses. */
public final class LimitedBody implements HttpResponse.BodySubscriber<byte[]> {
    private final HttpResponse.BodySubscriber<byte[]> delegate = HttpResponse.BodySubscribers.ofByteArray();
    private Subscription subscription;
    private int remaining;
    private final Supplier<? extends RuntimeException> overflow;

    LimitedBody(int limit) {
        this(limit, () -> new Suggester.Failure(Suggester.Problem.TOO_LARGE));
    }

    public LimitedBody(int limit, Supplier<? extends RuntimeException> overflow) {
        remaining = limit;
        this.overflow = overflow;
    }

    @Override public CompletionStage<byte[]> getBody() {
        return delegate.getBody();
    }

    @Override public void onSubscribe(Subscription source) {
        subscription = source;
        delegate.onSubscribe(source);
    }

    @Override public void onNext(List<ByteBuffer> buffers) {
        for (var buffer : buffers) {
            if (buffer.remaining() > remaining) {
                subscription.cancel();
                delegate.onError(overflow.get());
                return;
            }
            remaining -= buffer.remaining();
        }
        delegate.onNext(buffers);
    }

    @Override public void onError(Throwable error) {
        delegate.onError(error);
    }

    @Override public void onComplete() {
        delegate.onComplete();
    }
}
