package dev.triage;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;

@SpringBootApplication
public class DeskApplication {
    public static void main(String[] args) {
        var desk = SpringApplication.run(DeskApplication.class, args);
        watchLauncher(System.getenv("AFTERCARE_WATCH_LAUNCHER"), System.in, desk::close);
    }

    static Thread watchLauncher(String enabled, InputStream pipe, Runnable close) {
        // A standalone JAR may have an empty stdin. Only desk.py owns a pipe
        // whose lifetime matches that of the parent process.
        if (!"1".equals(enabled)) return null;
        return Thread.ofPlatform().name("desk-launcher").daemon(false).start(() -> {
            try {
                pipe.transferTo(OutputStream.nullOutputStream());
            } catch (IOException disconnected) {
                // A broken pipe has the same meaning as EOF.
            }
            // Keep this thread alive through the HTTP drain and H2 shutdown.
            close.run();
        });
    }
}
