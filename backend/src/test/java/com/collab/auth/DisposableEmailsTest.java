package com.collab.auth;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

class DisposableEmailsTest {

  @Test
  void blocksKnownDisposableDomainsAndSubdomains() {
    assertThat(DisposableEmails.isDisposable("x@mailinator.com")).isTrue();
    assertThat(DisposableEmails.isDisposable("x@YOPMAIL.com")).isTrue();
    assertThat(DisposableEmails.isDisposable("x@inbox.mailinator.com")).isTrue();
  }

  @Test
  void allowsNormalDomains() {
    assertThat(DisposableEmails.isDisposable("sahil@gmail.com")).isFalse();
    assertThat(DisposableEmails.isDisposable("raj@test.com")).isFalse();
    assertThat(DisposableEmails.isDisposable("a@example.com")).isFalse();
    assertThat(DisposableEmails.isDisposable("no-at-sign")).isFalse();
  }
}
