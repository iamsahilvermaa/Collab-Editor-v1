package com.collab.document.dto;

import jakarta.validation.constraints.Size;

/** Manual version ka optional naam, jaise "Client ko bheja". */
public record CreateVersionRequest(
    @Size(max = 100, message = "label 100 characters se chhota ho") String label) {}
