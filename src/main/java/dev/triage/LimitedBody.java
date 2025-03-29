package dev.triage;

import java.net.http.HttpResponse;
import java.nio.ByteBuffer;
import java.util.List;
import java.util.concurrent.CompletionStage;
import java.util.concurrent.Flow.Subscription;

/** Enforce the same ceiling on chunked and fixed-length responses. */
final class LimitedBody implements HttpResponse.BodySubscriber<byte[]> {
    private final HttpResponse.BodySubscriber<byte[]> delegate = HttpResponse.BodySubscribers.ofByteArray();
    private Subscription subscription;
    private int remaining;

    LimitedBody(int limit) {
        remaining = limit;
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
                delegate.onError(new Suggester.Failure(Suggester.Problem.TOO_LARGE));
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
