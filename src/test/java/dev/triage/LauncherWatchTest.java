package dev.triage;

import java.io.IOException;
import java.io.InputStream;
import java.io.PipedInputStream;
import java.io.PipedOutputStream;
import java.time.Duration;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

class LauncherWatchTest {
    @Test
    void aStandaloneDeskIgnoresClosedStdin() {
        var closes = new AtomicInteger();
        for (String value : new String[]{null, "", "0", "true", " 1 "}) {
            assertThat(DeskApplication.watchLauncher(value, InputStream.nullInputStream(), closes::incrementAndGet))
                .isNull();
        }
        assertThat(closes.get()).isZero();
    }

    @Test
    void closeOnceWhenTheParentReleasesThePipe() throws Exception {
        var closes = new AtomicInteger();
        try (var input = new PipedInputStream()) {
            Thread watcher;
            try (var parent = new PipedOutputStream(input)) {
                watcher = DeskApplication.watchLauncher("1", input, closes::incrementAndGet);
                parent.write(1);
                parent.flush();
                assertThat(watcher.join(Duration.ofMillis(100))).isFalse();
                assertThat(closes.get()).isZero();
            }
            assertThat(watcher.join(Duration.ofSeconds(5))).isTrue();
            assertThat(closes.get()).isOne();
        }
    }

    @Test
    void aBrokenPipeAlsoStopsTheDesk() throws Exception {
        var closes = new AtomicInteger();
        var input = new InputStream() {
            @Override public int read() throws IOException { throw new IOException("broken pipe"); }
        };
        var watcher = DeskApplication.watchLauncher("1", input, closes::incrementAndGet);
        assertThat(watcher.join(Duration.ofSeconds(5))).isTrue();
        assertThat(closes.get()).isOne();
    }
}
