package com.callmebaby.auth.controller;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import jakarta.servlet.http.Cookie;

import static org.hamcrest.Matchers.allOf;
import static org.hamcrest.Matchers.containsString;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("dev")
@TestPropertySource(properties = {
        "app.security.csrf-cookie-domain=.example.test",
        "app.security.csrf-cookie-secure=true",
        "app.security.csrf-cookie-same-site=Lax"
})
class CsrfCookieConfigurationTest {
    @Autowired
    private MockMvc mockMvc;

    @Test
    void csrfCookieCanBeSharedByFrontendAndBackendSubdomains() throws Exception {
        mockMvc.perform(get("/api/auth/csrf"))
                .andExpect(status().isOk())
                .andExpect(header().string("Set-Cookie", allOf(
                        containsString("XSRF-TOKEN="),
                        containsString("Domain=.example.test"),
                        containsString("Path=/"),
                        containsString("Secure")
                )))
                .andExpect(result -> {
                    Cookie csrfCookie = result.getResponse().getCookie("XSRF-TOKEN");
                    assertNotNull(csrfCookie);
                    assertEquals(".example.test", csrfCookie.getDomain());
                    assertEquals("/", csrfCookie.getPath());
                    assertTrue(csrfCookie.getSecure());
                    assertEquals("Lax", csrfCookie.getAttribute("SameSite"));
                });
    }
}
