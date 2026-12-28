package dev.triage.returns;

import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest(properties = {"aftercare.staff-token=", "aftercare.worker-token="})
@AutoConfigureMockMvc
@ActiveProfiles("test")
class ReturnsDisabledTest {
    @Autowired MockMvc mvc;

    @Test
    void defaultInstallKeepsTheLocalInboxAndDisablesAllOrderRoles() throws Exception {
        var token = "Bearer " + UUID.randomUUID();
        mvc.perform(get("/api/returns/health")).andExpect(status().isOk())
            .andExpect(jsonPath("$.enabled").value(false));
        mvc.perform(get("/api/returns/cases").header("Authorization", token)).andExpect(status().isNotFound());
        mvc.perform(get("/api/returns/mine").header("Authorization", token)).andExpect(status().isNotFound());
        mvc.perform(post("/api/returns/jobs/claim").header("Authorization", token))
            .andExpect(status().isNotFound());
        mvc.perform(get("/api/tickets")).andExpect(status().isOk());
    }
}
