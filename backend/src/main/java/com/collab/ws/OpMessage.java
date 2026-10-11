package com.collab.ws;

import com.fasterxml.jackson.databind.JsonNode;
import java.util.UUID;

/**
 * Server se baaki editors ko: "{from} ne edit kiya, ye transformed ops hain, ab revision {revision}
 * hai".
 */
public record OpMessage(UUID from, int revision, JsonNode ops) {}
